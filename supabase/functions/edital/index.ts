/**
 * POST /functions/v1/edital   (requer usuário logado)
 *
 * Edital verticalizado: o aluno envia o PDF do edital e o nome do cargo; o worker extrai disciplinas e
 * assuntos com IA; o site monta o arquivo local de estudos. Assinantes: ilimitado. Cadastro gratuito: 1 edital.
 *
 *   { action: "status" }                               → cota + lista dos editais do aluno
 *   { action: "create", cargo, file_name, file_size }  → reserva o registro e devolve a URL assinada de upload
 *   { action: "submit", id }                           → confere o PDF enviado, coloca na fila e dispara o worker
 *   { action: "get", id }                              → resultado completo (disciplinas e assuntos) para gerar o arquivo
 *   { action: "delete", id }                           → remove da lista e apaga o PDF (o limite gratuito continua contado)
 */
import { adminClient, rateLimited, userFromRequest } from '../_shared/db.ts'
import { errorMessage, json, preflight, tooManyRequests } from '../_shared/http.ts'
import { canSubmit, checkUpload, cleanCargo, cleanFileName, isUuid, quota, storagePath, summarize } from './lib.ts'

const BUCKET = 'editais'

Deno.serve(async (req) => {
  const pre = preflight(req)
  if (pre) return pre
  if (req.method !== 'POST') return json({ error: 'Método não permitido.' }, 405)

  const db = adminClient()
  const user = await userFromRequest(req, db)
  if (!user) return json({ error: 'Faça login.' }, 401)
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
  const action = String(body.action ?? '')
  const heavy = action === 'create' || action === 'submit'
  if (await rateLimited(db, heavy ? `edital-w:${user.id}` : `edital-r:${user.id}`, heavy ? 15 : 120, heavy ? 3600 : 600)) return tooManyRequests()

  async function currentQuota() {
    const [{ data: sub }, { data: adm }, { count }] = await Promise.all([
      db.from('subscriptions').select('id').eq('user_id', user!.id).eq('status', 'active').limit(1),
      db.from('admins').select('user_id').eq('user_id', user!.id).maybeSingle(),
      // conta também os excluídos (o limite gratuito não volta ao apagar); falhas não contam
      db.from('study_plans').select('id', { count: 'exact', head: true }).eq('user_id', user!.id).neq('status', 'failed'),
    ])
    return quota(Boolean(sub?.length) || Boolean(adm), count ?? 0)
  }

  async function ownPlan(id: unknown) {
    if (!isUuid(id)) return null
    const { data } = await db.from('study_plans').select('*').eq('id', id).eq('user_id', user!.id).is('deleted_at', null).maybeSingle()
    return data
  }

  try {
    if (action === 'status') {
      const [q, { data, error }] = await Promise.all([
        currentQuota(),
        db.from('study_plans').select('id, status, cargo, file_name, error, result, created_at, updated_at').eq('user_id', user.id).is('deleted_at', null).order('created_at', { ascending: false }).limit(30),
      ])
      if (error) throw new Error(error.message)
      return json({
        quota: q,
        plans: (data ?? []).map(({ result, ...p }) => ({ ...p, summary: summarize(result) })),
      })
    }

    if (action === 'create') {
      const cargo = cleanCargo(body.cargo)
      if (!cargo) return json({ error: 'Informe o cargo (ex.: Guarda Civil Municipal).' }, 400)
      const name = cleanFileName(body.file_name)
      const invalid = checkUpload(name, body.file_size)
      if (invalid) return json({ error: invalid }, 400)
      const q = await currentQuota()
      if (!q.canCreate) return json({ error: 'Você já usou o edital gratuito. Assine para gerar quantos editais quiser.', code: 'quota' }, 402)
      const { data: plan, error } = await db.from('study_plans').insert({ user_id: user.id, cargo, file_name: name, file_size: body.file_size }).select('id').single()
      if (error || !plan) throw new Error(`registro: ${error?.message}`)
      const path = storagePath(user.id, plan.id)
      const { data: up, error: upErr } = await db.storage.from(BUCKET).createSignedUploadUrl(path)
      if (upErr || !up) throw new Error(`upload: ${upErr?.message}`)
      await db.from('study_plans').update({ file_path: path }).eq('id', plan.id)
      return json({ id: plan.id, path, token: up.token })
    }

    if (action === 'submit') {
      const plan = await ownPlan(body.id)
      if (!plan) return json({ error: 'Edital não encontrado.' }, 404)
      if (!canSubmit(plan.status)) return json({ ok: true, status: plan.status })
      const { data: files } = await db.storage.from(BUCKET).list(user.id, { search: `${plan.id}.pdf`, limit: 1 })
      if (!files?.length) return json({ error: 'O PDF não chegou. Envie o arquivo de novo.' }, 409)
      const attempt = (plan.attempts ?? 0) + 1
      const { error: upd } = await db.from('study_plans').update({ status: 'queued', error: null, attempts: attempt }).eq('id', plan.id)
      if (upd) throw new Error(upd.message)
      const { error: qErr } = await db.from('processing_jobs').insert({ job_type: 'edital', payload: { planId: plan.id }, dedupe_key: `edital:${plan.id}:${attempt}`, priority: 2, max_attempts: 3 })
      if (qErr && !/duplicate/i.test(qErr.message)) throw new Error(`fila: ${qErr.message}`)
      // Disparo imediato; se falhar, o pg_cron confere a fila a cada 10 minutos
      const { error: dErr } = await db.rpc('dispatch_workflow', { p_workflow: 'worker-edital.yml', p_inputs: { origem: 'site' } })
      if (dErr) console.error('[edital] disparo', dErr.message)
      return json({ ok: true, status: 'queued' })
    }

    if (action === 'get') {
      const plan = await ownPlan(body.id)
      if (!plan) return json({ error: 'Edital não encontrado.' }, 404)
      if (plan.status !== 'ready' || !plan.result) return json({ error: 'Este edital ainda não está pronto.' }, 409)
      return json({ id: plan.id, cargo: plan.cargo, created_at: plan.created_at, result: plan.result })
    }

    if (action === 'delete') {
      const plan = await ownPlan(body.id)
      if (!plan) return json({ error: 'Edital não encontrado.' }, 404)
      await db.storage.from(BUCKET).remove([storagePath(user.id, plan.id)])
      const { error } = await db.from('study_plans').update({ deleted_at: new Date().toISOString(), file_path: null }).eq('id', plan.id)
      if (error) throw new Error(error.message)
      return json({ ok: true })
    }

    return json({ error: 'Ação desconhecida.' }, 400)
  } catch (e) {
    console.error('[edital]', action, errorMessage(e))
    return json({ error: 'Não foi possível concluir agora. Tente novamente em instantes.' }, 500)
  }
})

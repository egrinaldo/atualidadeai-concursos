-- =====================================================================
-- Migração 32 — Edital verticalizado (11/12/2026)
-- O aluno envia o PDF do edital; o worker extrai disciplinas e assuntos do cargo com IA e o site gera,
-- no navegador, o arquivo local de estudos (plano por semanas). Só ACRESCENTA. Idempotente.
--   - tabela study_plans (um registro por edital enviado; o aluno só lê os próprios)
--   - bucket privado "editais" (PDF de até 20 MB; apagado após a extração)
--   - tipo de tarefa 'edital' na fila e workflow 'worker-edital.yml' liberado no disparador
--   - retenção: PDFs esquecidos são apagados em 7 dias pela rotina de limpeza do worker
-- Rollback: supabase/rollback/20261211120000_edital_verticalizado.down.sql
-- =====================================================================

create table if not exists public.study_plans (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  status      text not null default 'uploading'
              check (status in ('uploading', 'queued', 'processing', 'ready', 'failed')),
  cargo       text not null check (char_length(cargo) between 2 and 200),
  file_name   text check (char_length(file_name) <= 200),
  file_path   text check (char_length(file_path) <= 300),
  file_size   int check (file_size between 1 and 20971520),
  result      jsonb,                       -- { meta: {...}, disciplinas: [...] } — sem dados pessoais
  error       text check (char_length(error) <= 500),
  attempts    smallint not null default 0,
  deleted_at  timestamptz,                 -- exclusão pelo aluno (o registro conta para o limite gratuito)
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists study_plans_user_idx on public.study_plans (user_id, created_at desc);

do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'set_updated_at' and tgrelid = 'public.study_plans'::regclass) then
    create trigger set_updated_at before update on public.study_plans for each row execute function public.set_updated_at();
  end if;
end $$;

alter table public.study_plans enable row level security;
revoke all on public.study_plans from anon, authenticated;
grant select on public.study_plans to authenticated;
drop policy if exists study_plans_select_own on public.study_plans;
create policy study_plans_select_own on public.study_plans
  for select to authenticated using (user_id = (select auth.uid()) and deleted_at is null);
-- Inclusão, alteração e exclusão: somente pela Edge Function "edital" (service role)

-- Bucket privado do PDF enviado (upload por URL assinada emitida pela função; sem políticas para o público)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('editais', 'editais', false, 20971520, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
                               allowed_mime_types = excluded.allowed_mime_types;

-- Fila: novo tipo de tarefa
alter table public.processing_jobs drop constraint if exists processing_jobs_job_type_check;
alter table public.processing_jobs add constraint processing_jobs_job_type_check
  check (job_type in ('healthcheck', 'collect', 'triage', 'cluster', 'verify', 'analyze', 'audit', 'review', 'synthesize',
                      'compose', 'render', 'personalize', 'deliver', 'cleanup', 'edital'));

-- Disparador: mesma função da migração 24, com o workflow do edital liberado
create or replace function public.dispatch_workflow(p_workflow text, p_inputs jsonb default '{}'::jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text;
  v_repo text;
  v_ref text;
  v_id bigint;
begin
  if p_workflow not in ('worker-collect.yml', 'worker-edition.yml', 'worker-edital.yml') then
    raise exception 'workflow não permitido: %', p_workflow;
  end if;
  select decrypted_secret into v_token from vault.decrypted_secrets where name = 'github_dispatch_token' limit 1;
  if coalesce(v_token, '') = '' then
    raise notice 'agendador: github_dispatch_token ausente no Vault — % não disparado', p_workflow;
    return null;
  end if;
  select value #>> '{}' into v_repo from public.app_settings where key = 'ops.github_repo';
  select value #>> '{}' into v_ref from public.app_settings where key = 'ops.github_ref';
  select net.http_post(
    url := format('https://api.github.com/repos/%s/actions/workflows/%s/dispatches', v_repo, p_workflow),
    body := jsonb_build_object('ref', coalesce(v_ref, 'main'), 'inputs', coalesce(p_inputs, '{}'::jsonb)),
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || v_token,
      'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2022-11-28',
      'User-Agent', 'atualidadeai-agendador',
      'Content-Type', 'application/json'),
    timeout_milliseconds := 15000
  ) into v_id;
  insert into public.dispatch_log (request_id, workflow, inputs) values (v_id, p_workflow, coalesce(p_inputs, '{}'::jsonb))
  on conflict (request_id) do nothing;
  return v_id;
end $$;
revoke all on function public.dispatch_workflow(text, jsonb) from public, anon, authenticated;
grant execute on function public.dispatch_workflow(text, jsonb) to service_role;

-- Reserva: se o disparo imediato falhar, o pg_cron confere a fila a cada 10 min (só dispara se houver edital esperando)
create or replace function public.dispatch_pending_editais()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.processing_jobs
              where job_type = 'edital' and status in ('queued', 'failed') and attempts < max_attempts
                and run_after <= now() and created_at < now() - interval '5 minutes') then
    perform public.dispatch_workflow('worker-edital.yml', '{"origem":"agendador"}');
  end if;
end $$;
revoke all on function public.dispatch_pending_editais() from public, anon, authenticated;

do $$
declare j record;
begin
  for j in select jobid from cron.job where jobname = 'worker-edital-reserva' loop
    perform cron.unschedule(j.jobid);
  end loop;
end $$;
select cron.schedule('worker-edital-reserva', '*/10 * * * *', $$select public.dispatch_pending_editais()$$);


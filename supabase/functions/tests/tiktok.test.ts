/**
 * Testes da integração com o TikTok (sem rede).
 * Executar:  npm run test:functions
 */
import {
  apiError,
  authorizeUrl,
  checkState,
  checkVideo,
  contentRange,
  isAccessToken,
  isTokenInvalid,
  USER_FIELDS,
  makeState,
  mapProfile,
  mapVideos,
  scrub,
  STATE_TTL_MS,
  tokenRequestBody,
  uploadInitBody,
} from '../tiktok/lib.ts'

function assertEquals<T>(actual: T, expected: T, msg = '') {
  if (JSON.stringify(actual) !== JSON.stringify(expected))
    throw new Error(`${msg} esperado ${JSON.stringify(expected)}, obtido ${JSON.stringify(actual)}`)
}

const SECRET = 'segredo-de-teste'
const T0 = 1_796_900_000_000

Deno.test('state: válido para o mesmo administrador dentro do prazo', async () => {
  const s = await makeState(SECRET, 'adm-1', T0)
  assertEquals(await checkState(SECRET, s, 'adm-1', T0 + 60_000), true)
})

Deno.test('state: recusa outro usuário, prazo vencido, segredo errado e adulteração', async () => {
  const s = await makeState(SECRET, 'adm-1', T0)
  assertEquals(await checkState(SECRET, s, 'adm-2', T0), false, 'outro usuário')
  assertEquals(await checkState(SECRET, s, 'adm-1', T0 + STATE_TTL_MS + 1), false, 'vencido')
  assertEquals(await checkState('outro', s, 'adm-1', T0), false, 'segredo')
  assertEquals(await checkState(SECRET, s.slice(0, -2) + 'xx', 'adm-1', T0), false, 'assinatura')
  assertEquals(await checkState(SECRET, 'lixo', 'adm-1', T0), false, 'formato')
  const b64 = (x: string) => btoa(x).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  const forjado = b64(`adm-1.${T0 + 1}`) + '.' + s.split('.')[1]
  assertEquals(await checkState(SECRET, forjado, 'adm-1', T0), false, 'payload trocado')
})

Deno.test('URL de autorização tem escopos, redirect e state', () => {
  const u = new URL(authorizeUrl('ck', 'https://www.atualidadeaiconcursos.com.br/tiktok', 'st'))
  assertEquals(u.origin + u.pathname, 'https://www.tiktok.com/v2/auth/authorize/')
  assertEquals(u.searchParams.get('scope'), 'user.info.basic,user.info.stats,video.list,video.upload')
  assertEquals(u.searchParams.get('redirect_uri'), 'https://www.atualidadeaiconcursos.com.br/tiktok')
  assertEquals(u.searchParams.get('state'), 'st')
  assertEquals(u.searchParams.get('response_type'), 'code')
})

Deno.test('troca do código usa authorization_code', () => {
  const b = tokenRequestBody('ck', 'cs', 'abc', 'https://x/tiktok')
  assertEquals(b.get('grant_type'), 'authorization_code')
  assertEquals(b.get('code'), 'abc')
})

Deno.test('envio em bloco único', () => {
  assertEquals(uploadInitBody(5_500_000).source_info, { source: 'FILE_UPLOAD', video_size: 5_500_000, chunk_size: 5_500_000, total_chunk_count: 1 })
  assertEquals(contentRange(1000), 'bytes 0-999/1000')
})

Deno.test('validação do vídeo', () => {
  assertEquals(checkVideo(0, 'video/mp4'), 'Arquivo vazio.')
  assertEquals(checkVideo(51 * 1024 * 1024, 'video/mp4'), 'Vídeo maior que 50 MB.')
  assertEquals(checkVideo(1000, 'image/png'), 'Formato não aceito (use MP4).')
  assertEquals(checkVideo(1000, 'video/mp4'), null)
})

Deno.test('erros do TikTok e limpeza de tokens', () => {
  assertEquals(apiError({ error: { code: 'ok', message: '' } }), null)
  assertEquals(apiError({ error: { code: 'scope_not_authorized', message: 'x' } }), 'scope_not_authorized: x')
  const s = scrub('falhou act.ABCDEFGHIJKLMNOP!1234 e refresh_token=rft.XYZ123456789012 client_secret=abc')
  assertEquals(s.includes('ABCDEFGHIJ'), false)
  assertEquals(s.includes('XYZ123'), false)
  assertEquals(s.includes('client_secret=abc'), false)
})

Deno.test('mapeamento de perfil e vídeos', () => {
  const p = mapProfile({ data: { user: { display_name: 'AtualidadeAI', follower_count: 12, likes_count: 3 } } })
  assertEquals(p.display_name, 'AtualidadeAI')
  assertEquals(p.follower_count, 12)
  assertEquals(p.video_count, null)
  const v = mapVideos({ data: { videos: [{ id: '1', title: 'Questão', create_time: 1796900000, view_count: 50 }], cursor: 9, has_more: true } })
  assertEquals(v.videos[0].created_at, new Date(1796900000 * 1000).toISOString())
  assertEquals(v.videos[0].view_count, 50)
  assertEquals(v.has_more, true)
})

Deno.test('formato do token de acesso', () => {
  assertEquals(isAccessToken('act.' + 'a'.repeat(40)), true)
  assertEquals(isAccessToken('curto'), false)
  assertEquals(isAccessToken('act.com espaco ' + 'a'.repeat(30)), false)
  assertEquals(isAccessToken(undefined), false)
})

Deno.test('campos do perfil só dos escopos pedidos; só token inválido derruba a conexão', () => {
  assertEquals(USER_FIELDS.includes('username'), false)
  assertEquals(isTokenInvalid('access_token_invalid: The access token is invalid'), true)
  assertEquals(isTokenInvalid('scope_not_authorized: x'), false)
  assertEquals(isTokenInvalid(null), false)
})

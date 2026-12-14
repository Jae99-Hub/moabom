// 계정 삭제 전에 Apple 로그인 연결을 끊는다 (앱스토어 규정: Sign in with Apple 계정은 삭제 때 토큰을 철회해야 함).
// 앱이 받은 일회용 코드 → Apple에서 refresh token으로 교환 → 철회. 비밀 키·토큰은 기록하지 않는다.
import { json, APP_ORIGINS, withCors } from './_shared.js'
import { makeClientSecret } from './_apple.js'

export const config = { runtime: 'edge' }

const APPLE = 'https://appleid.apple.com'

export default async function handler(req) {
  if (req.method === 'OPTIONS') {
    const origin = req.headers.get('origin')
    const headers = new Headers()
    if (origin && APP_ORIGINS.includes(origin)) {
      headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS')
      headers.set('Access-Control-Allow-Headers', 'authorization, content-type')
      headers.set('Access-Control-Max-Age', '86400')
    }
    return withCors(req, new Response(null, { status: 204, headers }))
  }
  return withCors(req, await handle(req))
}

async function appleForm(path, params) {
  return fetch(`${APPLE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  })
}

async function handle(req) {
  if (req.method !== 'POST') return json({ error: 'POST만 받아요.' }, 405)

  const auth = req.headers.get('authorization') || ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : ''
  if (!token) return json({ error: '로그인이 필요해요.' }, 401)

  const supabaseUrl = process.env.VITE_SUPABASE_URL
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY
  if (!supabaseUrl || !anonKey) return json({ error: 'Apple 연결 끊기가 아직 준비되지 않았어요.' }, 500)

  // 1. 로그인한 사용자인지 확인
  try {
    const me = await fetch(`${supabaseUrl}/auth/v1/user`, { headers: { Authorization: `Bearer ${token}`, apikey: anonKey } })
    if (!me.ok) return json({ error: '로그인이 필요해요.' }, 401)
  } catch {
    return json({ error: '로그인 확인에 실패했어요.' }, 502)
  }

  const { APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_CLIENT_ID } = process.env
  const APPLE_PRIVATE_KEY = (process.env.APPLE_PRIVATE_KEY || '').trim().replace(/^["']|["']$/g, '')
  if (!APPLE_TEAM_ID || !APPLE_KEY_ID || !APPLE_PRIVATE_KEY || !APPLE_CLIENT_ID) {
    return json({ error: 'Apple 연결 끊기가 아직 준비되지 않았어요.' }, 500)
  }

  let code = ''
  try { code = String((await req.json())?.code || '') } catch { /* 본문 없음 */ }
  if (!code) return json({ error: '코드가 없어요.' }, 400)

  try {
    const clientSecret = await makeClientSecret({
      teamId: APPLE_TEAM_ID, keyId: APPLE_KEY_ID, clientId: APPLE_CLIENT_ID,
      privateKeyPem: APPLE_PRIVATE_KEY, now: Math.floor(Date.now() / 1000),
    })
    // 2. 코드 → refresh token
    const tokRes = await appleForm('/auth/token', {
      client_id: APPLE_CLIENT_ID, client_secret: clientSecret, code, grant_type: 'authorization_code',
    })
    if (!tokRes.ok) return json({ error: 'Apple에서 확인하지 못했어요.' }, 502)
    const refresh = (await tokRes.json())?.refresh_token
    if (!refresh) return json({ error: 'Apple에서 확인하지 못했어요.' }, 502)
    // 3. 철회
    const revRes = await appleForm('/auth/revoke', {
      client_id: APPLE_CLIENT_ID, client_secret: clientSecret, token: refresh, token_type_hint: 'refresh_token',
    })
    if (!revRes.ok) return json({ error: 'Apple 연결을 끊지 못했어요.' }, 502)
    return json({ ok: true })
  } catch {
    return json({ error: 'Apple 연결을 끊지 못했어요.' }, 502)
  }
}

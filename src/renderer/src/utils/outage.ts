import { apiUrl } from './platform'

export type Outage = 'ok' | 'server-down' | 'offline'

export function classifyOutage(p: { supabaseReachable: boolean; siteReachable: boolean }): Outage {
  if (p.supabaseReachable) return 'ok'
  return p.siteReachable ? 'server-down' : 'offline'
}

const TIMEOUT_MS = 8000

/** 응답이 오면(opaque 포함, 상태 무관) 닿은 것으로 본다. 오류·시간 초과면 닿지 않은 것.
 *  no-cors + 사용자 헤더 없음 → CORS 사전 요청 때문에 잘못 '멈춤'으로 보이는 일이 없다 */
async function reaches(fetcher: typeof fetch, url: string): Promise<boolean> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    await fetcher(url, { mode: 'no-cors', cache: 'no-store', signal: ctrl.signal })
    return true
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

/** Supabase가 멈춘 것인지(server-down), 인터넷 자체가 끊긴 것인지(offline) 가른다 */
export async function checkOutage(
  fetcher: typeof fetch = (...a) => fetch(...a),
  cfg: { url: string; anonKey?: string } = {
    url: import.meta.env.VITE_SUPABASE_URL ?? '',
    anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY ?? '',
  },
): Promise<Outage> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline'
  const [supabaseReachable, siteReachable] = await Promise.all([
    cfg.url
      ? reaches(fetcher, `${cfg.url.replace(/\/$/, '')}/auth/v1/health`)
      : Promise.resolve(false),
    // 서비스 워커가 저장본으로 답하는 파일(manifest 등)은 쓰지 않는다 — 끊겨도 '닿은 것'으로 보임. sw.js는 그대로 네트워크로 간다
    reaches(fetcher, apiUrl('/sw.js')),
  ])
  return classifyOutage({ supabaseReachable, siteReachable })
}

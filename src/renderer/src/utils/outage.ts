import { apiUrl } from './platform'

export type Outage = 'ok' | 'server-down' | 'offline'

export function classifyOutage(p: { supabaseReachable: boolean; siteReachable: boolean }): Outage {
  if (p.supabaseReachable) return 'ok'
  return p.siteReachable ? 'server-down' : 'offline'
}

const TIMEOUT_MS = 8000

/** 응답이 오면(상태 무관) 닿은 것으로 본다. 오류·시간 초과면 닿지 않은 것 */
async function reaches(fetcher: typeof fetch, url: string, headers?: Record<string, string>): Promise<boolean> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    await fetcher(url, { headers, signal: ctrl.signal, cache: 'no-store' })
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
  cfg: { url: string; anonKey: string } = {
    url: import.meta.env.VITE_SUPABASE_URL ?? '',
    anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY ?? '',
  },
): Promise<Outage> {
  const [supabaseReachable, siteReachable] = await Promise.all([
    cfg.url
      ? reaches(fetcher, `${cfg.url.replace(/\/$/, '')}/auth/v1/health`, { apikey: cfg.anonKey })
      : Promise.resolve(false),
    reaches(fetcher, apiUrl('/manifest.webmanifest')),
  ])
  return classifyOutage({ supabaseReachable, siteReachable })
}

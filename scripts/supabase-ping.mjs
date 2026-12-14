// 제출 전에 서버(Supabase)가 살아 있는지 확인한다.
// 환경 변수 SUPABASE_URL, SUPABASE_ANON_KEY만 읽는다(.env는 읽지 않고, 키는 출력하지 않는다).
// 2xx면 종료 코드 0, 아니면 안내 문구를 찍고 1.
const url = process.env.SUPABASE_URL
const key = process.env.SUPABASE_ANON_KEY

const missing = [!url && 'SUPABASE_URL', !key && 'SUPABASE_ANON_KEY'].filter(Boolean)
if (missing.length > 0) {
  console.error(`환경 변수가 없어요: ${missing.join(', ')}`)
  process.exit(1)
}

try {
  const res = await fetch(`${url.replace(/\/+$/, '')}/rest/v1/items?select=id&limit=1`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(30_000)
  })
  if (res.ok) {
    console.log('서버가 잘 응답해요')
    process.exit(0)
  }
  console.error(`서버가 응답하지 않아요 (${res.status})`)
} catch {
  console.error('서버가 응답하지 않아요 (연결 실패)')
}
process.exit(1)

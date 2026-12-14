// Apple 로그인 연결 끊기용 — Apple에 보낼 client secret(ES256 JWT)을 만든다.
// 비밀 키는 인자로만 받는다 (읽는 곳은 apple-revoke.js의 환경 변수뿐, 어디에도 기록하지 않음)

const enc = new TextEncoder()

function b64url(bytes) {
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function pemToDer(pem) {
  // 환경 변수에는 줄바꿈이 \n 글자로 들어오기도 한다
  const body = String(pem).replace(/\\n/g, '\n').replace(/-----(BEGIN|END)[^-]*-----/g, '').replace(/\s+/g, '')
  return Uint8Array.from(atob(body), (c) => c.charCodeAt(0))
}

/** ES256 서명은 WebCrypto가 바로 r||s 형식으로 주므로 JWS에 그대로 쓴다 (DER 변환 없음) */
export async function makeClientSecret({ teamId, keyId, clientId, privateKeyPem, now }) {
  const key = await crypto.subtle.importKey('pkcs8', pemToDer(privateKeyPem), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const header = b64url(enc.encode(JSON.stringify({ alg: 'ES256', kid: keyId })))
  const payload = b64url(enc.encode(JSON.stringify({
    iss: teamId, iat: now, exp: now + 300, aud: 'https://appleid.apple.com', sub: clientId,
  })))
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${header}.${payload}`))
  return `${header}.${payload}.${b64url(new Uint8Array(sig))}`
}

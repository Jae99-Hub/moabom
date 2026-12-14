# 모아봄 모바일 앱 (아이폰·안드로이드) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 지금 웹 화면을 Capacitor로 감싼 아이폰·안드로이드 앱을 만들어 한국 스토어에 낸다. 앱에서는 기록할 갈래를 고를 수 있고, 계정 삭제·Apple 로그인·서버 멈춤 대비를 갖춘다.

**Architecture:** 웹 빌드(`main.web.tsx` + `webApi.ts`)를 앱 안에 넣고, 앱 전용 동작은 `isNativeApp()` 한 곳으로만 가른다. 그래서 데스크톱·웹 동작은 바뀌지 않는다. 갈래 거르기는 `useStore.fetchAll` 한 곳에서 하고, 로그인 없이 쓴 기록은 앱일 때 기기 파일에 둔다. 빌드·제출은 깃허브 Actions가 태그를 받아 맥 없이 한다.

**Tech Stack:** React 18, Vite 5, zustand 4, Supabase JS 2(PKCE), Vitest 3(node 환경, `src/**/*.test.ts`), Capacitor 7(`@capacitor/core` `app` `browser` `filesystem` `share` `haptics` `status-bar` `splash-screen`, `@capacitor-community/apple-sign-in`), Vercel Edge 함수, GitHub Actions(macos·ubuntu).

**Spec:** `docs/superpowers/specs/2026-12-14-mobile-app-design.md` (실행자는 이 문서와 계획을 함께 읽는다)

## Global Constraints

- 화면 문구는 한국어, 쉬운 말로. 조사는 `utils/korean.ts`의 `josa()`.
- 기록을 지우는 코드는 두 번 확인한다. 클라우드 영구삭제는 `is_deleted=true`인 행만. 예외는 계정 삭제 함수 하나(`auth.uid()`의 행만).
- 테스트는 실제 데이터에 손대지 않는다. 자동 테스트는 Supabase 주소를 비운 채(`src/test/setup.ts`). 앱을 띄워 볼 때는 `MOABOM_USER_DATA=<임시 폴더>`. 기기 시험은 시험용 계정으로.
- 키는 코드·채팅에 쓰지 않는다. `.env`를 읽지 않는다. 비밀값은 Vercel 환경 변수·깃허브 Secrets에만.
- Supabase에 칸을 새로 쓰지 않는다(이번 계획은 칸 추가 없음). 표 변경 SQL은 `supabase/hardening.sql`에. 칸은 더하기만 한다.
- 로그인은 PKCE만(`flowType: 'pkce'`).
- 데스크톱·웹 동작은 바뀌지 않는다: `isNativeApp()`이 false면 갈래는 항상 `['book','movie','drama','documentary']`, 저장은 `localStorage`.
- 번들 ID·패키지 `com.jae99.moabom`, 앱 이름 `모아봄`, 딥링크 `moabom://auth-callback`, 운영 웹 주소 `https://moabom-app.vercel.app`.
- 출시 나라는 대한민국만. 판매자(트레이더) 신고는 하지 않는다.
- 운영 Supabase는 무료 요금제다. 운영 Supabase에서 실행할 SQL은 사용자가 직접 실행한다(커넥터 밖 다른 계정).
- 데스크톱 릴리스(`npm run release`), 웹 배포(`npm run deploy:web`), 스토어 제출 태그는 각각 사용자의 명시적 승인을 받는다. 커밋은 이 기능 브랜치(`feat/mobile-app`)에.
- 화면이 바뀐 곳은 밝게·어둡게 스크린샷을 보여 주고 승인받은 뒤 출시한다. 보라색은 쓰지 않는다.

## Review Focus

1. **로그인한 계정에 숨긴 갈래의 기록이 있는데 그 작품이 작품집에 들어 있다.** 작품집 화면은 사본(`content`)으로 그려지므로 깨지지 않아야 한다. `AddToAnthologyModal`이 `itemList.find(...)`로 null을 받아도 오류가 나면 안 된다. → Task 3에 테스트.
2. **필터가 숨긴 갈래를 가리킨 채 그 갈래를 끈다**(`filters.type === 'drama'`에서 드라마 끄기). 빈 화면이 아니라 '전체'로 돌아가야 한다. → Task 2에 테스트.
3. **검색 결과가 CDN에 웹 출처로 먼저 저장된 뒤 앱이 같은 검색어를 부른다.** 앱 요청에도 CORS 헤더가 붙어야 한다(`Vary: Origin`). → Task 6에 테스트, Task 13에서 미리보기 배포로 확인.
4. **앱 기기 파일 저장이 끝나기 전에 앱이 꺼진다**(로그인 없이 쓰는 중). 300ms 묶음 저장 뒤 남은 것을 `appStateChange`(배경으로 갈 때)에서 `kvFlush()`. → Task 1에 테스트.
5. **Apple 철회가 실패한다**(네트워크·키 오류). 계정 데이터를 지우지 않고 멈춰야 하고, 다시 시도할 수 있어야 한다. → Task 8에 테스트.

---

## Part A — 함께 쓰는 코드 (데스크톱·웹에도 들어감, 동작은 그대로)

### Task 1: 앱 판별과 기기 저장소 겹

**Files:**
- Create: `src/renderer/src/utils/platform.ts`
- Create: `src/renderer/src/utils/kv.ts`
- Test: `src/renderer/src/utils/kv.test.ts`
- Modify: `src/renderer/src/api/webApi.ts:14-37` (anon 헬퍼가 kv를 쓰게)
- Modify: `src/renderer/src/main.web.tsx:130-140` (`bootstrap` 첫머리에 `await kvInit()`)
- Modify: `package.json` (devDependencies: `@capacitor/core`, `@capacitor/filesystem` — react처럼 vite가 묶으므로 dev 쪽. electron-builder에 들어가지 않게)

**Interfaces:**
- Produces:
  - `isNativeApp(): boolean`: `Capacitor.isNativePlatform()`.
  - `nativePlatform(): 'ios' | 'android' | 'web'`
  - `SITE_ORIGIN = 'https://moabom-app.vercel.app'`
  - `apiUrl(path: string): string`: 웹은 `path` 그대로, 앱은 `SITE_ORIGIN + path`.
  - `interface KvBackend { loadAll(): Promise<Record<string, string>>; save(key: string, value: string | null): Promise<void> }`
  - `kvInit(): Promise<void>`, `kvGet(key: string): string | null`, `kvSet(key: string, value: string): void`, `kvRemove(key: string): void`, `kvFlush(): Promise<void>`
  - `__setKvBackend(b: KvBackend | null): void`: 테스트용. null이면 기본으로 돌아간다.
  - 기본 백엔드: 웹·데스크톱은 localStorage(동기, 묶지 않음). 앱은 `@capacitor/filesystem`의 `Directory.Data/kv/<key>.json` 파일이다. 시작할 때 전부 메모리로 올리고, 쓰기는 키마다 300ms 묶음.

- [ ] **Step 1: 실패하는 테스트 작성** (`kv.test.ts`)
  - `kvGet after kvSet returns the value immediately`: 메모리 백엔드를 넣고 `kvSet('a','1')` 하면 `kvGet('a') === '1'`.
  - `kvInit loads everything the backend has`: `loadAll`이 `{x:'9'}`를 주면 `kvInit()` 뒤 `kvGet('x') === '9'`.
  - `writes are batched per key within 300ms`: fake timers로 `kvSet('a','1'); kvSet('a','2')` 한 뒤 300ms를 넘기면 `save`가 `('a','2')`로 한 번만 불린다.
  - `kvFlush writes pending values now` (Review Focus 4): `kvSet('a','1')` 뒤 타이머를 돌리지 않고 `await kvFlush()` 하면 `save('a','1')`가 불린다.
  - `kvRemove saves null`
- [ ] **Step 2: 실행해 실패 확인.** `npx vitest run src/renderer/src/utils/kv.test.ts`. 예상: FAIL(모듈 없음).
- [ ] **Step 3: `platform.ts`·`kv.ts` 구현.** 백엔드를 넣는 방식은 `__setKvBackend`를 쓴다. 테스트에서는 `isNativeApp`과 상관없이 넣은 백엔드를 쓰고, 기본 고르기만 `isNativeApp()`을 본다.
- [ ] **Step 4: 테스트 통과 확인.** 같은 명령. 예상: PASS.
- [ ] **Step 5: `webApi.ts`의 `anonLoad`·`anonSave`가 `kvGet`·`kvSet`을 쓰게 바꾸기.** 저장 공간 가득 참 오류 문구는 그대로 둔다. 웹은 `kvSet`이 localStorage에 바로 쓰고, 실패하면 throw를 그대로 올린다. `main.web.tsx`의 `bootstrap()` 첫머리, `setupWebApi()` 앞에서 `await kvInit()`.
- [ ] **Step 6: 전체 검사.** `npm run check`. 예상: 타입 오류 0, 기존 테스트 포함 모두 PASS(`webApi.backup.test.ts`가 localStorage 그대로 동작함을 보장).
- [ ] **Step 7: 커밋.** `feat(mobile): 앱 판별과 기기 저장소 겹 (웹은 localStorage 그대로)`

### Task 2: 보이는 갈래 설정과 목록 거르기

**Files:**
- Create: `src/renderer/src/utils/visibleTypes.ts`
- Test: `src/renderer/src/utils/visibleTypes.test.ts`
- Modify: `src/renderer/src/store/useStore.ts` (`filterVisible` 추가, `fetchAll`에서 거르기, 설정이 바뀌면 다시 불러오기)

**Interfaces:**
- Consumes: `isNativeApp()`, `kvGet`·`kvSet` (Task 1)
- Produces:
  - `ALL_TYPES: readonly ItemType[] = ['book','movie','drama','documentary']`
  - `parseVisibleTypes(raw: string | null): ItemType[] | null`: JSON 배열을 읽는다. 모르는 값은 빼고 `ALL_TYPES` 순서로 정렬한다. 비었거나 깨졌으면 null.
  - `hasChosenTypes(): boolean`: 앱에서 저장값이 있는지. 웹·데스크톱은 항상 true.
  - `getVisibleTypes(): ItemType[]`: 웹·데스크톱은 `ALL_TYPES`. 앱은 저장값, 없으면 `ALL_TYPES`.
  - `setVisibleTypes(types: ItemType[]): void`: 빈 배열이면 `Error('하나 이상 골라 주세요')`. 저장 키는 `'visibleTypes'`(kv). 구독자에게 알린다.
  - `subscribeVisibleTypes(fn: () => void): () => void`, `useVisibleTypes(): ItemType[]`(`useSyncExternalStore`, `look.ts`와 같은 모양. 같은 배열 참조를 돌려줄 것).
  - `useStore.ts`: `export function filterVisible(list: Item[], types: readonly ItemType[]): Item[]`

- [ ] **Step 1: 실패하는 테스트 작성** (`visibleTypes.test.ts`, kv는 메모리 백엔드)
  - `parseVisibleTypes(null) === null`, `parseVisibleTypes('[]') === null`, `parseVisibleTypes('x') === null`
  - `parseVisibleTypes('["drama","book","alien"]')`는 `['book','drama']`
  - `filterVisible`: 네 갈래 하나씩인 목록과 `['book']`이면 책 한 개만, `ALL_TYPES`이면 그대로 같은 배열 참조
  - `setVisibleTypes([])`는 throw
  - `hidden type filter resets to all` (Review Focus 2): `useStore.setState({ filters: {...filters, type: 'drama'} })` 뒤 `isNativeApp`을 true로 mock하고 `setVisibleTypes(['book'])`를 부르면 `useStore.getState().filters.type === 'all'`. `window.api.items.getAll`은 stub.
- [ ] **Step 2: 실행해 실패 확인.** `npx vitest run src/renderer/src/utils/visibleTypes.test.ts`. 예상: FAIL.
- [ ] **Step 3: 구현.** `fetchAll`은 `window.api.items.getAll()` 결과에 `filterVisible(list, getVisibleTypes())`를 적용한 뒤 `reuseUnchanged`로 넘긴다. 모듈 아래쪽에서 `subscribeVisibleTypes`에 걸어, 바뀌면 `filters.type`이 숨긴 갈래일 때 `'all'`로 바꾸고 `fetchAll()`을 부른다. 휴지통·동기화는 `window.api`를 직접 쓰므로 거르지 않는다(바꾸지 말 것).
- [ ] **Step 4: 통과 확인.** 같은 명령, 그다음 `npm run check`. 예상: PASS.
- [ ] **Step 5: 커밋.** `feat(mobile): 보이는 갈래 설정 — 앱에서만, 기록은 숨기기만`

### Task 3: 화면들이 보이는 갈래를 쓰게

**Files:**
- Modify: `src/renderer/src/components/shop/ShopTree.tsx:10` · `ShopShelves.tsx:12` · `ShopDiary.tsx:11` (`const TYPES` → `useVisibleTypes()`)
- Modify: `src/renderer/src/components/Sidebar.tsx:8,74,81,171` (예전 화면. 보이는 갈래만)
- Modify: `src/renderer/src/components/AddItemModal.tsx:33,134,400` (보이는 갈래만 버튼. 하나뿐이면 종류 고르기 줄을 숨기고 그 갈래로 시작. 기본 갈래가 숨긴 갈래면 첫 보이는 갈래)
- Modify: `src/renderer/src/components/StatsModal.tsx:232,382` (보이는 갈래만 센다)
- Modify: `src/renderer/src/components/anthology/AddToAnthologyModal.tsx:36,72` (null 안전 확인)
- Test: `src/renderer/src/store/visibleScreens.test.ts`

**Interfaces:**
- Consumes: `useVisibleTypes()`, `ALL_TYPES`, `filterVisible` (Task 2)
- Produces: `src/renderer/src/utils/stats.ts`에 `countDoneByType(list: Item[], types: readonly ItemType[]): Partial<Record<ItemType, number>>` (StatsModal이 쓰는 순수 함수. 이미 비슷한 함수가 `stats.ts`에 있으면 거기에 `types` 인자를 더한다)

- [ ] **Step 1: 실패하는 테스트 작성** (`visibleScreens.test.ts`)
  - `countDoneByType`에 `['book','movie']`를 주면 키가 `book`·`movie` 둘뿐이다.
  - `anthology entry of a hidden type still renders` (Review Focus 1): `AddToAnthologyModal`에서 작품을 찾는 로직을 `findItem(list, id): Item | null`로 꺼내(같은 파일에서 export) 숨긴 작품 id를 주면 null을 돌려주고 throw하지 않는지 확인한다. 작품집 편집 화면은 `entry`의 사본만 쓰는지 코드로 확인한다(`AnthologyEditor.tsx:158`은 `entry.item_type`을 씀).
- [ ] **Step 2: 실패 확인.** `npx vitest run src/renderer/src/store/visibleScreens.test.ts`
- [ ] **Step 3: 위 파일들 고치기.** 각 파일의 하드코딩 갈래 목록을 `useVisibleTypes()`로 바꾼다. `NowBand`·`ItemGrid`·`DetailModal`은 `itemList`가 이미 걸러져 있어 고치지 않는다.
- [ ] **Step 4: 통과 확인.** `npm run check`
- [ ] **Step 5: 웹에서 그대로인지 확인.** `npm run dev:web`(로그인 없이 쓰기)에서 네 갈래가 전과 같이 보이는지만 본다. 앱 쪽 화면은 Task 10 Step 5에서 앱 빌드로 확인한다(`?native=1` 같은 개발용 스위치는 만들지 않는다).
- [ ] **Step 6: 커밋.** `feat(mobile): 갈래 나무·선반·일기·추가·통계가 보이는 갈래만`

### Task 4: 갈래 고르기 첫 화면과 설정 '보이는 갈래'

**Files:**
- Create: `src/renderer/src/components/TypePicker.tsx` (첫 실행 화면과 설정이 같이 쓰는 카드 묶음 + 첫 실행 전체 화면)
- Create: `src/renderer/src/utils/typePicker.ts`, Test: `src/renderer/src/utils/typePicker.test.ts`
- Modify: `src/renderer/src/App.tsx:50-57` (앱이고 `!hasChosenTypes()`면 투어보다 먼저 `TypePicker`, 고른 뒤 투어)
- Modify: `src/renderer/src/components/SettingsModal.tsx:487-550` ('앱' 카드 안, '모양' 위에 `isNativeApp()`일 때만 `Row label="보이는 갈래"`)
- Modify: `src/renderer/src/styles/` 안의 새 화면 스타일 파일(카드 모양. 새 화면 토큰만 쓰고 새 색은 넣지 않는다)

**Interfaces:**
- Consumes: `getVisibleTypes`, `setVisibleTypes`, `hasChosenTypes`, `useVisibleTypes`, `TYPE_LABEL` (`constants/itemMeta.ts`)
- Produces: `toggleType(current: ItemType[], t: ItemType): { next: ItemType[]; blocked: boolean }`: 마지막 하나를 끄려 하면 `{ next: current, blocked: true }`.

- [ ] **Step 1: 실패하는 테스트 작성.** `toggleType(['book'],'book')`이면 `blocked: true`. `toggleType(['book'],'movie')`이면 `next: ['book','movie']`(ALL_TYPES 순서). `toggleType(['book','movie'],'book')`이면 `next: ['movie']`.
- [ ] **Step 2: 실패 확인.** `npx vitest run src/renderer/src/utils/typePicker.test.ts`
- [ ] **Step 3: 구현.** 정한 문구:
  - 첫 화면 제목 `무엇을 기록할까요?`, 아래 줄 `나중에 설정에서 바꿀 수 있어요`, 단추 `시작하기`(하나도 안 골랐으면 비활성).
  - 첫 상태는 **아무것도 안 고름**(내 결정: 고르는 화면의 뜻이 살아난다).
  - 설정 줄 설명 `이 휴대폰에서 보일 종류예요. 끈 종류의 기록은 지워지지 않아요`. 마지막 하나를 끄려 하면 토스트 `하나는 켜 두어야 해요`.
  - 카드는 `TYPE_LABEL`과 `shop/parts.tsx`의 `Icon`을 쓰는 4칸 격자, `aria-pressed`.
- [ ] **Step 4: 통과 확인.** `npm run check`
- [ ] **Step 5: 커밋.** `feat(mobile): 갈래 고르기 첫 화면과 설정 '보이는 갈래'`

### Task 5: 서버가 멈췄을 때 안내

**Files:**
- Create: `src/renderer/src/utils/outage.ts`, Test: `src/renderer/src/utils/outage.test.ts`
- Create: `src/renderer/src/components/ServerDownScreen.tsx`
- Modify: `src/renderer/src/main.web.tsx:138-177` (세션 확인 오류 또는 첫 `fetchAll` 실패 시 `checkOutage()`)

**Interfaces:**
- Consumes: `apiUrl` (Task 1)
- Produces:
  - `type Outage = 'ok' | 'server-down' | 'offline'`
  - `classifyOutage(p: { supabaseReachable: boolean; siteReachable: boolean }): Outage`: supabase가 되면 ok, supabase는 안 되고 site는 되면 server-down, 둘 다 안 되면 offline.
  - `checkOutage(fetcher?: typeof fetch): Promise<Outage>`: `${VITE_SUPABASE_URL}/auth/v1/health`(헤더 `apikey`)와 `apiUrl('/manifest.webmanifest')`를 동시에 부른다. 8초 시간 제한. 응답이 오면(상태 무관) 닿은 것으로 본다.
  - `ServerDownScreen({ kind, onRetry, onContinueAnonymous })`

- [ ] **Step 1: 실패하는 테스트 작성.** `classifyOutage`의 네 경우. `checkOutage`에 가짜 fetcher를 넣어, supabase 주소는 reject하고 manifest는 200이면 `'server-down'`. 둘 다 reject면 `'offline'`.
- [ ] **Step 2: 실패 확인.** `npx vitest run src/renderer/src/utils/outage.test.ts`
- [ ] **Step 3: 구현.** 정한 문구:
  - server-down: 제목 `서버가 잠시 멈췄어요`, 본문 `기록은 안전해요. 잠시 뒤 다시 시도해 주세요.`
  - offline: 제목 `인터넷에 연결되지 않았어요`, 본문 `연결을 확인하고 다시 시도해 주세요.`
  - 단추 `다시 시도`(새로고침), `로그인 없이 쓰기`(기존 `setAnonMode(true); renderApp(null)`).
  - server-down이면 `Sentry.captureMessage('supabase-unreachable')`를 앱을 켠 동안 한 번만.
  - 기존 `ErrorScreen`은 그 밖의 오류에 그대로 쓴다.
- [ ] **Step 4: 통과 확인.** `npm run check`
- [ ] **Step 5: 커밋.** `feat: 서버가 멈췄을 때와 인터넷 끊김 안내 나누기`

### Task 6: 앱에서 검색 서버 부르기 (주소·CORS)

**Files:**
- Modify: `src/renderer/src/api/webApi.ts:251` (`fetch(apiUrl(`/api/${path}?q=...`))`)
- Modify: `api/_shared.js` (CORS 도구), `api/books.js`, `api/tmdb.js` (모든 응답에 적용)
- Test: `src/test/searchApi.test.ts` (기존 파일에 추가)

**Interfaces:**
- Produces (`api/_shared.js`):
  - `APP_ORIGINS = ['capacitor://localhost', 'https://localhost']`
  - `withCors(req: Request, res: Response): Response`: Origin이 `APP_ORIGINS`에 있으면 `Access-Control-Allow-Origin: <그 출처>`를 붙인다. 언제나 `Vary: Origin`을 붙인다. 다른 출처에는 ACAO를 붙이지 않는다.
  - `fromOurSite`는 바꾸지 않는다(두 출처 모두 hostname `localhost`라 이미 통과).

- [ ] **Step 1: 실패하는 테스트 작성**
  - `capacitor origin gets ACAO`: Origin `capacitor://localhost`인 Request면 결과 헤더 ACAO가 `capacitor://localhost`, Vary에 `Origin`이 들어 있다.
  - `other origin gets no ACAO`: Origin `https://evil.example`이면 ACAO가 없고 Vary는 있다.
  - `same-origin web request keeps Vary` (Review Focus 3): Origin이 없으면 Vary: Origin.
- [ ] **Step 2: 실패 확인.** `npx vitest run src/test/searchApi.test.ts`
- [ ] **Step 3: 구현.** `books.js`·`tmdb.js`의 모든 `return`(오류·308 포함)을 `withCors(req, ...)`로 감싼다. `webApi.ts`는 `apiUrl`을 쓴다.
- [ ] **Step 4: 통과 확인.** `npm run check`
- [ ] **Step 5: 커밋.** `feat(api): 앱 출처에서 검색 서버를 부를 수 있게 (CORS)`

## Part B — 계정 삭제

### Task 7: 계정 삭제·서버 깨우기 SQL과 로컬 시험

**Files:**
- Modify: `supabase/hardening.sql` (끝에 ⑤ 계정 삭제, ⑥ 서버 깨우기)
- Create: `supabase/test-account.sql` (로컬 PostgreSQL 17 throwaway용. 운영에서 실행 금지라고 첫 줄에 적는다)

**Interfaces:**
- Produces (SQL):
  - `public.delete_my_account() returns void`, `language plpgsql security definer set search_path = public, auth`. `uid := auth.uid()`, null이면 `raise exception`. `delete from public.quotes where user_id = uid; delete from public.items where user_id = uid; delete from public.anthologies where user_id = uid; delete from auth.users where id = uid;`. `revoke all from public, anon; grant execute to authenticated`.
  - `public.keepalive() returns timestamptz`, `language sql stable`, `select now()`. 표를 읽지 않는다. `grant execute to anon, authenticated`.

- [ ] **Step 1: 시험 SQL 작성** (`test-account.sql`). 새 DB에 다음을 만든다:
  - 최소 `auth` 스키마. `auth.users(id uuid primary key)`, 그리고 `auth.uid()`는 `current_setting('request.jwt.claim.sub', true)::uuid`.
  - `items`·`quotes`·`anthologies` 최소 표(`user_id uuid`).
  - 사용자 A·B의 행을 넣고 A로 `set request.jwt.claim.sub`.
  - `hardening.sql`의 ⑤ 부분을 `\i`로 실행한다.
  - 단언(`do $$ ... assert ... $$`): A의 행 0개, B의 행은 그대로, `auth.users`에 A 없음·B 있음, claim이 비었을 때 `delete_my_account()`는 오류.
- [ ] **Step 2: 함수 없이 실행해 실패 확인.** `psql -d moabom_test -f supabase/test-account.sql`(로컬 PG17, 사용자 PC에 설치된 것. 없으면 사용자에게 묻는다). 예상: 함수 없음 오류.
- [ ] **Step 3: `hardening.sql`에 ⑤·⑥ 추가.** 앞의 주석 스타일(무엇을 하는지·실행하지 않으면 어떻게 되는지)을 따른다.
- [ ] **Step 4: 다시 실행해 통과 확인.** 예상: 단언 모두 통과(오류 없음).
- [ ] **Step 5: 시험 DB 지우기.** `dropdb moabom_test`
- [ ] **Step 6: 커밋.** `feat(db): 계정 삭제 함수와 서버 깨우기 함수 (사용자가 운영에 실행)`

### Task 8: Apple 철회 서버 함수와 계정 삭제 화면

**Files:**
- Create: `api/_apple.js` (client secret 만들기), `api/apple-revoke.js` (Edge, `runtime: 'edge'`)
- Test: `src/test/appleRevoke.test.ts`
- Create: `src/renderer/src/api/account.ts`, Test: `src/renderer/src/api/account.test.ts`
- Create: `src/renderer/src/components/DeleteAccountDialog.tsx`
- Modify: `src/renderer/src/components/SettingsModal.tsx:335-379` (계정 카드 맨 아래, 로그인했고 `!isElectron`일 때 `계정 삭제` 줄, `tone` 경고)

**Interfaces:**
- Consumes: `apiUrl`, `nativePlatform`, `kvRemove` (Task 1), `signOutHere` (`api/auth.ts`), `getAppleAuthorizationCode()` (Task 10이 만든다. 이 Task에서는 `account.ts`가 의존성으로 받는다)
- Produces:
  - `api/_apple.js`: `makeClientSecret({ teamId, keyId, clientId, privateKeyPem, now }): Promise<string>`. ES256 JWT, `iss=teamId`, `aud='https://appleid.apple.com'`, `sub=clientId`, `iat=now`, `exp=now+300`. WebCrypto `importKey('pkcs8')`.
  - `api/apple-revoke.js`: `POST { code }`, `Authorization: Bearer <supabase access token>`.
    1. `GET ${SUPABASE_URL}/auth/v1/user`로 토큰을 확인한다. 아니면 401.
    2. `https://appleid.apple.com/auth/token`(`grant_type=authorization_code`)으로 refresh token을 받는다.
    3. `https://appleid.apple.com/auth/revoke`(`token_type_hint=refresh_token`)로 철회한다.
    4. 성공하면 `{ ok: true }`, 실패하면 502와 `{ error }`.
    - 환경 변수: `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`, `APPLE_CLIENT_ID`(=`com.jae99.moabom`), `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
    - `withCors` 적용, OPTIONS 사전 요청 처리(`Authorization` 헤더 때문).
  - `account.ts`: `deleteMyAccount(deps: { provider: string | null; platform: 'ios'|'android'|'web'; getAppleCode: () => Promise<string>; accessToken: string; fetcher?: typeof fetch; rpc: (fn: 'delete_my_account') => Promise<{ error: unknown }>; clearLocal: () => void; signOut: () => Promise<void> }): Promise<void>`
    - 순서: provider가 `'apple'`이고 platform이 `'ios'`면 철회 요청, 실패하면 `Error('Apple 연결을 끊지 못했어요. 잠시 뒤 다시 시도해 주세요.')`를 던지고 **지우지 않는다**. 그다음 `rpc`, `clearLocal`, `signOut`.
    - 아이폰이 아닌 곳의 Apple 계정은 철회 없이 지운다(내 결정: Apple 로그인은 아이폰 앱에만 두므로 드문 경우다. 남은 연결은 사용자가 Apple ID 설정에서 끊을 수 있다).
  - `DeleteAccountDialog`: 1단계 `계정을 삭제할까요?`, 본문 `이 계정의 모든 기록·명대사·작품집·휴지통이 클라우드에서 영구히 지워져요. 되돌릴 수 없어요. PC 앱에 남은 기록은 그 PC에서 따로 지워야 해요.`, 단추 `계속`. 2단계: 입력칸에 `삭제`를 정확히 입력해야 `계정 삭제` 단추가 켜진다. 누르는 동안 로딩 단추(두 번 누르기 막음). 끝나면 토스트 `계정을 삭제했어요`, 로그인 화면으로.

- [ ] **Step 1: 실패하는 테스트 작성**
  - `appleRevoke.test.ts`: `crypto.subtle.generateKey`로 만든 P-256 키를 PEM으로 내보내 `makeClientSecret`에 준다. 결과 JWT를 나누어 헤더 `{alg:'ES256',kid}`, 페이로드 `iss/aud/sub/exp-iat===300`을 확인하고, 공개 키로 서명을 검증해 true.
  - `account.test.ts`:
    - `apple on ios revokes then deletes`: 호출 순서 기록이 `['revoke','rpc','clearLocal','signOut']`.
    - `revoke failure stops before delete` (Review Focus 5): fetcher가 502를 주면 throw하고 rpc가 불리지 않는다.
    - `google account skips revoke`: 순서가 `['rpc','clearLocal','signOut']`.
    - `rpc error throws and keeps local data`: rpc가 `{error}`를 주면 throw하고 clearLocal이 불리지 않는다.
- [ ] **Step 2: 실패 확인.** `npx vitest run src/test/appleRevoke.test.ts src/renderer/src/api/account.test.ts`
- [ ] **Step 3: 구현.** 설정 화면은 `supabase.auth.getSession()`에서 `provider = session.user.app_metadata.provider`, `accessToken`을 읽는다. `clearLocal`은 `webApi.ts`의 `ANON` 키 넷을 `kvRemove`하고 `visibleTypes`는 남긴다.
- [ ] **Step 4: 통과 확인.** `npm run check`
- [ ] **Step 5: 커밋.** `feat: 계정 삭제 (두 번 확인, Apple 연결 끊기 먼저)`

### Task 8b: 삭제된 계정의 기록을 데스크톱이 다시 올리지 않는지 확인

**Files:**
- Read: `src/main/database.ts`의 dirty 행을 고르는 쿼리(`pushDirtyItems`가 부르는 `window.api.sync.*` 구현)
- Test: `src/main/database.account.test.ts` (sql.js를 node에서 쓰는 기존 테스트가 있으면 그 방식. 없으면 이 Task는 코드 읽기 확인으로 끝내고 결과를 커밋 메시지·PR에 적는다)

- [ ] **Step 1: 쿼리 확인.** dirty 행이 `user_id = :uid`(지금 로그인한 계정)로 걸러지는지 본다. 걸러지면 새 계정(새 uid)으로 로그인해도 예전 행은 올라가지 않는다. 예전 행은 설정의 `다른 계정의 기록 N개` 수동 복사로만 옮겨진다.
- [ ] **Step 2: 걸러지지 않으면** dirty 고르기에 `user_id = :uid` 조건을 더한다. 그리고 테스트 `rows of another uid are not returned as dirty`를 쓴다.
- [ ] **Step 3: `npm run check`, 커밋**(바꾼 경우만). `fix(sync): 다른 계정의 기록은 올리지 않기`

## Part C — Capacitor 앱

### Task 9: 앱 껍데기 만들기

**Files:**
- Create: `capacitor.config.ts`(저장소 루트), `ios/`, `android/`(`npx cap add`), `resources/icon.png`·`resources/splash.png`(지금 `public/icon-512.png`에서. 시작 그림은 `#faf7f1` 바탕에 로고)
- Modify: `package.json` scripts·devDependencies, `.gitignore`(`ios/App/Pods`, `android/.gradle`, `android/app/build`, `dist/app`)
- Modify: `ios/App/App/Info.plist`(URL scheme `moabom`, 표시 이름 `모아봄`, `ITSAppUsesNonExemptEncryption=false`), `android/app/src/main/AndroidManifest.xml`(`moabom://auth-callback` intent-filter, `android:autoVerify` 없음)

**Interfaces:**
- Produces:
  - `capacitor.config.ts`: `{ appId: 'com.jae99.moabom', appName: '모아봄', webDir: 'dist/app', ios: { contentInset: 'never' }, plugins: { SplashScreen: { launchAutoHide: false, backgroundColor: '#faf7f1' } } }`
  - scripts: `"build:app": "vite build --config vite.web.config.ts --mode app --outDir dist/app && cap sync"`, `"app:android": "npm run build:app && cap run android"`
  - devDependencies: `@capacitor/cli`, `@capacitor/ios`, `@capacitor/android`, `@capacitor/app`, `@capacitor/browser`, `@capacitor/share`, `@capacitor/haptics`, `@capacitor/status-bar`, `@capacitor/splash-screen`, `@capacitor-community/apple-sign-in`, `@capacitor/assets`(아이콘 생성용). **설치(npm install)는 사용자 허락을 받은 뒤 한다**(내려받기 규칙).

- [ ] **Step 1: 사용자 허락을 받고 패키지 설치.** 패키지 이름과 크기를 알린다.
- [ ] **Step 2: `npx cap init`에 해당하는 설정 파일 작성, `npx cap add android`, `npx cap add ios`.** 윈도우에서도 `ios/` 폴더는 만들어진다(빌드만 맥에서).
- [ ] **Step 3: 아이콘·시작 그림 생성.** `npx @capacitor/assets generate --iconBackgroundColor '#faf7f1' --splashBackgroundColor '#faf7f1'`
- [ ] **Step 4: 앱 빌드 확인.** `npm run build:app`. 예상: `dist/app/index.html`이 생기고 `cap sync`가 오류 없이 끝난다.
- [ ] **Step 5: 웹·데스크톱이 그대로인지 확인.** `npm run check && npm run build:web && npm run build`. 예상: 모두 성공. `electron-builder.json5`의 files에 `ios/`·`android/`가 들어가지 않는지 확인한다(들어가면 제외 추가).
- [ ] **Step 6: 커밋.** `feat(mobile): Capacitor 앱 껍데기 (com.jae99.moabom)`

### Task 10: 앱 연결 — 로그인, 상태 표시줄, 뒤로 가기

**Files:**
- Create: `src/renderer/src/native/nativeAuth.ts`, Test: `src/renderer/src/native/nativeAuth.test.ts`
- Create: `src/renderer/src/native/nativeShell.ts`
- Modify: `src/renderer/src/api/auth.ts` (`startGoogleSignIn` 앱 분기, `startAppleSignIn`, `getAppleAuthorizationCode`)
- Modify: `src/renderer/src/components/AuthScreen.tsx` (아이폰 앱에서만 `Apple로 로그인` 단추. Google 계정 안내 문구)
- Modify: `src/renderer/src/main.web.tsx` (앱이면 `installNativeAuthListener()`·`installNativeShell()`, 서비스 워커·새 버전 확인 건너뜀)

**Interfaces:**
- Consumes: `isNativeApp`, `nativePlatform` (Task 1)
- Produces:
  - `parseAuthCallback(url: string): { code: string } | { error: string } | null`: `moabom://auth-callback?code=...`이면 code, `error_description`이 있으면 error, 다른 주소는 null.
  - `installNativeAuthListener(): void`: `App.addListener('appUrlOpen')`. code면 `supabase.auth.exchangeCodeForSession(code)` 뒤 `Browser.close()`, error면 토스트.
  - `startGoogleSignIn()` 앱 분기: `redirectTo: 'moabom://auth-callback'`, `skipBrowserRedirect: true`, `Browser.open({ url })`.
  - `startAppleSignIn(): Promise<string | null>`: 아이폰 전용. 원래 nonce를 만들고 SHA-256 hex를 플러그인 `authorize({ clientId: 'com.jae99.moabom', scopes: 'email name', nonce: hashed })`에 넘긴 뒤 `supabase.auth.signInWithIdToken({ provider: 'apple', token: identityToken, nonce: raw })`. 실패 문구는 `startGoogleSignIn`과 같은 톤.
  - `getAppleAuthorizationCode(): Promise<string>`: 같은 플러그인으로 다시 인증해 `authorizationCode`를 돌려준다(Task 8이 씀).
  - `installNativeShell(): void`:
    - `SplashScreen.hide()`(첫 그리기 뒤).
    - `StatusBar.setStyle`: `data-theme`가 dark면 Dark, 아니면 Light. `<html>`의 data-theme·data-pal 변경을 `MutationObserver`로 따라간다.
    - `App.addListener('backButton')`: 열린 `[role="dialog"]`가 있으면 `document`에 `Escape` keydown을 보내고, 없으면 `App.minimizeApp()`.
    - `App.addListener('appStateChange', s => !s.isActive && kvFlush())`.
  - Apple 로그인은 아이폰 앱에만 둔다(내 결정, spec이 빌더에게 맡긴 것). 사용자는 운영 Supabase의 Apple 공급자 Client IDs에 `com.jae99.moabom`을 넣는다(Task 14 Step 6 안내에 포함).
  - 정한 문구: AuthScreen 안내 `PC·웹에서 Google로 쓰셨다면 Google로 로그인하세요`. Apple로 처음 들어온 빈 계정(기록 0개, `provider==='apple'`)에는 같은 문구를 토스트로 한 번(kv 키 `appleHintShown`).

- [ ] **Step 1: 실패하는 테스트 작성.**
  - `parseAuthCallback('moabom://auth-callback?code=abc')`는 `{code:'abc'}`
  - `...?error=access_denied&error_description=x`는 `{error:'x'}`
  - `'https://example.com'`은 null
- [ ] **Step 2: 실패 확인.** `npx vitest run src/renderer/src/native/nativeAuth.test.ts`
- [ ] **Step 3: 구현.** 플러그인은 `isNativeApp()` 분기 안에서 동적 `import()`해 웹 번들에 넣지 않는다.
- [ ] **Step 4: 통과 확인.** `npm run check`
- [ ] **Step 5: 안드로이드 에뮬레이터에서 확인**(사용자 PC에 Android Studio가 있을 때. 없으면 Task 12의 `apk-android-*` 빌드로 받은 apk를 휴대폰에서).
  - 갈래 고르기 → 투어 → 로그인 없이 기록 추가 → 앱 종료·재시작 뒤 기록이 남는지 확인.
  - 뒤로 가기가 창을 닫는지 확인.
  - **Google 로그인은 시험용 계정으로만** 확인. 운영 Supabase에 `moabom://auth-callback` Redirect URL이 등록된 뒤에만 가능(사용자 작업). 가족 계정으로 로그인하지 않는다.
- [ ] **Step 6: 커밋.** `feat(mobile): 앱 로그인(Google·Apple), 상태 표시줄, 뒤로 가기`

### Task 11: 공유하기와 진동

**Files:**
- Create: `src/renderer/src/native/share.ts`, `src/renderer/src/native/haptics.ts`
- Test: `src/renderer/src/native/share.test.ts`
- Modify: `src/renderer/src/components/DetailModal.tsx` (작품 상세에 `공유` 단추), `src/renderer/src/components/QuotesModal.tsx` (명대사마다 `공유`)
- Modify: 저장·별점·완료 표시 지점(`store/useStore.ts`의 `addItem`·`updateItem` 성공 뒤, `components/StarRating.tsx` 변경 시)에 `tap()`

**Interfaces:**
- Produces:
  - `shareText(p: { title: string; text: string }): Promise<'shared' | 'copied' | 'cancelled'>`: 앱이면 `@capacitor/share`. 웹은 `navigator.share`가 있으면 그것을 쓰고, 없으면 `navigator.clipboard.writeText`로 복사한 뒤 토스트 `복사했어요`. 사용자가 취소하면 `'cancelled'`(토스트 없음).
  - `formatShareText(item: Item, quote?: Quote): string`: 명대사면 `“{문장}”\n— {제목}{, p.쪽}`, 작품이면 `{제목} ({TYPE_LABEL}) ★{별점}\n{감상 앞 200자}`. 별점이 없으면 별 부분을 뺀다.
  - `tap(): void`: 앱일 때만 `Haptics.impact({ style: ImpactStyle.Light })`. 웹은 아무것도 안 한다. 끄는 설정은 두지 않는다(내 결정: 가벼운 진동 몇 곳뿐).

- [ ] **Step 1: 실패하는 테스트 작성.** `formatShareText`에 별점 4.5, 감상 250자인 작품을 주면 첫 줄 `제목 (도서) ★4.5`, 둘째 줄 200자. 쪽이 있는 명대사, 별점이 없는 작품도 확인. `shareText`: `navigator.share`가 없고 clipboard stub이면 `'copied'`, share가 `AbortError`로 reject하면 `'cancelled'`.
- [ ] **Step 2: 실패 확인.** `npx vitest run src/renderer/src/native/share.test.ts`
- [ ] **Step 3: 구현.**
- [ ] **Step 4: 통과 확인.** `npm run check`
- [ ] **Step 5: 커밋.** `feat: 작품·명대사 공유하기, 앱에서 가벼운 진동`

## Part D — 빌드·제출과 운영

### Task 12: 깃허브 Actions — 태그 빌드·제출, 서버 깨우기

**Files:**
- Create: `.github/workflows/mobile.yml`
- Create: `.github/workflows/keepalive.yml`
- Create: `scripts/supabase-ping.mjs`
- Create: `fastlane/` 없이 간다(내 결정: `xcodebuild -allowProvisioningUpdates` + App Store Connect API 키로 자동 서명, 업로드는 `xcrun altool`. 도구가 하나 줄어든다)

**Interfaces:**
- Produces:
  - `scripts/supabase-ping.mjs`: 환경 변수 `SUPABASE_URL`·`SUPABASE_ANON_KEY`로 `POST /rest/v1/rpc/keepalive`. 200이면 exit 0, 아니면 `서버가 응답하지 않아요 (상태)`를 찍고 exit 1. `.env`를 읽지 않는다.
  - `mobile.yml` 트리거 태그(치즈와 같은 이름): `build-ios-*`, `submit-ios-*`, `build-android-*`, `submit-android-*`, `apk-android-*`.
    - 공통: `npm ci` → `npm run build:app`. env `VITE_SUPABASE_URL`·`VITE_SUPABASE_ANON_KEY`·`VITE_SENTRY_DSN`은 Secrets.
    - iOS(`macos-latest`): `xcodebuild archive -workspace ios/App/App.xcworkspace -scheme App -allowProvisioningUpdates -authenticationKeyPath ... -authenticationKeyID ... -authenticationKeyIssuerID ...`, 그다음 `-exportArchive`(method app-store-connect). `submit-ios-*`는 `xcrun altool --upload-app`으로 TestFlight에 올린다.
    - Android(`ubuntu-latest`, JDK 21): 키스토어 base64를 풀어 `./gradlew bundleRelease`(서명 값은 env). `submit-android-*`는 `r0adkll/upload-google-play`로 비공개 테스트 트랙. `apk-android-*`는 `assembleRelease`의 apk를 아티팩트로.
    - `submit-*` 작업은 첫 단계에서 `node scripts/supabase-ping.mjs`를 돌리고, 실패하면 제출하지 않는다.
    - 빌드 번호는 `github.run_number`, 앱 버전은 `package.json` version.
  - `keepalive.yml`: `schedule: cron '0 3 */3 * *'`와 `workflow_dispatch`. `node scripts/supabase-ping.mjs`만 실행한다.
  - Secrets 이름: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SENTRY_DSN`, `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8`, `APPLE_TEAM_ID`, `ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, `PLAY_SERVICE_ACCOUNT_JSON`.

- [ ] **Step 1: `supabase-ping.mjs` 작성, 가짜 주소로 실패 확인.** `SUPABASE_URL=http://127.0.0.1:9 SUPABASE_ANON_KEY=x node scripts/supabase-ping.mjs`. 예상: exit 1, 안내 문구.
- [ ] **Step 2: 두 워크플로 작성.** `actionlint`가 있으면 돌린다(없으면 YAML 문법만 `node -e`로 확인).
- [ ] **Step 3: 서버 깨우기가 '활동'으로 쳐지는지 Supabase 문서로 확인.** 아니면 표를 읽지 않는 다른 요청으로 바꾸고 이유를 주석에 적는다.
- [ ] **Step 4: 커밋.** `ci(mobile): 태그로 앱 빌드·제출, 3일마다 서버 깨우기`
- [ ] **Step 5: 첫 시험 빌드는 사용자 작업(Secrets·Apple·Play 준비)이 끝난 뒤, 사용자 승인을 받고 `apk-android-test1` 태그부터.** 결과 apk로 Task 10 Step 5를 확인한다.

### Task 13: 출시 준비물과 규칙

**Files:**
- Create: `public/privacy.html`(개인정보처리방침), `public/delete-account.html`(계정 삭제 안내: 앱·웹 설정 > 계정 > 계정 삭제, 로그인할 수 없으면 연락처). `vercel.json` rewrites가 이 파일을 가리지 않는지 확인.
- Create: `docs/store/listing-ko.md`(앱 이름, 부제, 소개, 키워드, 심사 메모 `로그인 없이 쓰기로 모든 기능을 둘러볼 수 있어요`, 개인정보 라벨·데이터 보안 답안: 이메일·사용자 콘텐츠·오류 기록, 추적 없음)
- Modify: `CLAUDE.md` '지킬 것'에 한 줄: `**스토어 앱은 몇 주 늦게 바뀐다.** Supabase 표는 칸을 더하기만 하고(지우기·이름 바꾸기 금지, 새 칸은 기본값), api/*.js는 예전 요청 모양을 계속 받는다.`

- [ ] **Step 1: korean-privacy-terms 스킬로 개인정보처리방침 초안을 쓴다.** 수집 항목은 Google·Apple 로그인 이메일, 기록 내용, 오류 보고(Sentry). 사업자 정보 칸은 비워 두고 사용자에게 확인을 받는다. 정적 HTML로 옮긴다.
- [ ] **Step 2: 계정 삭제 안내·스토어 문구 작성.** 문구는 쉬운 한국어로 쓰고 확인되지 않은 주장은 넣지 않는다.
- [ ] **Step 3: CLAUDE.md 규칙 추가.**
- [ ] **Step 4: 출시 전 체크리스트.** 전역 CLAUDE.md의 20개 항목을 통과·실패·해당 없음으로 `docs/store/prelaunch-checklist.md`에 적는다.
- [ ] **Step 5: 커밋.** `docs(store): 개인정보처리방침·계정 삭제 안내·스토어 문구·출시 점검`

## Part E — 확인과 출시 (각 단계 사용자 승인)

### Task 14: 리뷰·스크린샷·배포 순서

- [ ] **Step 1: 전체 검사.** `npm run check && npm run build:web && npm run build && npm run build:app`. 모두 성공해야 한다.
- [ ] **Step 2: 브랜치 전체 코드 리뷰**(superpowers:requesting-code-review). 찾은 버그를 고친다.
- [ ] **Step 3: 스크린샷.** 갈래 고르기, 설정 '보이는 갈래', 계정 삭제 두 단계, 서버가 멈췄어요, 공유 단추. 밝게·어둡게, 휴대폰 폭(390×844) 앱 빌드 또는 웹 개발 서버. 보여 주고 승인을 기다린다.
- [ ] **Step 4: 웹 배포 승인 요청.** CORS·계정 삭제·`/privacy`가 운영 웹에 있어야 앱이 동작한다. 승인되면 `npm run deploy:web`. 배포 뒤 Review Focus 3을 운영 주소에서 확인한다(앱 출처 헤더로 같은 검색어를 두 번 불러 ACAO 확인).
- [ ] **Step 5: 데스크톱 릴리스 여부 묻기.** 이번 변경 중 데스크톱에 보이는 것은 없다(갈래·삭제·공유는 웹·앱 경로 또는 `isNativeApp`). 버전만 맞추려면 승인을 받고 `npm run release`.
- [ ] **Step 6: 사용자 작업 안내**(spec '사용자가 직접 해야 하는 일' 1–6). 하나씩 끝났는지 확인한다. 운영 SQL은 `hardening.sql` ⑤·⑥을 사용자가 실행한다.
- [ ] **Step 7: 시험 빌드 → TestFlight 내부 테스트·플레이 비공개 테스트**(12명·14일). 태그마다 승인을 받는다.
- [ ] **Step 8: 심사 제출**(승인 뒤 `submit-*` 태그). 제출 전 서버 깨어 있음 확인은 워크플로가 하고, 사용자도 대시보드에서 본다.

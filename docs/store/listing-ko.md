# 모아봄 스토어 문구 (App Store · Google Play)

쉬운 한국어. 확인되지 않은 주장(최고, 사용자 수, 평점)은 쓰지 않는다. 이 문서의 `[ ]` 칸은 사용자가 채운다.

## 기본 정보

| 칸 | 내용 |
| --- | --- |
| 앱 이름 | 모아봄 (홈 화면 아이콘 아래 이름) |
| App Store 이름 | 모아봄 - 책·영화 기록장 ("모아봄"은 다른 앱이 이미 씀. 2026-12-15 App Store Connect에 앱 만듦, Apple ID 6847402257, SKU `moabom-ios`) |
| 부제 (iOS 30자 이내) | 책·영화·드라마·다큐 기록장 |
| 짧은 설명 (Play 80자 이내) | 본 것, 읽은 것을 한곳에 모아 두는 기록 앱 |
| 카테고리 | 라이프스타일 (대안: 도서) |
| 가격 | 무료, 광고 없음, 앱 안 결제 없음 |
| 지원 URL | https://moabom-app.vercel.app |
| 개인정보처리방침 URL | https://moabom-app.vercel.app/privacy.html |
| 계정 삭제 안내 URL (Play 필수) | https://moabom-app.vercel.app/delete-account.html |
| 연락처 이메일 | bobq369@gmail.com |
| 판매 지역 | 대한민국 |

## 소개 (긴 설명)

```
읽은 책, 본 영화와 드라마, 다큐를 한곳에 모아 두는 기록 앱이에요.

· 책·영화·드라마·다큐를 검색해서 바로 담아요
· 별점과 감상을 적어요
· 마음에 남은 명대사를 따로 모아 둬요
· 작품집으로 나만의 목록을 만들어요
· 잘못 지워도 휴지통에서 15일 안에 되살릴 수 있어요
· 작품과 명대사를 공유해요
· 로그인 없이도 써요. 로그인하면 폰, PC, 웹에서 같은 기록을 볼 수 있어요
· 광고가 없고, 쓰는 기록을 광고나 추적에 쓰지 않아요

로그인 없이 쓰면 기록은 이 폰에만 저장돼요. 로그인하면 Google 또는 Apple 계정으로 기록이 클라우드에 저장돼요.
설정에서 계정과 기록을 언제든 삭제할 수 있어요.
```

## 키워드 (iOS 100자 이내, 쉼표로 구분)

`독서,기록,영화,드라마,다큐,별점,감상,명대사,리뷰,독서노트,책장,작품집,일기`

## 심사 메모 (App Review / Play 앱 액세스)

```
로그인 없이 쓰기로 모든 기능을 둘러볼 수 있어요.
(첫 화면의 '로그인 없이 쓰기' 버튼. 계정 만들기가 필요 없어요.)
로그인은 Google, Apple(iPhone)만 지원해요. 로그인한 뒤 설정 > 계정 > 계정 삭제에서 계정과 클라우드 기록을 지울 수 있어요.
```

## 앱 개인정보 (App Privacy 라벨) · 데이터 보안 (Play Data safety)

| 항목 | 수집? | 용도 | 사용자와 연결? | 추적? |
| --- | --- | --- | --- | --- |
| 이메일 주소 (연락처 정보) | 예 | 앱 기능(로그인·계정) | 예 | 아니요 |
| 이름 (Google이 줄 때만) | 예 | 앱 기능(계정 표시) | 예 | 아니요 |
| 사용자 콘텐츠 (작품 기록·감상·명대사) | 예 | 앱 기능(저장·동기화) | 예 | 아니요 |
| 사용자 ID (계정 번호) | 예 | 앱 기능 | 예 | 아니요 |
| 비정상 종료·오류 데이터 (Sentry) | 예 | 앱 기능(오류 해결) | 아니요 (오류 기록에 계정 번호·이메일을 넣지 않아 사용자와 이어지지 않음) | 아니요 |
| 위치, 연락처, 사진, 구매, 검색 기록, 광고 ID | 아니요 | | | |

- 추적(tracking) 없음. 광고 SDK·분석 SDK 없음. 제3자 광고 공유 없음.
- 전송 중 암호화: 예 (HTTPS).
- 삭제 요청: 예. 앱 안(설정 > 계정 > 계정 삭제)과 웹 주소(위 계정 삭제 안내 URL)에서 가능.
- Play 데이터 공유: 서비스 제공 업체(Supabase, Sentry)에 처리 위탁하는 것은 "공유"가 아니라 "서비스 제공자 처리"로 답한다. 사용자가 콘솔 문구를 보고 확인.
- 연령 등급: 폭력·성인 콘텐츠 직접 제공 없음(작품 검색 결과는 외부 서비스 제공). 사용자가 문항을 읽고 직접 답한다.

## 스크린샷 문구 후보

1. 본 것, 읽은 것을 한곳에
2. 별점과 감상을 남겨요
3. 마음에 남은 명대사 모음
4. 작품집으로 나만의 목록
5. 로그인 없이도 바로 시작

## 사용자가 콘솔·대시보드에서 할 일 (이미 알려진 것)

- [x] Supabase > Authentication > URL Configuration > Redirect URLs에 `moabom://auth-callback` 추가 (2026-12-14)
- [x] Supabase > Authentication > Providers > Apple: 켜고 Client ID를 `com.jae99.moabom`으로 설정 (2026-12-14, 앱 안 로그인만 써서 Secret Key는 비워 둠)
- [x] Apple Developer에서 com.jae99.moabom에 Sign in with Apple 기능 켜기 (2026-12-15: 앱 ID를 새로 등록하고 이 앱만의 기준 앱 ID로 켬)
  (Certificates, Identifiers & Profiles > Identifiers > `com.jae99.moabom` > Sign In with Apple 체크 > Save).
  앱에는 `ios/App/App/App.entitlements`로 이 기능을 쓴다고 적어 뒀어요. 켜지 않으면 아이폰에서 Apple 로그인·Apple 계정 삭제가 실패해요.
- [x] Vercel 프로젝트 > Settings > Environment Variables (Production)에 아래 6개 넣기 (2026-12-15 두 프로젝트 모두 완료, 적용은 다시 배포한 뒤). `api/apple-revoke.js`가 읽는 이름 그대로예요.
  두 프로젝트(moabom-app, moabom) 모두에 넣고, 다 넣은 뒤 `npm run deploy:web`으로 한 번 다시 올려야 적용돼요.
  없으면 아이폰에서 Apple로 로그인한 계정을 지울 때 "Apple 연결을 끊지 못했어요. 잠시 뒤 다시 시도해 주세요."가 뜨고 계정은 지워지지 않아요
  (서버는 "아직 준비되지 않았어요"라고 답하지만 앱은 그 문구 대신 이 문구를 보여 줘요).
  - `APPLE_TEAM_ID` — Apple 개발자 팀 ID (10자리) — `B5PZ5JX6MR`, 두 프로젝트 모두 넣음(2026-12-15)
  - `APPLE_KEY_ID` — Sign in with Apple을 켠 키(Keys)의 ID — 키 "Moabom Sign in with Apple" `7JAMTNHBTA`, 두 프로젝트 모두 넣음(2026-12-15)
  - `APPLE_PRIVATE_KEY` — 그 키 파일(`AuthKey_7JAMTNHBTA.p8`) 내용 전체 — 두 프로젝트 모두 넣음(2026-12-15, Secret)
  - `APPLE_CLIENT_ID` — 꼭 `com.jae99.moabom` (앱 번들 ID. Services ID가 아님) — 두 프로젝트 모두 넣음(2026-12-14)
  - `VITE_SUPABASE_URL` — Supabase 프로젝트 주소 (로그인 확인에 씀) — 두 프로젝트 모두 있음(2026-12-14)
  - `VITE_SUPABASE_ANON_KEY` — Supabase anon 공개 키 — 두 프로젝트 모두 있음(2026-12-15). `VITE_` 이름은 Vercel이 Secret으로 못 넣게 해서 moabom 쪽은 Config로 넣음
- [x] GitHub 리포 Secrets 10개 등록 (`.github/workflows/mobile.yml` 맨 위 설명 참고)
  `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8`, `APPLE_TEAM_ID`,
  `ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` — 2026-12-15 모두 들어감
  - `APPLE_TEAM_ID`=`B5PZ5JX6MR`, `ANDROID_KEY_ALIAS`=`upload`
  - `PLAY_SERVICE_ACCOUNT_JSON`은 쓰지 않음: 조직 정책(`iam.disableServiceAccountKeyCreation`, 새 조직 기본값)이 서비스 계정 키 만들기를 막아서,
    Google Play 업로드는 **키 없는 로그인(Workload Identity Federation)**으로 바꿈(2026-12-15)
- [x] Google Play 업로드용 키 없는 로그인 (2026-12-15)
  - Google Cloud 프로젝트 "Book"(`book-496515`, 번호 730581442897)에서 Google Play Android Developer API·IAM Service Account Credentials API 켬
  - 서비스 계정 `moabom-play-upload@book-496515.iam.gserviceaccount.com` (Cloud 역할 없음, 키 없음)
  - 워크로드 아이덴티티 풀 `github` / 공급업체 `moabom`(OIDC, 발급자 `https://token.actions.githubusercontent.com`),
    조건 `assertion.repository == 'Jae99-Hub/moabom'` → 이 리포의 GitHub Actions만 로그인 가능
  - 서비스 계정에 "작업 부하 ID 사용자" 역할: `principalSet://…/workloadIdentityPools/github/attribute.repository/Jae99-Hub/moabom`만
  - Play Console 사용자 및 권한: 서비스 계정을 모아봄 앱에만 초대, "앱 정보 보기"·"앱 품질 정보 보기"·"앱을 테스트 트랙으로 출시"만(프로덕션 출시 불가)
  - 확인함: `submit-android-1`(2026-12-15)이 키 없이 로그인해 1.6.10(버전 코드 11)을 내부 테스트에 올림 → Play Console "내부 테스터에게 제공됨"
  - 업로드 키는 `문서\모아봄 서명키\moabom-upload.jks`(별칭 `upload`, CN=minjae jung, C=KR, 10,000일). 파일과 비밀번호를 함께 백업할 것
  - App Store Connect API 키는 모아봄 전용 "Moabom CI"(**관리자** 권한): `ASC_KEY_ID`=`6JAJF7ZJNL`, `ASC_ISSUER_ID`=`b58c3052-63a5-4862-bb6a-42633efa8c58`, `ASC_KEY_P8`=`AuthKey_6JAJF7ZJNL.p8` 내용 전체.
    빌드가 클라우드 서명(`-allowProvisioningUpdates`)을 쓰므로 "앱 관리" 권한 키로는 "Cloud signing permission error"로 막힘(2026-12-15 submit-ios-2). 먼저 만든 "Moabom Upload"(`C694D66692`, 앱 관리)는 2026-12-15 무효화함. 바탕화면의 `AuthKey_C694D66692.p8`도 지워도 됨
- [x] 2026-12-15 Play Console(개발자 계정 GoyoJae, 개인)에 앱 만듦: 이름 '모아봄 - 책·영화 기록장', 패키지 `com.jae99.moabom`, 한국어, 앱·무료, 앱 ID 4973303635844324191
  - 개인 계정이라 정식 출시 전에 비공개 테스트(테스터 12명 이상, 14일)를 거쳐야 함
- [x] 2026-12-15 첫 안드로이드 빌드 성공: `apk-android-4`(APK, 버전 코드 9), `build-android-3`(AAB, 버전 코드 10, 1.6.10). 버전 코드는 GitHub Actions 실행 번호라 늘 커짐
  - 앞의 실패: apple-sign-in 플러그인의 옛 proguard 설정(AGP 9) → `scripts/fix-native-plugins.mjs`(postinstall)로 고침. `ANDROID_KEYSTORE_PASSWORD`가 키와 달랐음 → 다시 넣음. 이제 빌드 앞 '키스토어 확인' 단계가 먼저 알려 줌
- [x] Google Play 첫 업로드를 Play Console에서 손으로 함 (2026-12-15, 내부 테스트 트랙, 1.6.10 버전 코드 10, `build-android-3`의 AAB). 그 뒤부터 `submit-android-*` 태그로 자동 제출(서비스 계정 JSON 필요)
  - 테스터 목록 '모아봄 테스터'(계정 주인 Gmail 1명). 참여 링크: https://play.google.com/apps/internaltest/4700898028023238562
  - Play 앱 서명은 Google 관리 키(기본값). 우리 `.jks`는 업로드 키
- [ ] Supabase SQL Editor에서 `supabase/hardening.sql`의 ⑤ 실행 전 확인(읽기만) → 결과 확인 후 ⑤(계정 삭제 함수) 실행.
  ⑥(서버 깨우기 함수)은 선택이에요. 지금은 `keepalive.yml`이 표를 읽어서 깨우므로 실행하지 않아도 돼요.
- [x] `public/privacy.html`·`public/delete-account.html`의 운영자 이름·연락처 이메일·Supabase 서버 위치(서울) 채움 → 웹 배포 남음
- [ ] 두 HTML이 웹에 올라간 뒤 주소(`/privacy.html`, `/delete-account.html`)가 열리는지 확인한 다음 스토어에 제출

### 순서 (꼭 이 차례로)

⑤ 실행 전 확인 → ⑤ 실행 → (그 다음에) 웹 배포 (`npm run deploy:web`)

웹을 먼저 올리면 웹의 모든 가족에게 '계정 삭제' 단추가 보이는데, ⑤가 없으면 누르는 순간 서버 오류 문구가 떠요.
`npm run check:schema`(웹 배포가 먼저 돌림)는 계정 삭제 함수가 서버에 없으면 경고를 찍어요. 배포를 막지는 않으니 경고가 보이면 멈추고 ⑤부터 실행하세요.

### TestFlight (iOS)

- [x] 2026-12-15 첫 빌드 올림: `submit-ios-3` 태그 → 버전 1.6.10 (빌드 3). 앞의 `submit-ios-1`(Node 22라 실패), `submit-ios-2`(앱 관리 권한 키라 서명 실패)는 실패한 태그
- [x] 내부 테스트 그룹 '가족' 만듦(자동 배포 켬: 새 빌드가 올라오면 이 그룹에 바로 들어감). 계정 소유자 1명 초대함
- [ ] 가족을 넣으려면 먼저 App Store Connect '사용자 및 액세스'에 그 사람 Apple 계정을 사용자로 초대해야 그룹 목록에 보임 (내부 테스터는 팀 사용자만 됨)

## 기기에서 직접 확인할 것 (테스트 빌드를 폰에 깐 뒤, 제출 전에)

자동 테스트로는 볼 수 없는 것들이에요. 실제 기록이 아닌 시험용 계정·기록으로 확인해요.

아이폰
- [ ] Apple로 로그인 — 첫 화면과 설정 > 계정(로그인 없이 쓰다가 설정에서) 둘 다. 창을 닫으면 아무 알림도 없어야 해요
- [ ] Apple로 로그인한 시험 계정을 설정 > 계정 > 계정 삭제로 지우기 — Apple 창이 한 번 더 뜨고, 지운 뒤 로그인 화면으로 돌아오는지
- [ ] 설정 > 백업 > 내보내기 — 공유 창이 뜨고 '파일에 저장'으로 저장한 뒤에만 "백업 파일을 저장했어요". 공유 창을 닫으면 "저장하지 못했어요"
- [ ] 설정 > 백업 > 파일에서 되돌리기 — 먼저 지금 기록을 저장하는 공유 창이 뜨고, 그 창을 닫으면 되돌리지 않아야 해요. 저장하면 고른 파일로 바뀌는지

안드로이드
- [ ] 위의 내보내기·되돌리기를 똑같이 (공유 창에서 Drive나 '파일'에 저장)
- [ ] 상태 표시줄·아래 이동 막대가 머리글이나 아래 탭을 가리지 않는지 (화면 가장자리 여백 — 기기마다 다를 수 있어 두 대 이상)
- [ ] 뒤로 가기 버튼 — 열린 창이 먼저 닫히고, 아무 창도 없을 때는 앱이 뒤로 내려가는지(꺼지지 않음)
- [ ] 앱을 완전히 끈 상태에서 Google 로그인 돌아오기(딥링크로 앱이 처음부터 켜질 때) — 로그인이 이어지고 "로그인하지 못했어요"가 잘못 뜨지 않는지

웹 배포 뒤 (검색이 앱에서 되는지)
- [ ] 앱에서 같은 검색어를 두 번 검색 — 두 번 다 결과가 나와야 해요. 서버 응답에 `Access-Control-Allow-Origin`(앱 주소)과 `Vary: Origin`이 있는지
  아이폰 앱 주소(`capacitor://localhost`)와 안드로이드 앱 주소(`https://localhost`)를 둘 다 확인해요. 응답의 `Access-Control-Allow-Origin`이 보낸 주소와 같아야 해요.
  (예: `curl -sI -H "Origin: capacitor://localhost" "https://moabom-app.vercel.app/api/books?q=harry"`을 두 번,
  `curl -sI -H "Origin: https://localhost" "https://moabom-app.vercel.app/api/books?q=harry"`도 두 번)
- [ ] 웹에서 먼저 검색한 같은 검색어를 앱에서 검색해도 되는지. Vercel이 앱 주소 표시 없는 저장된 응답을 돌려주면 앱 검색이 막혀요.
  그때는 앱 주소에서 온 요청의 응답에 `Cache-Control: private`을 붙여 저장되지 않게 고쳐요

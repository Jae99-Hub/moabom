# 모아봄 스토어 문구 (App Store · Google Play)

쉬운 한국어. 확인되지 않은 주장(최고, 사용자 수, 평점)은 쓰지 않는다. 이 문서의 `[ ]` 칸은 사용자가 채운다.

## 기본 정보

| 칸 | 내용 |
| --- | --- |
| 앱 이름 | 모아봄 |
| 부제 (iOS 30자 이내) | 책·영화·드라마·다큐 기록장 |
| 짧은 설명 (Play 80자 이내) | 본 것, 읽은 것을 한곳에 모아 두는 기록 앱 |
| 카테고리 | 라이프스타일 (대안: 도서) |
| 가격 | 무료, 광고 없음, 앱 안 결제 없음 |
| 지원 URL | https://moabom-app.vercel.app |
| 개인정보처리방침 URL | https://moabom-app.vercel.app/privacy.html |
| 계정 삭제 안내 URL (Play 필수) | https://moabom-app.vercel.app/delete-account.html |
| 연락처 이메일 | [연락처 이메일] |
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

- [ ] Supabase > Authentication > URL Configuration > Redirect URLs에 `moabom://auth-callback` 추가
- [ ] Supabase > Authentication > Providers > Apple: Client ID를 `com.jae99.moabom`으로 설정
- [ ] GitHub 리포 Secrets 12개 등록 (`.github/workflows/mobile.yml` 맨 위 설명 참고)
  `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `VITE_SENTRY_DSN`, `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8`, `APPLE_TEAM_ID`,
  `ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, `PLAY_SERVICE_ACCOUNT_JSON`
- [ ] Google Play는 첫 업로드를 Play Console에서 손으로 한다 (그 뒤부터 `submit-android-*` 태그로 자동 제출)
- [ ] Supabase SQL Editor에서 `supabase/hardening.sql`의 ⑤ 실행 전 확인(읽기만) → 결과 확인 후 ⑤(계정 삭제 함수), ⑥(서버 깨우기) 실행
- [ ] `public/privacy.html`·`public/delete-account.html`의 `[운영자 이름]`, `[연락처 이메일]`, Supabase 서버 위치 확인 칸을 채우고 웹 배포
- [ ] 두 HTML이 웹에 올라간 뒤 주소(`/privacy.html`, `/delete-account.html`)가 열리는지 확인한 다음 스토어에 제출

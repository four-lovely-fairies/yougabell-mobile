# yougabell-mobile

육아벨의 네이티브 셸. 직접 화면을 그리는 앱이 아니라, `yougabell-web`을 WebView로 띄우고 그 위에 네이티브 능력만 얹는 얇은 컨테이너다. 푸시 알림, 보안 저장소, 카메라, 딥링크 — 웹이 못 하는 것들만 담당한다.

이렇게 짜는 이유는 단순하다. UI를 web 한 곳에만 두면, 화면을 고칠 때 앱을 다시 빌드해서 스토어 심사를 받을 필요가 없다. web을 배포하는 순간 앱 사용자에게도 반영된다. 앱은 "OS와 web 사이의 다리" 역할에 집중한다.

Expo SDK 54 + React Native 0.81 기반이고, 빌드·배포는 EAS로 한다.

## 네이티브와 웹을 잇는 다리

이 레포의 심장은 `webview/webview-bridge.ts`다. WebView와 네이티브가 `postMessage`로 주고받는 메시지 프로토콜을 여기서 단일 정의한다. 모든 메시지는 `{ type, payload? }` 모양이고 타입이 붙어 있다.

웹 → 네이티브로 가는 것들: `REQUEST_NATIVE_GOOGLE_SIGN_IN`, `REQUEST_NATIVE_APPLE_SIGN_IN`, `REQUEST_PUSH_PERMISSION`, `OPEN_EXTERNAL_URL`, `ONBOARDING_COMPLETE`, `LOGOUT` 같은 요청. Android Google 로그인은 네이티브 Google Sign-In의 ID Token을 Supabase 세션으로 교환하고, iOS Google 로그인은 외부 보안 브라우저 OAuth를 사용한다. 네이티브 → 웹으로는 `SUPABASE_SESSION_SYNC`(토큰 주입)나 로그인 취소/실패 알림이 돌아온다. 양쪽 타입 정의가 한 파일에 있어서, web 레포의 `lib/native-bridge.ts`와 짝을 맞추기 쉽다.

부팅 흐름도 토큰을 URL에 싣는 흔한 안티패턴을 피한다. WebView가 뜨면 `window.__YOUGABELL_NATIVE__ = true` 플래그를 심고, web이 `WEB_READY`를 보낼 때까지 기다렸다가 그제서야 `SUPABASE_SESSION_SYNC`로 세션을 넣어준다. web이 초기화를 마친 뒤에 인증 상태를 노출하는 셈이다.

## 로그인은 OS 차원에서

WebView 안에서 OAuth 팝업은 신뢰하기 어렵다. 그래서 로그인은 네이티브가 직접 처리한다.

Google은 Android에서 `@react-native-google-signin/google-signin`으로 ID Token을 받아 Supabase `signInWithIdToken`에 넘기고, iOS에서는 외부 보안 브라우저 OAuth를 사용한다. Apple은 iOS에서 native `expo-apple-authentication`으로 identity token을 받아 `signInWithIdToken`에 넘기고, Android에서는 브라우저 OAuth로 간다. `Platform.OS` 분기로 갈라지지만 모두 Supabase 세션이라는 같은 지점으로 수렴한다. 브라우저 OAuth의 딥링크 스킴은 `yougabell://auth/callback`이고, 이건 Supabase redirect allow-list에 등록돼 있어야 한다.

## 세션을 SecureStore에 쪼개 담기

`expo-secure-store`에는 플랫폼별 항목 크기 제한이 있다. 그런데 Supabase JWT 세션은 종종 그 한도를 넘는다. 그래서 `auth/supabase-client.ts`의 커스텀 어댑터가 세션을 1800자 청크로 잘라 여러 키에 나눠 저장하고, 읽을 때 다시 합친다. Supabase SDK 입장에서는 평범한 스토리지처럼 보이지만, 실제로는 크기 제한 때문에 인증이 날아가는 사고를 막고 있다.

설정 누락도 부드럽게 처리한다. `EXPO_PUBLIC_SUPABASE_*`가 비어 있으면 그냥 던져서 SIGABRT로 죽는 대신, `getMobileSupabaseConfigError()`가 사용자에게 보여줄 문구를 돌려줘서 폴백 화면에 띄운다.

## Supabase 패치 한 장

`patches/`에 `@supabase/supabase-js` 패치가 하나 있다. Supabase SDK가 OpenTelemetry를 동적 import하려 드는데, React Native 번들 환경에서는 이게 트리셰이킹을 깨고 번들을 부풀린다. 그래서 `loadOtel()`이 그냥 `null`을 돌려주도록 막아뒀다. `pnpm`의 patch 기능으로 install 후 자동 적용된다.

## 라이브러리 메모

- **`react-native-webview`** — 이 앱의 본체. web을 띄우고 `postMessage`로 양방향 통신한다.
- **`expo-router`** — 파일 기반 라우팅. 셸은 화면이 몇 개 안 되지만(WebView 진입, OAuth 콜백) 딥링크 처리에 편하다.
- **`expo-notifications`** — 푸시. Android 13+는 `POST_NOTIFICATIONS` 런타임 권한, 그 이하와 iOS는 Notifications API로 처리하고, 권한 상태를 web에 다시 알려준다.
- **`expo-secure-store`** — 토큰 보관. AsyncStorage는 시크릿 저장에 안 쓴다.
- **`@react-native-google-signin/google-signin`** — Android 네이티브 Google 로그인과 ID Token 발급.
- **`expo-apple-authentication` / `expo-auth-session` / `expo-web-browser`** — iOS Google 및 플랫폼별 Apple OAuth 흐름.
- **`expo-splash-screen`** — 네이티브 스플래시는 보라 배경에 투명 이미지(`splash-blank.png`)만 띄우고, 곧바로 `webview/animated-splash.tsx`가 같은 배경 위에서 워드마크(`splash-icon.png`를 조각내 사용)를 디졸브로 보여준다. 2초가 지나고 첫 WebView 로드가 끝나면 사라진다(최대 8초). 기기의 "동작 줄이기"가 켜져 있으면 애니메이션 없이 바로 보여준다.

## 시작하기

```bash
cp .env.example .env
pnpm install
pnpm start          # Metro
```

로컬 web에 붙여 개발하려면 `webview/dev-web-config.ts`의 오버라이드 토글을 켜고 URL을 바꾼다. 대표 주소는 iOS 시뮬레이터 `http://localhost:3000`, Android 에뮬레이터 `http://10.0.2.2:3000`, 실기기는 개발 PC의 로컬 IP를 직접 지정.

### EAS 빌드

```bash
pnpm exec eas login
pnpm eas:build:android:dev    # 또는 :preview / :prod, ios도 동일
```

`eas.json`에 development(내부 APK + dev client), preview(내부 APK), simulator(iOS), production(TestFlight/Play) 프로파일이 있다. production은 버전 코드를 자동 증가시킨다.

Google Play 제출은 같은 production AAB를 제출 프로파일에 따라 다른 트랙으로 보낸다.

```bash
# 1. 스토어용 AAB 빌드
pnpm exec eas build --platform android --profile production --non-interactive

# 2. 위 빌드 ID를 내부 테스트 트랙에 제출
pnpm exec eas submit --platform android --profile internal --id <BUILD_ID> --non-interactive

# 3. 검증 후 같은 빌드 ID를 프로덕션 트랙에 제출
pnpm exec eas submit --platform android --profile production --id <BUILD_ID> --non-interactive
```

iOS는 production IPA를 App Store Connect에 업로드한 뒤 TestFlight에서 검증하고, App Store Connect에서 심사 제출·출시한다.

```bash
# 1. production IPA 빌드
pnpm exec eas build --platform ios --profile production --non-interactive

# 2. App Store Connect/TestFlight에 업로드
pnpm exec eas submit --platform ios --profile production --id <BUILD_ID> --non-interactive
```

### Production OTA 업데이트

네이티브 변경이 없는 JS/TS 수정은 다음 스크립트로 배포한다.

```bash
pnpm eas:update:prod --message "<배포 요약>"
```

이 스크립트에는 `--branch production --environment production --non-interactive`가 고정되어 있다. `--environment production`을 생략하면 Expo SDK 54에서는 실행한 로컬/worktree의 `.env`로 폴백한다. `.env`가 없는 환경에서 실행하면 Supabase와 Web URL 같은 `EXPO_PUBLIC_*` 값이 OTA 번들에서 누락될 수 있으므로 production 업데이트에 원시 `eas update` 명령을 사용하지 않는다.

### Android 네이티브 Google 로그인 설정

`EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`는 현재 Supabase Google Provider가 사용하는 Web application OAuth Client ID다. 같은 Google Cloud 프로젝트에 패키지명 `com.sayojeong.yougabell`과 서명 인증서 SHA-1을 묶은 Android OAuth Client를 만들어야 한다.

- Play Store 설치본: Play Console → 앱 무결성 → 앱 서명 키 인증서의 SHA-1 등록
- EAS development/preview 직접 설치본: EAS Android keystore의 SHA-1 등록
- 로컬 `expo run:android`: 로컬 debug keystore의 SHA-1 등록

서명 키마다 Android OAuth Client를 따로 만들 수 있다. Web Client ID는 공개 식별자라 `eas.json` 빌드 환경에도 포함돼 있다. 이 모듈은 Expo Go에서 실행되지 않으므로 development build나 EAS APK에서 테스트한다.

### 푸시 알림 설정

푸시는 Expo Push Service를 쓴다. 앱은 OS 권한이 승인되면
`Notifications.getExpoPushTokenAsync({ projectId })`로 Expo push token을 받고,
현재 Supabase access token으로 API의 `/notifications/push-tokens`에 등록한다.

외부 콘솔 설정은 별도로 필요하다.

- EAS 프로젝트 `c5d603a9-fe30-416c-8eb9-f3358e512525`(`@yougabells-team/yougabell-mobile`)에 Android FCM v1
  credential을 연결한다.
- iOS는 Apple Developer에서 Push Notifications capability와 APNs key를 준비하고
  EAS credentials에 연결한다.
- Expo push security를 켠 경우 API 운영 환경에 `EXPO_PUSH_ACCESS_TOKEN`을 설정한다.
- Expo Go의 Android 원격 푸시는 SDK 53부터 지원되지 않으므로 development build나
  store build에서 테스트한다.

## 스택

Expo SDK 54 · React Native 0.81 · expo-router 6 · react-native-webview · Supabase Auth · TypeScript(strict) · pnpm · Node 24 LTS. EAS Build → TestFlight / Google Play Internal → 스토어.

## 관련 문서

- 네이티브 디자인 보강: [`DESIGN.md`](./DESIGN.md)
- 레포 전략 / 스키마 / 기능 기획: umbrella 레포 `yougabell`
  - [`yougabell/docs/design/00-repo-strategy.md`](https://github.com/four-lovely-fairies/yougabell/blob/main/docs/design/00-repo-strategy.md)
  - [`yougabell/docs/schema/`](https://github.com/four-lovely-fairies/yougabell/tree/main/docs/schema)
  - [`yougabell/docs/features/`](https://github.com/four-lovely-fairies/yougabell/tree/main/docs/features)

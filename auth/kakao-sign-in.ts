import { makeRedirectUri } from "expo-auth-session";
import * as WebBrowser from "expo-web-browser";

import { openOAuthSession } from "./open-oauth-session";
import { parseOAuthCallback } from "./oauth-callback";
import { getMobileSupabaseClient } from "./supabase-client";

WebBrowser.maybeCompleteAuthSession();

const KAKAO_SIGN_IN_ERROR_MESSAGE =
  "카카오 로그인에 실패했습니다. 다시 시도해 주세요.";

// 이메일(account_email)은 요청하지 않는다. 카카오 앱에 이메일 동의항목이 선택 동의로만
// 열려 있어, 웹(app/onboarding/intro)과 같은 범위로 맞춘다.
const KAKAO_SCOPES = "profile_nickname profile_image";

export class NativeKakaoSignInError extends Error {
  constructor(message = KAKAO_SIGN_IN_ERROR_MESSAGE) {
    super(message);
    this.name = "NativeKakaoSignInError";
  }
}

export class NativeKakaoSignInCancelledError extends Error {
  constructor() {
    super("사용자가 카카오 로그인을 취소했습니다.");
    this.name = "NativeKakaoSignInCancelledError";
  }
}

// parseOAuthCallback은 error_description을 우선 돌려주므로 error 코드는 URL에서 직접 읽는다.
function readCallbackErrorCode(callbackUrl: string) {
  const url = new URL(callbackUrl);
  const hash = url.hash.startsWith("#") ? url.hash.slice(1) : url.hash;

  return (
    url.searchParams.get("error") ?? new URLSearchParams(hash).get("error")
  );
}

function buildKakaoRedirectUri() {
  return makeRedirectUri({
    scheme: "yougabell",
    path: "auth/callback",
  });
}

/**
 * 외부 보안 브라우저 OAuth로 카카오 로그인을 수행하고 모바일 Supabase 세션을 만든다.
 * iOS·Android 모두 같은 경로를 쓴다. WebView 안에서 직접 OAuth를 시작하지 않는다.
 */
export async function signInWithKakao() {
  const mobileSupabase = getMobileSupabaseClient();
  const redirectTo = buildKakaoRedirectUri();
  const { data, error } = await mobileSupabase.auth.signInWithOAuth({
    provider: "kakao",
    options: {
      redirectTo,
      scopes: KAKAO_SCOPES,
      skipBrowserRedirect: true,
    },
  });

  if (error || !data?.url) {
    throw new NativeKakaoSignInError();
  }

  const callbackUrl = await openOAuthSession(data.url, redirectTo);

  if (!callbackUrl) {
    throw new NativeKakaoSignInCancelledError();
  }

  const callback = parseOAuthCallback(callbackUrl);

  if (callback.kind === "session") {
    const { data: sessionData, error: setSessionError } =
      await mobileSupabase.auth.setSession({
        access_token: callback.accessToken,
        refresh_token: callback.refreshToken,
      });

    if (setSessionError || !sessionData.session) {
      throw new NativeKakaoSignInError(
        setSessionError?.message ?? "Supabase 세션 저장에 실패했습니다.",
      );
    }

    return sessionData.session;
  }

  if (callback.kind === "error") {
    // 사용자가 카카오 동의 화면에서 취소하면 access_denied가 돌아온다.
    if (readCallbackErrorCode(callbackUrl) === "access_denied") {
      throw new NativeKakaoSignInCancelledError();
    }

    throw new NativeKakaoSignInError(
      `콜백에 code가 없습니다. params=${callback.paramKeys} error=${callback.error}`,
    );
  }

  const { data: sessionData, error: exchangeError } =
    await mobileSupabase.auth.exchangeCodeForSession(callback.code);

  if (exchangeError || !sessionData.session) {
    throw new NativeKakaoSignInError();
  }

  return sessionData.session;
}

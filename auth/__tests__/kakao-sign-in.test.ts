import {
  NativeKakaoSignInCancelledError,
  NativeKakaoSignInError,
  signInWithKakao,
} from "../kakao-sign-in";

const mockSignInWithOAuth = jest.fn();
const mockExchangeCodeForSession = jest.fn();
const mockSetSession = jest.fn();
const mockOpenOAuthSession = jest.fn();

jest.mock("expo-web-browser", () => ({
  maybeCompleteAuthSession: jest.fn(),
}));

jest.mock("expo-auth-session", () => ({
  makeRedirectUri: () => "yougabell://auth/callback",
}));

jest.mock("../open-oauth-session", () => ({
  openOAuthSession: (...args: unknown[]) => mockOpenOAuthSession(...args),
}));

jest.mock("../supabase-client", () => ({
  getMobileSupabaseClient: () => ({
    auth: {
      signInWithOAuth: (...args: unknown[]) => mockSignInWithOAuth(...args),
      exchangeCodeForSession: (...args: unknown[]) =>
        mockExchangeCodeForSession(...args),
      setSession: (...args: unknown[]) => mockSetSession(...args),
    },
  }),
}));

const REDIRECT_TO = "yougabell://auth/callback";
const AUTH_URL = "https://project.supabase.co/auth/v1/authorize?provider=kakao";
const SESSION = { access_token: "access", refresh_token: "refresh" };

describe("signInWithKakao", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    mockSignInWithOAuth.mockResolvedValue({
      data: { url: AUTH_URL },
      error: null,
    });
  });

  it("이메일 없이 닉네임·프로필 사진만 요청해 브라우저 OAuth를 연다", async () => {
    mockOpenOAuthSession.mockResolvedValue(`${REDIRECT_TO}?code=kakao-code`);
    mockExchangeCodeForSession.mockResolvedValue({
      data: { session: SESSION },
      error: null,
    });

    await expect(signInWithKakao()).resolves.toEqual(SESSION);

    expect(mockSignInWithOAuth).toHaveBeenCalledWith({
      provider: "kakao",
      options: {
        redirectTo: REDIRECT_TO,
        scopes: "profile_nickname profile_image",
        skipBrowserRedirect: true,
      },
    });
    expect(mockOpenOAuthSession).toHaveBeenCalledWith(AUTH_URL, REDIRECT_TO);
    expect(mockExchangeCodeForSession).toHaveBeenCalledWith("kakao-code");
  });

  it("콜백에 토큰이 바로 오면 세션으로 저장한다", async () => {
    mockOpenOAuthSession.mockResolvedValue(
      `${REDIRECT_TO}#access_token=access&refresh_token=refresh`,
    );
    mockSetSession.mockResolvedValue({
      data: { session: SESSION },
      error: null,
    });

    await expect(signInWithKakao()).resolves.toEqual(SESSION);
    expect(mockSetSession).toHaveBeenCalledWith(SESSION);
  });

  it("브라우저를 닫으면 취소로 처리한다", async () => {
    mockOpenOAuthSession.mockResolvedValue(null);

    await expect(signInWithKakao()).rejects.toBeInstanceOf(
      NativeKakaoSignInCancelledError,
    );
  });

  it("카카오 동의 화면에서 취소(access_denied)하면 취소로 처리한다", async () => {
    mockOpenOAuthSession.mockResolvedValue(
      `${REDIRECT_TO}?error=access_denied&error_description=User+denied`,
    );

    await expect(signInWithKakao()).rejects.toBeInstanceOf(
      NativeKakaoSignInCancelledError,
    );
  });

  it("그 밖의 콜백 오류는 로그인 실패로 처리한다", async () => {
    mockOpenOAuthSession.mockResolvedValue(
      `${REDIRECT_TO}?error=server_error&error_description=boom`,
    );

    await expect(signInWithKakao()).rejects.toBeInstanceOf(
      NativeKakaoSignInError,
    );
  });

  it("OAuth URL을 만들지 못하면 로그인 실패로 처리한다", async () => {
    mockSignInWithOAuth.mockResolvedValue({
      data: { url: null },
      error: new Error("fail"),
    });

    await expect(signInWithKakao()).rejects.toBeInstanceOf(
      NativeKakaoSignInError,
    );
    expect(mockOpenOAuthSession).not.toHaveBeenCalled();
  });

  it("code 교환에 실패하면 로그인 실패로 처리한다", async () => {
    mockOpenOAuthSession.mockResolvedValue(`${REDIRECT_TO}?code=bad`);
    mockExchangeCodeForSession.mockResolvedValue({
      data: { session: null },
      error: new Error("exchange failed"),
    });

    await expect(signInWithKakao()).rejects.toBeInstanceOf(
      NativeKakaoSignInError,
    );
  });
});

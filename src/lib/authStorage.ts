import { LOGIN_REDIRECT_SESSION_KEY } from "./loginRedirect";
import { LOGIN_SUCCESS_TOAST_KEY } from "./loginSuccessToast";

const AUTH_COOKIE_NAME = "mcp_web_token";
const AUTH_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

function isMindCurePathHost(hostname: string): boolean {
  return (
    hostname === "mindcurepath.com" || hostname === "www.mindcurepath.com"
  );
}

function readAuthTokenCookie(): string | null {
  if (typeof document === "undefined") return null;
  try {
    const prefix = `${AUTH_COOKIE_NAME}=`;
    const cookies = document.cookie ? document.cookie.split("; ") : [];
    for (const part of cookies) {
      if (part.startsWith(prefix)) {
        const val = decodeURIComponent(part.slice(prefix.length)).trim();
        return val || null;
      }
    }
  } catch {
    /* ignore */
  }
  return null;
}

function writeAuthTokenCookie(token: string): void {
  if (typeof document === "undefined" || typeof window === "undefined") return;
  try {
    const { hostname, protocol } = window.location;
    const secure = protocol === "https:" ? "; Secure" : "";
    const domain = isMindCurePathHost(hostname)
      ? "; domain=.mindcurepath.com"
      : "";
    document.cookie = `${AUTH_COOKIE_NAME}=${encodeURIComponent(token)}${domain}; path=/; max-age=${AUTH_COOKIE_MAX_AGE_SECONDS}; SameSite=Lax${secure}`;
  } catch {
    /* ignore */
  }
}

function clearAuthTokenCookie(): void {
  if (typeof document === "undefined" || typeof window === "undefined") return;
  try {
    const { hostname, protocol } = window.location;
    const secure = protocol === "https:" ? "; Secure" : "";
    document.cookie = `${AUTH_COOKIE_NAME}=; path=/; max-age=0; SameSite=Lax${secure}`;
    if (isMindCurePathHost(hostname)) {
      document.cookie = `${AUTH_COOKIE_NAME}=; domain=.mindcurepath.com; path=/; max-age=0; SameSite=Lax${secure}`;
    }
  } catch {
    /* ignore */
  }
}

export function getStoredAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const localToken =
      window.localStorage.getItem("auth:token") ||
      window.localStorage.getItem("token");
    if (localToken && localToken.trim()) {
      return localToken.trim();
    }
    const cookieToken = readAuthTokenCookie();
    if (cookieToken) {
      window.localStorage.setItem("auth:token", cookieToken);
      return cookieToken;
    }
  } catch {
    /* ignore */
  }
  return null;
}

export function setStoredAuthToken(token: string): void {
  if (typeof window === "undefined") return;
  const trimmed = token.trim();
  if (!trimmed) return;
  try {
    window.localStorage.setItem("auth:token", trimmed);
  } catch {
    /* ignore */
  }
  writeAuthTokenCookie(trimmed);
}

/** Token + cached user only (expired JWT, failed /me, etc.). */
export function clearAuthTokensAndUserCache(): void {
  try {
    window.localStorage.removeItem("auth:token");
    window.localStorage.removeItem("auth:user");
    window.localStorage.removeItem("token");
  } catch {
    /* ignore */
  }
  clearAuthTokenCookie();
}

/** Full client auth wipe — use when the user explicitly logs out. */
export function clearAllAuthPersistence(): void {
  clearAuthTokensAndUserCache();
  try {
    window.sessionStorage.removeItem(LOGIN_REDIRECT_SESSION_KEY);
    window.sessionStorage.removeItem(LOGIN_SUCCESS_TOAST_KEY);
  } catch {
    /* ignore */
  }
}

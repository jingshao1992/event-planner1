export { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";

// Generate login URL at runtime so redirect URI reflects the current origin.
// In local development, env vars might be missing; fall back to a safe URL
// instead of throwing "TypeError: Invalid URL".
export const getLoginUrl = () => {
  const oauthPortalUrl = import.meta.env.VITE_OAUTH_URL;
  const appId = import.meta.env.VITE_APP_ID;
  const redirectUri = `${window.location.origin}/api/oauth/callback`;
  const state = btoa(redirectUri);

  // If required envs are not set (common in local preview), just stay on
  // the current origin so the app can render without crashing.
  if (!oauthPortalUrl || !appId) {
    if (typeof window !== "undefined") {
      console.warn(
        "[getLoginUrl] Missing VITE_OAUTH_URL or VITE_APP_ID, using fallback URL"
      );
      return window.location.origin;
    }
    return "/";
  }

  const url = new URL(`${oauthPortalUrl}/app-auth`);
  url.searchParams.set("appId", appId);
  url.searchParams.set("redirectUri", redirectUri);
  url.searchParams.set("state", state);
  url.searchParams.set("type", "signIn");

  return url.toString();
};

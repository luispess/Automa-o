export interface OAuthProfileLike {
  email?: string | null;
  emailVerified?: boolean | null;
}

export interface SessionCookieSecurityOptions {
  httpOnly: true;
  secure: boolean;
  sameSite: "lax";
  path: string;
}

export function isAllowedOperatorEmail(
  profile: OAuthProfileLike,
  allowedEmailRaw: string | undefined
): boolean {
  const allowed = (allowedEmailRaw ?? "").trim().toLowerCase();
  const candidate = (profile.email ?? "").trim().toLowerCase();
  if (!allowed || !candidate) return false;
  if (profile.emailVerified === false) return false;
  return candidate === allowed;
}

export function getSessionCookieOptions(isProduction = true): SessionCookieSecurityOptions {
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: "lax",
    path: "/",
  };
}

export interface OAuthProfileLike {
  email?: string | null;
  emailVerified?: boolean | null;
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

import { createHash, randomBytes } from 'node:crypto';

export const SESSION_LIFETIME_SECONDS = 7 * 24 * 60 * 60;
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;

export function issueSessionToken() {
  const token = randomBytes(32).toString('base64url');
  return { token, tokenHash: hashSessionToken(token) };
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function cookieName(secure: boolean): string {
  return secure ? '__Host-relavix_session' : 'relavix_session';
}

export function readSessionToken(
  cookieHeader: string | undefined,
  secure: boolean,
): string | undefined {
  const prefix = `${cookieName(secure)}=`;
  let token: string | undefined;

  for (const rawCookie of cookieHeader?.split(';') ?? []) {
    const cookie = rawCookie.trim();
    if (!cookie.startsWith(prefix)) continue;
    if (token !== undefined) return undefined;
    token = cookie.slice(prefix.length);
  }

  if (
    token &&
    tokenPattern.test(token) &&
    Buffer.from(token, 'base64url').toString('base64url') === token
  ) {
    return token;
  }
  return undefined;
}

export function sessionCookie(
  token: string | undefined,
  secure: boolean,
): string {
  const maxAge = token ? SESSION_LIFETIME_SECONDS : 0;
  const attributes = `Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
  return `${cookieName(secure)}=${token ?? ''}; ${attributes}${secure ? '; Secure' : ''}`;
}

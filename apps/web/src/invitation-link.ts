const tokenPattern = /^[A-Za-z0-9_-]{43}$/u;

export function invitationLink(origin: string, token: string) {
  const url = new URL('/invite', origin);
  url.hash = new URLSearchParams({ token }).toString();
  return url.href;
}

export function invitationToken(fragment: string) {
  const tokens = new URLSearchParams(fragment.slice(1)).getAll('token');
  const token = tokens[0];
  return fragment.startsWith('#') &&
    tokens.length === 1 &&
    token &&
    tokenPattern.test(token)
    ? token
    : null;
}

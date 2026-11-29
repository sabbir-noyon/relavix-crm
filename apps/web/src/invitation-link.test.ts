import { expect, test } from 'vitest';
import { invitationLink, invitationToken } from './invitation-link';

const syntheticToken = 'a'.repeat(43);

test('generates links with the token only in the URL fragment', () => {
  const url = new URL(invitationLink('http://127.0.0.1:43100', syntheticToken));
  expect(url.origin).toBe('http://127.0.0.1:43100');
  expect(url.pathname).toBe('/invite');
  expect(url.search).toBe('');
  expect(invitationToken(url.hash)).toBe(syntheticToken);
});

test('rejects query parameters, duplicate tokens and malformed fragments', () => {
  expect(invitationToken(`?token=${syntheticToken}`)).toBeNull();
  expect(
    invitationToken(`#token=${syntheticToken}&token=${syntheticToken}`),
  ).toBeNull();
  expect(invitationToken('#token=missing-value')).toBeNull();
  expect(invitationToken('#main-content')).toBeNull();
});

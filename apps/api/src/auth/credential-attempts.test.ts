import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HttpException } from '@nestjs/common';
import { CredentialAttemptsService } from './credential-attempts.service.js';

function rateLimited(error: unknown): boolean {
  return error instanceof HttpException && error.getStatus() === 429;
}

test('limits an address and email pair until its window expires', () => {
  const attempts = new CredentialAttemptsService();
  const email = 'operator@example.test';
  const address = '192.0.2.1';
  for (let i = 0; i < 8; i += 1) attempts.consume(address, email, 0);
  assert.throws(() => attempts.consume(address, email, 59_999), rateLimited);
  attempts.consume('192.0.2.2', email, 59_999);
  attempts.consume(address, 'other@example.test', 59_999);
  assert.doesNotThrow(() => attempts.consume(address, email, 60_000));
});

test('limits address attempts across different email addresses', () => {
  const attempts = new CredentialAttemptsService();
  for (let i = 0; i < 60; i += 1)
    attempts.consume('192.0.2.1', `person${i}@example.test`, 10);
  assert.throws(
    () => attempts.consume('192.0.2.1', 'other@example.test', 60_009),
    rateLimited,
  );
  assert.doesNotThrow(() =>
    attempts.consume('192.0.2.1', 'other@example.test', 60_010),
  );
});

test('bounds retained buckets and recovers capacity after expiration', () => {
  const attempts = new CredentialAttemptsService();
  for (let i = 0; i < 2048; i += 1)
    attempts.consume(`2001:db8::${i.toString(16)}`, 'operator@example.test', 0);
  assert.throws(
    () => attempts.consume('192.0.2.1', 'operator@example.test', 1),
    rateLimited,
  );
  assert.doesNotThrow(() =>
    attempts.consume('2001:db8::1', 'operator@example.test', 1),
  );
  assert.doesNotThrow(() =>
    attempts.consume('192.0.2.1', 'operator@example.test', 60_000),
  );
});

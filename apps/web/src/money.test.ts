import { expect, test } from 'vitest';
import { formatMoneyAmount } from './money';

test('groups integer digits without converting exact decimal or whole-yen values', () => {
  expect(formatMoneyAmount('1000000000000.01')).toBe('1,000,000,000,000.01');
  expect(formatMoneyAmount('120000')).toBe('120,000');
  expect(formatMoneyAmount('0.00')).toBe('0.00');
});

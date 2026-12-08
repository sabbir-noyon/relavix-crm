import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readCopilotConfiguration } from './copilot-config.js';
import {
  CopilotProviderError,
  disabledProvider,
  mockProvider,
  readProviderOutput,
} from './copilot-provider.js';

test('uses local rules by default and keeps external access separately gated', () => {
  assert.deepEqual(readCopilotConfiguration({}), { kind: 'rules' });
  assert.deepEqual(
    readCopilotConfiguration({
      AI_PROVIDER: 'openai',
      OPENAI_API_KEY: 'synthetic-config-value',
      OPENAI_MODEL: 'sample-model',
      OPENAI_DAILY_REQUEST_LIMIT: '3',
    }),
    { kind: 'openai' },
  );
  assert.deepEqual(
    readCopilotConfiguration({
      AI_PROVIDER: 'openai',
      OPENAI_EXTERNAL_ENABLED: 'true',
    }),
    { kind: 'openai' },
  );
  assert.throws(() => readCopilotConfiguration({ AI_PROVIDER: 'other' }));
});

test('disabled mode fails explicitly and the mock produces a validated synthetic result', async () => {
  await assert.rejects(disabledProvider.process('Synthetic note'), {
    code: 'disabled',
  });
  const result = await mockProvider.process('Synthetic note');
  assert.equal(readProviderOutput(result.output, '', 'mock').tasks.length, 1);
});

test('rejects malformed, unauthorized and unsupported provider output fields', () => {
  const source = 'Send the revised quote by 2027-01-15.';
  const task = {
    title: 'Send revised quote',
    description: '',
    dueDate: '2027-01-15',
    datePhrase: null,
    priority: 'NORMAL',
    source,
  };
  const result = (value: unknown) => ({
    summary: source,
    tasks: [value],
    warnings: [],
  });
  assert.equal(
    readProviderOutput(result(task), source, 'openai').tasks[0]?.dueDate,
    '2027-01-15',
  );
  for (const value of [
    { ...task, assigneeId: 'unsanctioned-field' },
    { ...task, source: 'Unsupported source' },
    { ...task, dueDate: '2027-02-29' },
    { ...task, dueDate: '2027-01-16' },
    { ...task, title: 'x'.repeat(121) },
  ]) {
    assert.throws(
      () => readProviderOutput(result(value), source, 'openai'),
      CopilotProviderError,
    );
  }
});

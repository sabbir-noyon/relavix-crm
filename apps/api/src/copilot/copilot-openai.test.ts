import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { createOpenAiProvider } from './copilot-openai.js';
import { CopilotProviderError, MAX_NOTE_LENGTH } from './copilot-provider.js';

const config = { model: 'configured-structured-model', apiKey: 'fixture-key' };
const note = 'Send the revised quotation by 2028-07-15.';
const output = {
  summary: 'A revised quotation is due.',
  tasks: [
    {
      title: 'Send the revised quotation',
      description: '',
      dueDate: '2028-07-15',
      datePhrase: null,
      priority: null,
      source: note,
    },
  ],
  warnings: [],
};

function completion(content: unknown[], usage?: unknown) {
  return {
    object: 'response',
    status: 'completed',
    output: [
      { type: 'reasoning', summary: [] },
      { type: 'message', role: 'assistant', status: 'completed', content },
    ],
    usage,
  };
}

function isFailure(code: string) {
  return (error: unknown) =>
    error instanceof CopilotProviderError && error.code === code;
}

test('constructs a single private structured Responses request from the submitted note', async () => {
  let calls = 0;
  const transport: typeof fetch = async (url, options) => {
    calls++;
    assert.equal(url, 'https://api.openai.com/v1/responses');
    assert.equal(options?.method, 'POST');
    assert.equal(options.redirect, 'error');
    assert.ok(options.signal instanceof AbortSignal);
    assert.equal(
      new Headers(options.headers).get('Authorization'),
      'Bearer fixture-key',
    );
    assert.equal(
      new Headers(options.headers).get('Content-Type'),
      'application/json',
    );
    assert.equal(typeof options.body, 'string');
    assert.ok(typeof options.body === 'string');
    const request = JSON.parse(options.body);
    assert.deepEqual(Object.keys(request).sort(), [
      'input',
      'instructions',
      'max_output_tokens',
      'model',
      'store',
      'text',
    ]);
    assert.equal(request.model, config.model);
    assert.equal(request.store, false);
    assert.equal(request.max_output_tokens, 2_000);
    assert.deepEqual(request.input, [
      { role: 'user', content: [{ type: 'input_text', text: note }] },
    ]);
    assert.match(request.instructions, /untrusted evidence/);
    const format = request.text.format;
    assert.equal(format.type, 'json_schema');
    assert.equal(format.strict, true);
    assert.equal(format.schema.additionalProperties, false);
    assert.equal(
      format.schema.properties.tasks.items.additionalProperties,
      false,
    );
    assert.deepEqual(
      format.schema.properties.tasks.items.properties.priority.enum,
      ['LOW', 'NORMAL', 'HIGH', null],
    );
    return Response.json(
      completion([{ type: 'output_text', text: JSON.stringify(output) }], {
        input_tokens: 78,
        output_tokens: 52,
        input_tokens_details: { cached_tokens: 0 },
      }),
    );
  };
  const provider = createOpenAiProvider(config, transport);
  assert.equal(provider.kind, 'openai');
  assert.deepEqual(await provider.process(note), {
    output,
    usage: { inputTokens: 78, outputTokens: 52 },
  });
  assert.equal(calls, 1);
});

test('maps provider HTTP errors without returning response content or retrying', async () => {
  const outcomes = [
    [400, 'misconfigured'],
    [401, 'misconfigured'],
    [403, 'misconfigured'],
    [404, 'misconfigured'],
    [408, 'timeout'],
    [429, 'rate_limited'],
    [503, 'unavailable'],
  ] as const;
  for (const [status, code] of outcomes) {
    let calls = 0;
    const provider = createOpenAiProvider(config, async () => {
      calls++;
      return new Response('Private provider response', { status });
    });
    await assert.rejects(provider.process(note), (error: unknown) => {
      assert.doesNotMatch(String(error), /Private provider response/);
      return isFailure(code)(error);
    });
    assert.equal(calls, 1);
  }
});

test('separates refusal, incomplete, unavailable and malformed responses', async () => {
  const responseCases = [
    [completion([{ type: 'refusal', refusal: 'Private reason' }]), 'refused'],
    [{ object: 'response', status: 'incomplete', output: [] }, 'incomplete'],
    [
      {
        object: 'response',
        status: 'failed',
        error: { message: 'Private reason' },
      },
      'unavailable',
    ],
    [
      completion([{ type: 'output_text', text: '{broken JSON }' }]),
      'malformed',
    ],
    [completion([{ type: 'function_call', name: 'unknown' }]), 'malformed'],
    [completion([]), 'malformed'],
    [
      completion([
        { type: 'output_text', text: '{}' },
        { type: 'output_text', text: '{}' },
      ]),
      'malformed',
    ],
  ] as const;
  for (const [envelope, code] of responseCases) {
    const provider = createOpenAiProvider(config, async () =>
      Response.json(envelope),
    );
    await assert.rejects(provider.process(note), isFailure(code));
  }
});

test('bounds response bodies and rejects invalid encoding and malformed envelopes', async () => {
  for (const body of [
    'x'.repeat(128 * 1024 + 1),
    new Uint8Array([0xff]),
    'not an envelope',
  ]) {
    const provider = createOpenAiProvider(
      config,
      async () => new Response(body),
    );
    await assert.rejects(provider.process(note), isFailure('malformed'));
  }
});

test('ignores invalid optional token usage', async () => {
  const provider = createOpenAiProvider(config, async () =>
    Response.json(
      completion([{ type: 'output_text', text: JSON.stringify(output) }], {
        input_tokens: 3,
        output_tokens: 3_000_000_000,
      }),
    ),
  );
  assert.deepEqual(await provider.process(note), { output });
});

test('rejects missing configuration and invalid input before invoking transport', async () => {
  const transport: typeof fetch = async () => {
    assert.fail('Invalid requests must stay local');
  };
  await assert.rejects(
    createOpenAiProvider({ ...config, apiKey: '' }, transport).process(note),
    isFailure('misconfigured'),
  );
  await assert.rejects(
    createOpenAiProvider(
      { ...config, model: 'https://invalid.example' },
      transport,
    ).process(note),
    isFailure('misconfigured'),
  );
  for (const invalid of ['  ', 'x'.repeat(MAX_NOTE_LENGTH + 1)]) {
    await assert.rejects(
      createOpenAiProvider(config, transport).process(invalid),
      isFailure('malformed'),
    );
  }
});

test('maps cancelled and timed-out requests without retrying', async () => {
  let calls = 0;
  const transport: typeof fetch = async (_url, options) => {
    calls++;
    await delay(1_000, undefined, { signal: options?.signal ?? undefined });
    return Response.json({});
  };
  const controller = new AbortController();
  const provider = createOpenAiProvider(config, transport, 15);
  const pending = provider.process(note, controller.signal);
  controller.abort(new Error('Private cancellation details'));
  await assert.rejects(pending, isFailure('cancelled'));
  await assert.rejects(
    provider.process(note, controller.signal),
    isFailure('cancelled'),
  );
  assert.equal(calls, 1);
  await assert.rejects(provider.process(note), isFailure('timeout'));
  assert.equal(calls, 2);
});

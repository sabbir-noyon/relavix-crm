import { afterEach, expect, test, vi } from 'vitest';
import { connectSessionPeers } from './session-peer';

afterEach(() => vi.unstubAllGlobals());

test('a peer receives only a session change signal', async () => {
  const sender = connectSessionPeers(vi.fn());
  const recheck = vi.fn();
  const receiver = connectSessionPeers(recheck);
  try {
    expect(sender).toBeDefined();
    expect(receiver).toBeDefined();
    sender?.notify();
    await vi.waitFor(() => expect(recheck).toHaveBeenCalledExactlyOnceWith());
  } finally {
    sender?.close();
    receiver?.close();
  }
});

test('session changes still work locally without a browser channel', () => {
  vi.stubGlobal('BroadcastChannel', undefined);
  expect(connectSessionPeers(vi.fn())).toBeUndefined();
});

const channelName = 'relavix-session';
const changed = 'session-changed';

/** A peer asks for revalidation, while the session itself stays server-owned. */
export function connectSessionPeers(onChange: () => void) {
  if (typeof BroadcastChannel !== 'function') return;
  let channel: BroadcastChannel;
  try {
    channel = new BroadcastChannel(channelName);
  } catch {
    return;
  }

  channel.onmessage = ({ data }) => {
    if (data === changed) onChange();
  };
  return {
    notify: () => channel.postMessage(changed),
    close: () => channel.close(),
  };
}

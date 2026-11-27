type Readiness =
  | { status: 'ok'; database: 'up' }
  | { status: 'unavailable'; database: 'down' };

export async function getReadiness(signal: AbortSignal): Promise<Readiness> {
  const response = await fetch('/api/ready', {
    signal,
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  });

  if (response.status !== 200 && response.status !== 503) {
    throw new Error('Could not check the API.');
  }

  const body: unknown = await response.json();

  if (
    typeof body === 'object' &&
    body !== null &&
    'status' in body &&
    'database' in body
  ) {
    if (
      response.status === 200 &&
      body.status === 'ok' &&
      body.database === 'up'
    ) {
      return { status: 'ok', database: 'up' };
    }
    if (
      response.status === 503 &&
      body.status === 'unavailable' &&
      body.database === 'down'
    ) {
      return { status: 'unavailable', database: 'down' };
    }
  }

  throw new Error('Unexpected API readiness response.');
}

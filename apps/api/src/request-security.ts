import type { IncomingMessage, ServerResponse } from 'node:http';

const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);

export function protectBrowserRequests(allowedOrigin: string) {
  return (
    request: IncomingMessage,
    response: ServerResponse,
    next: () => void,
  ) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');

    const safe = safeMethods.has(request.method ?? '');
    const validBrowserRequest =
      request.headers.origin === allowedOrigin &&
      request.headers['x-relavix-request'] === '1';
    if (safe || validBrowserRequest) {
      next();
      return;
    }

    response.statusCode = 403;
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.end(
      JSON.stringify({
        statusCode: 403,
        message: 'Request did not pass browser verification.',
      }),
    );
  };
}

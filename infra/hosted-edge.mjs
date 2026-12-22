import { Buffer } from 'node:buffer';
import { spawn } from 'node:child_process';
import { createHash, timingSafeEqual } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer, request as httpRequest } from 'node:http';
import { extname, join, resolve } from 'node:path';
import process from 'node:process';
import { pipeline } from 'node:stream/promises';
import { setTimeout } from 'node:timers';
import { fileURLToPath, URL } from 'node:url';

const publicHealth = '/api/health';
const contentTypes = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.ico', 'image/x-icon'],
  ['.woff2', 'font/woff2'],
  ['.md', 'text/plain; charset=utf-8'],
]);

const hopHeaders = [
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'proxy-connection',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
];

function filterHeaders(headers, request = false) {
  const connectionTokens = String(headers.connection ?? '')
    .toLowerCase()
    .split(',')
    .map((item) => item.trim());
  const excluded = new Set([...hopHeaders, ...connectionTokens]);
  if (request) {
    excluded.add('authorization');
    excluded.add('forwarded');
  }
  return Object.fromEntries(
    Object.entries(headers).filter(
      ([key]) =>
        !excluded.has(key) && !(request && key.startsWith('x-forwarded-')),
    ),
  );
}

function digest(value) {
  return createHash('sha256').update(value).digest();
}

function targetPath(target = '') {
  const path = target.split('?')[0];
  if (
    !/^\/[\w./-]*$/.test(path) ||
    path.includes('//') ||
    path.split('/').some((part) => part.startsWith('.')) ||
    target.includes('#')
  ) {
    return null;
  }
  return path;
}

function send(response, code, message) {
  response.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' });
  response.end(message);
}

function proxy(request, response, apiPort) {
  const upstream = httpRequest(
    {
      hostname: '127.0.0.1',
      port: apiPort,
      method: request.method,
      path: request.url,
      headers: filterHeaders(request.headers, true),
    },
    (result) => {
      response.writeHead(
        result.statusCode ?? 502,
        filterHeaders(result.headers),
      );
      result.on('error', () => response.destroy());
      result.pipe(response);
    },
  );
  upstream.setTimeout(25_000, () => upstream.destroy());
  upstream.on('error', () => {
    if (!response.headersSent && !response.destroyed) {
      send(response, 503, 'Service unavailable.');
    } else {
      response.destroy();
    }
  });
  request.on('error', () => upstream.destroy());
  response.on('close', () => {
    if (!response.writableFinished) upstream.destroy();
  });
  request.pipe(upstream);
}

async function serveWeb(request, response, webRoot, path) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.setHeader('Allow', 'GET, HEAD');
    send(response, 405, 'Method not allowed.');
    return;
  }
  const relative = path.slice(1);
  const extension = extname(relative);
  const file = join(webRoot, extension ? relative : 'index.html');
  const info = await stat(file).catch((error) => {
    if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
    return null;
  });
  if (!info?.isFile()) {
    send(response, 404, 'Not found.');
    return;
  }
  response.writeHead(200, {
    'Content-Type':
      contentTypes.get(extension || '.html') ?? 'application/octet-stream',
    'Content-Length': info.size,
  });
  if (request.method === 'HEAD') {
    response.end();
    return;
  }
  await pipeline(createReadStream(file), response);
}

export function createHostedEdge({ apiPort, webRoot, username, password }) {
  if (
    typeof username !== 'string' ||
    !/^[!-~]{1,128}$/.test(username) ||
    username.includes(':') ||
    typeof password !== 'string' ||
    !/^[!-~]{16,256}$/.test(password)
  ) {
    throw new Error(
      'Configure a reviewer username and a strong reviewer passphrase.',
    );
  }
  const expected = digest(username + ':' + password);
  return createServer(
    { requestTimeout: 30_000, headersTimeout: 15_000, keepAliveTimeout: 5_000 },
    (request, response) => {
      response.setHeader('Cache-Control', 'no-store');
      response.setHeader('X-Content-Type-Options', 'nosniff');
      response.setHeader('X-Frame-Options', 'DENY');
      response.setHeader('Referrer-Policy', 'no-referrer');

      const path = targetPath(request.url);
      if (!path) {
        send(response, 400, 'Invalid request path.');
        return;
      }
      const method = request.method;
      const isPublicHealth =
        request.url === publicHealth && (method === 'GET' || method === 'HEAD');
      if (
        isPublicHealth &&
        (Number(request.headers['content-length'] ?? 0) !== 0 ||
          request.headers['transfer-encoding'])
      ) {
        send(response, 400, 'The health check does not accept a body.');
        return;
      }
      if (!isPublicHealth) {
        const authorization = request.headers.authorization ?? '';
        const match = /^Basic ([A-Za-z0-9+/]+={0,2})$/i.exec(authorization);
        if (
          !match ||
          match[1].length > 516 ||
          !timingSafeEqual(expected, digest(Buffer.from(match[1], 'base64')))
        ) {
          response.setHeader('WWW-Authenticate', 'Basic realm="Relavix CRM"');
          send(response, 401, 'Reviewer authentication required.');
          return;
        }
      }

      const normalized = path.replace(/\/+$/, '').toLowerCase();
      if (normalized === '/api/auth/signup') {
        send(response, 403, 'Hosted registration is closed.');
        return;
      }
      if (normalized === '/api' || normalized.startsWith('/api/')) {
        proxy(request, response, apiPort);
        return;
      }
      void serveWeb(request, response, webRoot, path).catch(() => {
        if (!response.headersSent && !response.destroyed) {
          send(response, 500, 'Unable to serve page.');
        } else {
          response.destroy();
        }
      });
    },
  );
}

function readPort(name, value) {
  if (
    !/^\d+$/.test(value ?? '') ||
    Number(value) < 1 ||
    Number(value) > 65_535
  ) {
    throw new Error('Set ' + name + ' to a valid port.');
  }
  return Number(value);
}

export function validateNeonRuntimeUrl(value) {
  const url = URL.parse(value ?? '');
  if (
    !url ||
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    url.username !== 'relavix_runtime' ||
    !url.password ||
    !/^ep-[a-z0-9-]+\.[a-z0-9.-]+\.neon\.tech$/.test(url.hostname) ||
    url.hostname.split('.')[0].endsWith('-pooler') ||
    (url.port !== '' && url.port !== '5432') ||
    url.pathname !== '/relavix_crm_hosted' ||
    url.hash ||
    url.searchParams.getAll('sslmode').length !== 1 ||
    url.searchParams.get('sslmode') !== 'verify-full' ||
    url.searchParams.getAll('channel_binding').length > 1 ||
    (url.searchParams.has('channel_binding') &&
      url.searchParams.get('channel_binding') !== 'require') ||
    [...url.searchParams.keys()].some(
      (name) => !['sslmode', 'channel_binding'].includes(name),
    )
  ) {
    throw new Error(
      'Provide a direct certificate-verified Neon connection for the hosted runtime role.',
    );
  }
}

async function start() {
  const { env } = process;
  const host =
    env.HOSTED_BIND_HOST ?? (env.RENDER === 'true' ? '0.0.0.0' : '127.0.0.1');
  if (host !== '0.0.0.0' && host !== '127.0.0.1') {
    throw new Error('Set HOSTED_BIND_HOST to 127.0.0.1 or 0.0.0.0.');
  }
  const port = readPort('PORT', env.PORT);
  const apiPort = readPort('API_PORT', env.API_PORT ?? '43101');
  if (port === apiPort)
    throw new Error('The edge and API require different ports.');

  const origin = URL.parse(env.APP_ORIGIN ?? '');
  if (origin?.protocol !== 'https:' || origin.origin !== env.APP_ORIGIN) {
    throw new Error('Set APP_ORIGIN to the exact hosted HTTPS origin.');
  }
  if (!env.DATABASE_URL)
    throw new Error('Configure the hosted runtime database URL.');
  if (env.RENDER === 'true') validateNeonRuntimeUrl(env.DATABASE_URL);

  const root = fileURLToPath(new URL('../', import.meta.url));
  const webRoot = join(root, 'apps/web/dist');
  if (!(await stat(join(webRoot, 'index.html'))).isFile()) {
    throw new Error('Build the frontend before starting the edge.');
  }
  const edge = createHostedEdge({
    apiPort,
    webRoot,
    username: env.RELAVIX_REVIEW_USERNAME,
    password: env.RELAVIX_REVIEW_PASSWORD,
  });
  const child = spawn(process.execPath, [join(root, 'apps/api/dist/main.js')], {
    cwd: root,
    stdio: 'inherit',
    env: {
      PATH: env.PATH,
      SystemRoot: env.SystemRoot,
      NODE_ENV: 'production',
      DATABASE_URL: env.DATABASE_URL,
      APP_ORIGIN: env.APP_ORIGIN,
      API_PORT: String(apiPort),
      AI_PROVIDER: 'rules',
      OPENAI_EXTERNAL_ENABLED: 'false',
    },
  });

  let stopping = false;
  function stop(code) {
    if (stopping) return;
    stopping = true;
    process.exitCode = code;
    edge.close();
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM');
    }
    const timeout = setTimeout(() => {
      edge.closeAllConnections();
      if (child.exitCode === null && child.signalCode === null) {
        child.kill('SIGKILL');
      }
    }, 8000);
    timeout.unref();
  }
  process.once('SIGINT', () => stop(0));
  process.once('SIGTERM', () => stop(0));
  child.once('error', () => {
    process.stderr.write('Could not start the API process.\n');
    stop(1);
  });
  child.once('exit', () => {
    if (!stopping)
      process.stderr.write('The API process stopped unexpectedly.\n');
    stop(1);
  });
  edge.once('error', () => {
    process.stderr.write('Could not start the hosted edge listener.\n');
    stop(1);
  });
  edge.listen(port, host);
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await start().catch((error) => {
    process.stderr.write(
      'Hosted startup failed (' + (error.code ?? error.message) + ').\n',
    );
    process.exitCode = 1;
  });
}

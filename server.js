import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.resolve(__dirname, 'dist');

function sha256Hex(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function collectDistFiles(dir, baseDir = dir, result = []) {
  if (!fs.existsSync(dir)) return result;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectDistFiles(fullPath, baseDir, result);
    } else if (entry.isFile() && !entry.name.endsWith('.map')) {
      const rel = path.relative(baseDir, fullPath).split(path.sep).join('/');
      result.push({ rel, fullPath });
    }
  }
  return result;
}

function computeBuildManifest() {
  try {
    const entries = collectDistFiles(distDir).sort((a, b) => a.rel.localeCompare(b.rel));
    if (entries.length === 0) {
      return {
        version: 'dev',
        checksum: '',
        algorithm: 'SHA-256',
        buildTime: new Date().toISOString(),
        files: {},
      };
    }

    const files = {};
    let latestMtimeMs = 0;
    const canonicalLines = [];

    for (const { rel, fullPath } of entries) {
      const buf = fs.readFileSync(fullPath);
      const hash = sha256Hex(buf);
      files[rel] = hash;
      canonicalLines.push(`${rel}:${hash}`);
      const mtimeMs = fs.statSync(fullPath).mtimeMs;
      if (mtimeMs > latestMtimeMs) latestMtimeMs = mtimeMs;
    }

    const checksum = sha256Hex(Buffer.from(canonicalLines.join('\n'), 'utf8'));
    return {
      version: checksum.slice(0, 12),
      checksum,
      algorithm: 'SHA-256',
      buildTime: new Date(latestMtimeMs || Date.now()).toISOString(),
      files,
    };
  } catch {
    return {
      version: 'dev',
      checksum: '',
      algorithm: 'SHA-256',
      buildTime: new Date().toISOString(),
      files: {},
    };
  }
}

const BUILD_MANIFEST = computeBuildManifest();
const BUILD_VERSION = BUILD_MANIFEST.version;

const port = Number(process.env.PORT) || 8080;
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.map': 'application/json; charset=utf-8',
};

const COMPRESSIBLE_EXTS = new Set(['.html', '.js', '.css', '.svg', '.json', '.map']);

const geocodeCache = new Map();
const staticBufferCache = new Map();

function getCachedStaticAsset(filePath) {
  if (staticBufferCache.has(filePath)) {
    return staticBufferCache.get(filePath);
  }
  const raw = fs.readFileSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const sha256 = sha256Hex(raw);
  const gzipped = COMPRESSIBLE_EXTS.has(ext) ? zlib.gzipSync(raw, { level: 6 }) : null;
  const entry = { raw, gzipped, ext, sha256 };
  if (staticBufferCache.size < 200) {
    staticBufferCache.set(filePath, entry);
  }
  return entry;
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    ...extraHeaders,
  });
  res.end(body);
}

async function handleGeocode(req, res, requestUrl) {
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  const q = (requestUrl.searchParams.get('q') || '').trim();
  const headers = { 'Cache-Control': 'public, max-age=300' };

  if (q.length < 2) {
    sendJson(res, 200, [], headers);
    return;
  }

  const cacheKey = q.toLowerCase();
  if (geocodeCache.has(cacheKey)) {
    sendJson(res, 200, geocodeCache.get(cacheKey), headers);
    return;
  }

  try {
    const upstreamUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&extratags=1&limit=7&accept-language=de,en&q=${encodeURIComponent(q)}`;
    const upstreamRes = await fetch(upstreamUrl, {
      headers: {
        'User-Agent': 'OpenTopoMap-3D-Viewer/1.0 (interactive terrain explorer)',
        'Accept': 'application/json',
      },
    });

    if (!upstreamRes.ok) {
      sendJson(res, 502, [], headers);
      return;
    }

    const data = await upstreamRes.json();
    const normalized = Array.isArray(data) ? data : [];

    if (geocodeCache.size >= 250) {
      const oldestKey = geocodeCache.keys().next().value;
      geocodeCache.delete(oldestKey);
    }
    geocodeCache.set(cacheKey, normalized);

    sendJson(res, 200, normalized, headers);
  } catch {
    sendJson(res, 502, [], headers);
  }
}

function serveStaticFile(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  const relativePath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
  let targetPath = path.resolve(distDir, relativePath);

  if (targetPath !== distDir && !targetPath.startsWith(distDir + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  let stat = fs.existsSync(targetPath) ? fs.statSync(targetPath) : null;
  if (stat && stat.isDirectory()) {
    targetPath = path.join(targetPath, 'index.html');
    stat = fs.existsSync(targetPath) ? fs.statSync(targetPath) : null;
  }

  if (!stat || !stat.isFile()) {
    // SPA fallback for extensionless non-API routes
    if (!path.extname(decodedPath) && !decodedPath.startsWith('/api/')) {
      targetPath = path.join(distDir, 'index.html');
      stat = fs.existsSync(targetPath) ? fs.statSync(targetPath) : null;
    }
  }

  if (!stat || !stat.isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  const { raw, gzipped, ext, sha256 } = getCachedStaticAsset(targetPath);
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const isImmutableAsset = targetPath.startsWith(path.join(distDir, 'assets') + path.sep);
  const cacheControl =
    ext === '.html'
      ? 'no-cache, no-store, must-revalidate'
      : isImmutableAsset
        ? 'public, max-age=31536000, immutable'
        : 'public, max-age=3600';

  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  const canGzip = gzipped !== null && /\bgzip\b/i.test(acceptEncoding);

  const responseHeaders = {
    'Content-Type': contentType,
    'Cache-Control': cacheControl,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Content-SHA256': sha256,
  };

  if (gzipped !== null) {
    responseHeaders.Vary = 'Accept-Encoding';
  }

  if (canGzip) {
    responseHeaders['Content-Encoding'] = 'gzip';
    responseHeaders['Content-Length'] = gzipped.length;
    res.writeHead(200, responseHeaders);
    res.end(req.method === 'HEAD' ? undefined : gzipped);
    return;
  }

  responseHeaders['Content-Length'] = raw.length;
  res.writeHead(200, responseHeaders);
  res.end(req.method === 'HEAD' ? undefined : raw);
}

const server = http.createServer((req, res) => {
  const requestUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (requestUrl.pathname === '/healthz') {
    sendJson(res, 200, { status: 'ok' }, { 'Cache-Control': 'no-store' });
    return;
  }

  if (requestUrl.pathname === '/api/version') {
    sendJson(res, 200, BUILD_MANIFEST, {
      'Cache-Control': 'no-store',
      'X-Build-Version': BUILD_VERSION,
      'X-Build-Checksum': BUILD_MANIFEST.checksum,
    });
    return;
  }

  if (requestUrl.pathname === '/api/geocode') {
    handleGeocode(req, res, requestUrl);
    return;
  }

  serveStaticFile(req, res, requestUrl.pathname);
});

server.listen(port, host, () => {
  console.log(`Server listening on http://localhost:${port}`);
});

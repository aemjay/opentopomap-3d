import { defineConfig } from 'vite';

function opentopoApiPlugin() {
  const geocodeCache = new Map();

  function attachMiddleware(middlewares) {
    middlewares.use((req, res, next) => {
      if (!req.url || !req.url.startsWith('/api/geocode')) {
        return next();
      }

      if (req.method !== 'GET') {
        res.statusCode = 405;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: 'Method not allowed' }));
        return;
      }

      (async () => {
        const parsedUrl = new URL(req.url, 'http://localhost');
        const q = (parsedUrl.searchParams.get('q') || '').trim();

        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=300');

        if (q.length < 2) {
          res.statusCode = 200;
          res.end(JSON.stringify([]));
          return;
        }

        const cacheKey = q.toLowerCase();
        if (geocodeCache.has(cacheKey)) {
          res.statusCode = 200;
          res.end(JSON.stringify(geocodeCache.get(cacheKey)));
          return;
        }

        const upstreamUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&extratags=1&limit=7&accept-language=de,en&q=${encodeURIComponent(q)}`;
        const upstreamRes = await fetch(upstreamUrl, {
          headers: {
            'User-Agent': 'OpenTopoMap-3D-Viewer/1.0 (interactive terrain explorer)',
            'Accept': 'application/json',
          },
        });

        console.log('[geocode]', q, '->', upstreamRes.status);

        if (!upstreamRes.ok) {
          res.statusCode = 502;
          res.end(JSON.stringify([]));
          return;
        }

        const data = await upstreamRes.json();
        const normalized = Array.isArray(data) ? data : [];

        if (geocodeCache.size > 250) {
          const oldestKey = geocodeCache.keys().next().value;
          geocodeCache.delete(oldestKey);
        }
        geocodeCache.set(cacheKey, normalized);

        res.statusCode = 200;
        res.end(JSON.stringify(normalized));
      })().catch((err) => {
        console.error('[geocode error]', err?.message || err);
        if (!res.headersSent) {
          res.statusCode = 502;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
        }
        res.end(JSON.stringify([]));
      });
    });
  }

  return {
    name: 'opentopo-api-plugin',
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}

export default defineConfig({
  plugins: [opentopoApiPlugin()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
  },
});

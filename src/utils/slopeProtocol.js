const EARTH_CIRCUMFERENCE_M = 40075016.686;
const MAX_CACHE_ENTRIES = 48;

function tileLatRad(y, z) {
  const n = Math.PI - (2 * Math.PI * y) / (1 << z);
  return Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

function decodeTerrarium(r, g, b) {
  return r * 256 + g + b / 256 - 32768;
}

/**
 * Registers the `slope://{z}/{x}/{y}` custom protocol in MapLibre GL JS.
 * Fetches Terrarium DEM WebP tiles from Mapterhorn, computes slope angle
 * using central differences, and returns a colorized PNG overlay tile:
 *   30–35° yellow, 35–40° orange, 40–45° red, >=45° purple.
 */
export function registerSlopeProtocol(maplibregl, demUrlTemplate) {
  const cache = new Map();

  maplibregl.addProtocol('slope', async (params, abortController) => {
    const match = params.url.match(/^slope:\/\/(\d+)\/(\d+)\/(\d+)/);
    if (!match) {
      throw new Error(`Invalid slope tile URL: ${params.url}`);
    }

    const z = Number(match[1]);
    const x = Number(match[2]);
    const y = Number(match[3]);
    const key = `${z}/${x}/${y}`;

    if (cache.has(key)) {
      return { data: cache.get(key) };
    }

    const demUrl = demUrlTemplate
      .replace('{z}', String(z))
      .replace('{x}', String(x))
      .replace('{y}', String(y));

    const res = await fetch(demUrl, { signal: abortController?.signal });
    if (!res.ok) {
      // Return a tiny transparent PNG for missing/sparse tiles
      return { data: new ArrayBuffer(0) };
    }

    const blob = await res.blob();
    const bitmap = await createImageBitmap(blob);
    const width = bitmap.width;
    const height = bitmap.height;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close?.();

    const imgData = ctx.getImageData(0, 0, width, height);
    const src = imgData.data;

    // Decode elevation grid
    const elev = new Float32Array(width * height);
    for (let i = 0, p = 0; i < elev.length; i++, p += 4) {
      elev[i] = decodeTerrarium(src[p], src[p + 1], src[p + 2]);
    }

    // Approximate ground resolution (meters per pixel) at tile center latitude
    const latRad = tileLatRad(y + 0.5, z);
    const metersPerPixel = (EARTH_CIRCUMFERENCE_M * Math.max(0.15, Math.cos(latRad))) / ((1 << z) * width);
    const twoRes = 2 * metersPerPixel;
    const radToDeg = 180 / Math.PI;

    const out = new ImageData(width, height);
    const dst = out.data;

    for (let row = 0; row < height; row++) {
      const rUp = row > 0 ? row - 1 : 0;
      const rDn = row < height - 1 ? row + 1 : height - 1;
      for (let col = 0; col < width; col++) {
        const cLt = col > 0 ? col - 1 : 0;
        const cRt = col < width - 1 ? col + 1 : width - 1;

        const dzdx = (elev[row * width + cRt] - elev[row * width + cLt]) / twoRes;
        const dzdy = (elev[rDn * width + col] - elev[rUp * width + col]) / twoRes;
        const slopeDeg = Math.atan(Math.hypot(dzdx, dzdy)) * radToDeg;

        if (slopeDeg < 30) continue;

        const idx = (row * width + col) * 4;
        if (slopeDeg < 35) {
          dst[idx] = 250;
          dst[idx + 1] = 204;
          dst[idx + 2] = 21;
          dst[idx + 3] = 175;
        } else if (slopeDeg < 40) {
          dst[idx] = 249;
          dst[idx + 1] = 115;
          dst[idx + 2] = 22;
          dst[idx + 3] = 195;
        } else if (slopeDeg < 45) {
          dst[idx] = 239;
          dst[idx + 1] = 68;
          dst[idx + 2] = 68;
          dst[idx + 3] = 210;
        } else {
          dst[idx] = 168;
          dst[idx + 1] = 85;
          dst[idx + 2] = 247;
          dst[idx + 3] = 220;
        }
      }
    }

    ctx.putImageData(out, 0, 0);
    const pngBlob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    const buffer = pngBlob ? await pngBlob.arrayBuffer() : new ArrayBuffer(0);

    if (cache.size >= MAX_CACHE_ENTRIES) {
      const oldest = cache.keys().next().value;
      cache.delete(oldest);
    }
    cache.set(key, buffer);

    return { data: buffer };
  });
}

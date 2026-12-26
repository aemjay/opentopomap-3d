const EARTH_RADIUS_M = 6371000;

export function toRad(deg) {
  return (deg * Math.PI) / 180;
}

export function toDeg(rad) {
  return (rad * 180) / Math.PI;
}

/**
 * Computes great-circle distance in meters between [lng, lat] pairs.
 */
export function haversineMeters(a, b) {
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);
  const dLat = lat2 - lat1;
  const dLng = toRad(b[0] - a[0]);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Computes initial bearing in degrees (0..360) from [lng, lat] a to b.
 */
export function computeBearing(a, b) {
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);
  const dLng = toRad(b[0] - a[0]);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/**
 * MapLibre GL JS 5.x returns terrain elevation multiplied by terrain exaggeration.
 * Divide by currentExaggeration to obtain true meters above sea level (NHN).
 */
export function getTrueElevation(map, lngLat, currentExaggeration) {
  if (!map || !map.getTerrain() || !currentExaggeration || currentExaggeration <= 0) {
    return null;
  }
  const raw = map.queryTerrainElevation(lngLat);
  if (raw === null || raw === undefined || Number.isNaN(raw)) {
    return null;
  }
  return raw / currentExaggeration;
}

/**
 * Estimates local slope angle in degrees using a 60m cross stencil around lngLat.
 */
export function estimateSlopeDegrees(map, lngLat, currentExaggeration) {
  const lng = typeof lngLat.lng === 'number' ? lngLat.lng : lngLat[0];
  const lat = typeof lngLat.lat === 'number' ? lngLat.lat : lngLat[1];
  const cosLat = Math.max(0.15, Math.cos(toRad(lat)));
  const dLat = 0.00027; // ~30 m half-span -> 60 m across
  const dLng = dLat / cosLat;

  const eEast = getTrueElevation(map, [lng + dLng, lat], currentExaggeration);
  const eWest = getTrueElevation(map, [lng - dLng, lat], currentExaggeration);
  const eNorth = getTrueElevation(map, [lng, lat + dLat], currentExaggeration);
  const eSouth = getTrueElevation(map, [lng, lat - dLat], currentExaggeration);

  if (eEast === null || eWest === null || eNorth === null || eSouth === null) {
    return null;
  }

  const dx = 2 * dLat * 111320; // ~60 m in meters
  const dzdx = (eEast - eWest) / dx;
  const dzdy = (eNorth - eSouth) / dx;
  return Math.round(toDeg(Math.atan(Math.hypot(dzdx, dzdy))));
}

/**
 * Formats coordinates either in decimal degrees or degrees/minutes/seconds.
 */
export function formatCoords(lngLat, mode = 'decimal') {
  const lng = typeof lngLat.lng === 'number' ? lngLat.lng : lngLat[0];
  const lat = typeof lngLat.lat === 'number' ? lngLat.lat : lngLat[1];
  const latDir = lat >= 0 ? 'N' : 'S';
  const lngDir = lng >= 0 ? 'E' : 'W';

  if (mode === 'dms') {
    return `${formatDmsPart(Math.abs(lat), latDir)}, ${formatDmsPart(Math.abs(lng), lngDir)}`;
  }
  return `${Math.abs(lat).toFixed(4)}° ${latDir}, ${Math.abs(lng).toFixed(4)}° ${lngDir}`;
}

function formatDmsPart(absDeg, dir) {
  const totalSeconds = Math.round(absDeg * 3600);
  const deg = Math.floor(totalSeconds / 3600);
  const min = Math.floor((totalSeconds % 3600) / 60);
  const sec = totalSeconds % 60;
  return `${deg}°${String(min).padStart(2, '0')}′${String(sec).padStart(2, '0')}″${dir}`;
}

/**
 * Densifies a polyline every ~60m, queries DEM heights where missing,
 * applies gentle 3-point smoothing on DEM samples, and computes cumulative route metrics.
 */
export function densifyAndSampleRoute(coords, map, currentExaggeration, stepMeters = 60) {
  if (!Array.isArray(coords) || coords.length < 2) {
    return {
      points: [],
      stats: {
        distanceKm: 0,
        ascentM: 0,
        descentM: 0,
        minEleM: null,
        maxEleM: null,
        hasIncompleteDem: false,
      },
    };
  }

  const sampled = [];
  let hasIncompleteDem = false;

  for (let i = 0; i < coords.length - 1; i++) {
    const start = coords[i];
    const end = coords[i + 1];
    const segDist = haversineMeters(start, end);
    const steps = Math.max(1, Math.min(240, Math.ceil(segDist / stepMeters)));

    const startHasEle = typeof start[2] === 'number' && Number.isFinite(start[2]);
    const endHasEle = typeof end[2] === 'number' && Number.isFinite(end[2]);

    // Each segment includes its start only. Append the final endpoint once below.
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const lng = start[0] + (end[0] - start[0]) * t;
      const lat = start[1] + (end[1] - start[1]) * t;
      let ele = null;
      const fromGpx = startHasEle && (s === 0 || endHasEle);
      if (s === 0 && startHasEle) {
        ele = start[2];
      } else if (startHasEle && endHasEle) {
        ele = start[2] + (end[2] - start[2]) * t;
      } else {
        ele = getTrueElevation(map, [lng, lat], currentExaggeration);
        if (ele === null) hasIncompleteDem = true;
      }
      sampled.push({ lng, lat, ele, fromGpx });
    }
  }

  const last = coords[coords.length - 1];
  const lastHasEle = typeof last[2] === 'number' && Number.isFinite(last[2]);
  let lastEle = lastHasEle ? last[2] : getTrueElevation(map, [last[0], last[1]], currentExaggeration);
  if (lastEle === null) hasIncompleteDem = true;
  sampled.push({ lng: last[0], lat: last[1], ele: lastEle, fromGpx: lastHasEle });

  // Fill isolated DEM gaps by linear interpolation from neighbors
  let lastValidIdx = -1;
  for (let i = 0; i < sampled.length; i++) {
    if (sampled[i].ele !== null) {
      if (lastValidIdx !== -1 && i - lastValidIdx > 1) {
        const startEle = sampled[lastValidIdx].ele;
        const endEle = sampled[i].ele;
        const span = i - lastValidIdx;
        for (let k = 1; k < span; k++) {
          sampled[lastValidIdx + k].ele = startEle + ((endEle - startEle) * k) / span;
        }
      }
      lastValidIdx = i;
    }
  }

  // Gentle 3-point smoothing for DEM-sampled points to suppress quantization jitter
  const smoothed = sampled.map((pt, idx) => {
    if (pt.ele === null || pt.fromGpx || idx === 0 || idx === sampled.length - 1) {
      return { ...pt };
    }
    const prev = sampled[idx - 1].ele;
    const next = sampled[idx + 1].ele;
    if (prev !== null && next !== null) {
      return { ...pt, ele: prev * 0.25 + pt.ele * 0.5 + next * 0.25 };
    }
    return { ...pt };
  });

  // Compute cumulative distance, ascent, descent, slope %
  let totalDistM = 0;
  let ascentM = 0;
  let descentM = 0;
  let minEleM = Infinity;
  let maxEleM = -Infinity;

  for (let i = 0; i < smoothed.length; i++) {
    const pt = smoothed[i];
    if (i > 0) {
      const prev = smoothed[i - 1];
      const segM = haversineMeters([prev.lng, prev.lat], [pt.lng, pt.lat]);
      totalDistM += segM;
      if (pt.ele !== null && prev.ele !== null) {
        const diff = pt.ele - prev.ele;
        if (diff > 0) ascentM += diff;
        else descentM += Math.abs(diff);
        pt.gradePct = segM > 1 ? (diff / segM) * 100 : 0;
      } else {
        pt.gradePct = 0;
      }
    } else {
      pt.gradePct = 0;
    }

    pt.distanceM = totalDistM;
    pt.distanceKm = totalDistM / 1000;
    if (pt.ele !== null) {
      if (pt.ele < minEleM) minEleM = pt.ele;
      if (pt.ele > maxEleM) maxEleM = pt.ele;
    }
  }

  return {
    points: smoothed,
    stats: {
      distanceKm: totalDistM / 1000,
      ascentM: Math.round(ascentM),
      descentM: Math.round(descentM),
      minEleM: Number.isFinite(minEleM) ? Math.round(minEleM) : null,
      maxEleM: Number.isFinite(maxEleM) ? Math.round(maxEleM) : null,
      hasIncompleteDem,
      durationMin: estimateHikingTimeMinutes(totalDistM / 1000, ascentM, descentM),
    },
  };
}

/**
 * Estimates hiking duration in minutes according to DIN 33466:
 * - 4 km/h horizontal
 * - 300 m/h ascent
 * - 500 m/h descent
 * Smaller of (horizontal, vertical) is weighted by 0.5 and added to the larger.
 */
export function estimateHikingTimeMinutes(distanceKm, ascentM, descentM) {
  const horizHours = Math.max(0, distanceKm) / 4;
  const vertHours = Math.max(0, ascentM) / 300 + Math.max(0, descentM) / 500;
  const totalHours = Math.max(horizHours, vertHours) + Math.min(horizHours, vertHours) * 0.5;
  return Math.round(totalHours * 60);
}

/**
 * Formats minutes as e.g. "3:25 h" or "45 min".
 */
export function formatDuration(totalMinutes) {
  if (!Number.isFinite(totalMinutes) || totalMinutes <= 0) return '—';
  const mins = Math.round(totalMinutes);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m} min`;
  return `${h}:${String(m).padStart(2, '0')} h`;
}


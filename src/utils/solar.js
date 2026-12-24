const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

/**
 * Computes approximate solar azimuth (0° = N, 90° = E, 180° = S, 270° = W)
 * and solar altitude (degrees above horizon) for a given location and Date.
 * Uses simplified NOAA solar position equations (accurate within ~0.5°).
 */
export function computeSunPosition(date, latDeg, lngDeg) {
  const startOfYear = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const dayOfYear = Math.floor((date.getTime() - startOfYear.getTime()) / 86400000) + 1;
  const utcHours = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;

  // Fractional year in radians
  const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1 + (utcHours - 12) / 24);

  // Equation of time (minutes)
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  // Solar declination (radians)
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  const timeOffset = eqTime + 4 * lngDeg;
  const trueSolarTimeMin = (utcHours * 60 + timeOffset + 1440) % 1440;
  const hourAngleDeg = trueSolarTimeMin / 4 - 180;
  const hourAngle = hourAngleDeg * DEG;
  const lat = latDeg * DEG;

  const sinAlt = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(hourAngle);
  const altitude = Math.asin(Math.max(-1, Math.min(1, sinAlt))) * RAD;

  const cosAz = (Math.sin(decl) - Math.sin(lat) * Math.sin(altitude * DEG)) /
    (Math.max(1e-6, Math.cos(lat) * Math.cos(altitude * DEG)));
  let azimuth = Math.acos(Math.max(-1, Math.min(1, cosAz))) * RAD;
  if (hourAngleDeg > 0) {
    azimuth = (360 - azimuth) % 360;
  }

  return {
    azimuth: Math.round(azimuth),
    altitude: Math.round(altitude),
  };
}

/**
 * Formats minutes since midnight (0..1439) as HH:MM.
 */
export function formatTimeMinutes(totalMinutes) {
  const clamped = Math.max(0, Math.min(1439, Math.round(totalMinutes)));
  const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
  const mm = String(clamped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Computes a lighting/sky palette that smoothly matches solar altitude.
 */
export function paletteForSunAltitude(altitudeDeg) {
  if (altitudeDeg <= 5) {
    // Twilight / Alpenglow
    return {
      highlightColor: '#ffbe8d',
      shadowColor: '#2d3559',
      accentColor: '#915b6d',
      skyColor: '#4c5f8a',
      horizonColor: '#e99d7a',
      fogColor: '#d9b1a1',
    };
  }
  if (altitudeDeg <= 18) {
    // Golden hour
    return {
      highlightColor: '#ffe0b3',
      shadowColor: '#475573',
      accentColor: '#99827b',
      skyColor: '#7ea4cc',
      horizonColor: '#f3d1b0',
      fogColor: '#e7dac8',
    };
  }
  // Daylight
  return {
    highlightColor: '#fffdf5',
    shadowColor: '#465466',
    accentColor: '#8d928e',
    skyColor: '#88b4df',
    horizonColor: '#dfeaf4',
    fogColor: '#e6edf2',
  };
}

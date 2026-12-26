import assert from 'node:assert/strict';
import test from 'node:test';
import { densifyAndSampleRoute, formatCoords } from '../src/utils/geo.js';

test('Kurze Abschnitte behalten die gemeinsame Ecke und ihren Höhenwert', () => {
  const coords = [[7, 48, 500], [7.0005, 48, 512], [7.0005, 48.0004, 500]];
  const { points, stats } = densifyAndSampleRoute(coords, null, 1);
  assert.deepEqual(points.map(p => [p.lng, p.lat, p.ele]), coords);
  assert.equal(stats.ascentM, 12);
  assert.equal(stats.descentM, 12);
  assert.equal(Math.round(stats.distanceKm * 1000), 82);
});

test('Auch beim Verdichten erscheint die gemeinsame Ecke genau einmal', () => {
  const coords = [[0, 0, 0], [0.001, 0, 10], [0.001, 0.001, 0]];
  const { points } = densifyAndSampleRoute(coords, null, 1);
  assert.deepEqual(points.map(p => p.ele), [0, 5, 10, 5, 0]);
});

test('Gerundete Bogensekunden werden bis zum vollen Grad übertragen', () => {
  assert.equal(formatCoords([-7.999999, 47.999999], 'dms'), '48°00′00″N, 8°00′00″W');
  assert.equal(formatCoords([7.5, -12.0166666], 'dms'), '12°01′00″S, 7°30′00″E');
});

test('Ein späterer Punkt ohne Höhe überschreibt keine bekannte GPX-Höhe', () => {
  const coords = [[7, 48, 500], [7.0005, 48, 512], [7.0005, 48.0004]];
  const { points, stats } = densifyAndSampleRoute(coords, null, 1);
  assert.deepEqual(points.map(p => p.ele), [500, 512, null]);
  assert.equal(points[1].fromGpx, true);
  assert.equal(stats.ascentM, 12);
  assert.equal(stats.hasIncompleteDem, true);
});

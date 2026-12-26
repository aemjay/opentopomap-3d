import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeBearing,
  densifyAndSampleRoute,
  estimateHikingTimeMinutes,
  formatDuration,
  getTrueElevation,
  haversineMeters,
} from '../src/utils/geo.js';

test('Entfernung und Richtung über die Datumsgrenze', () => {
  const east = [179.5, 0];
  const west = [-179.5, 0];
  assert.equal(Math.round(haversineMeters(east, west)), 111195);
  assert.equal(computeBearing(east, west), 90);
  assert.equal(computeBearing(west, east), 270);
});

test('Überhöhung wird herausgerechnet, eine fehlende Höhe bleibt unbekannt', () => {
  const map = { getTerrain: () => ({}), queryTerrainElevation: () => 300 };
  assert.equal(getTrueElevation(map, [7, 48], 1.5), 200);
  assert.equal(getTrueElevation(map, [7, 48], 0), null);
  map.queryTerrainElevation = () => null;
  assert.equal(getTrueElevation(map, [7, 48], 1), null);
});

test('GPX-Höhen werden ohne Geländemodell interpoliert', () => {
  const { points, stats } = densifyAndSampleRoute([[0, 0, 110], [0.001, 0, 90]], null, 1);
  assert.deepEqual(points.map(p => p.ele), [110, 100, 90]);
  assert.equal(stats.descentM, 20);
  assert.equal(stats.ascentM, 0);
  assert.equal(stats.hasIncompleteDem, false);
});

test('Fehlende Geländedaten liefern keine erfundene Mindesthöhe', () => {
  const { stats } = densifyAndSampleRoute([[7, 48], [7, 48.001]], null, 1);
  assert.equal(stats.hasIncompleteDem, true);
  assert.equal(stats.minEleM, null);
  assert.equal(stats.maxEleM, null);
});

test('Gehzeit gewichtet den kleineren Zeitanteil zur Hälfte', () => {
  assert.equal(estimateHikingTimeMinutes(8, 300, 0), 150);
  assert.equal(estimateHikingTimeMinutes(4, 300, 500), 150);
  assert.equal(formatDuration(150), '2:30 h');
  assert.equal(formatDuration(0), '—');
});

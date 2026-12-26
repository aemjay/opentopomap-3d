import 'maplibre-gl/dist/maplibre-gl.css';
import maplibregl from 'maplibre-gl';
import mlcontour from 'maplibre-contour';

import { ALPINE_PRESETS } from './data/presets.js';
import { SAMPLE_TOURS, LIGHTING_PRESETS } from './data/sampleTours.js';
import {
  computeBearing,
  densifyAndSampleRoute,
  estimateSlopeDegrees,
  formatCoords,
  getTrueElevation,
  haversineMeters,
} from './utils/geo.js';
import { exportToGpx, parseGpxText } from './utils/gpx.js';
import { registerSlopeProtocol } from './utils/slopeProtocol.js';
import { computeSunPosition, paletteForSunAltitude } from './utils/solar.js';
import { createElevationChart } from './ui/elevationChart.js';
import { setupControls } from './ui/controls.js';
import { setupPrivacyAndConsent } from './ui/privacy.js';
import { setupAutoUpdater } from './ui/updater.js';

function parseCameraHash() {
  const hash = window.location.hash.replace(/^#/, '');
  if (!hash) return null;
  const parts = hash.split('/').map(Number);
  if (parts.length < 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const [zoom, lat, lng, bearing = 0, pitch = 60] = parts;
  if (lat < -85 || lat > 85 || lng < -180 || lng > 180) return null;
  return {
    center: [lng, lat],
    zoom: Math.max(2, Math.min(18, zoom)),
    bearing,
    pitch: Math.max(0, Math.min(82, pitch)),
  };
}

const initialPreset = ALPINE_PRESETS[0];
const hashCamera = parseCameraHash();
const urlStyleParam = new URLSearchParams(window.location.search).get('style');

const state = {
  renderMode: urlStyleParam === 'vector' ? 'vector' : 'raster',
  baseLayer: 'topo',
  overlaysVisible: true,
  slopeVisible: false,
  slopeOpacity: 0.55,
  topoOpacity: 0.58,
  vectorLang: 'de',
  exaggeration: 1.2,
  terrainEnabled: true,
  globeEnabled: false,
  lightingId: 'classic',
  sunAzimuth: LIGHTING_PRESETS.classic.azimuth,
  sunAltitude: LIGHTING_PRESETS.classic.altitude,
  hillshadeIntensity: 0.3,
  coordFormat: 'decimal',
  lastPointerLngLat: hashCamera ? hashCamera.center : initialPreset.peakLngLat,

  isOrbiting: false,
  orbitRafId: null,
  orbitLastTs: 0,

  isDrawing: false,
  drawnCoords: [],

  activeRouteName: '',
  activeRawCoords: [],
  activeSampledPoints: [],
  activeRouteStats: null,

  isFlyoverActive: false,
  flyoverRafId: null,

  isFlightMode: false,
  flightRafId: null,
  flightLastTs: 0,

  isGpsTracking: false,
  gpsFollow: true,
  gpsWatchId: null,
  gpsMarker: null,
};

const toastContainer = document.getElementById('toast-container');
function showToast(message, isError = false) {
  const el = document.createElement('div');
  el.className = `toast-item${isError ? ' toast-item--error' : ''}`;
  el.textContent = message;
  toastContainer.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 3400);
}

const MAPTERHORN_DEM_URL = 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp';

let mapAppStarted = false;
function startMapApp() {
  if (mapAppStarted) return;
  mapAppStarted = true;

  registerSlopeProtocol(maplibregl, MAPTERHORN_DEM_URL);

const initialStyle = {
  version: 8,
  sources: {
    opentopomap: {
      type: 'raster',
      tiles: [
        'https://a.tile.opentopomap.org/{z}/{x}/{y}.png',
        'https://b.tile.opentopomap.org/{z}/{x}/{y}.png',
        'https://c.tile.opentopomap.org/{z}/{x}/{y}.png',
      ],
      tileSize: 256,
      maxzoom: 17,
    },
    'esri-imagery': {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 18,
    },
    'osm-standard': {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 19,
    },
    // Separate DEM sources for terrain mesh vs hillshade layer to avoid tile-cache flickering
    'terrain-dem': {
      type: 'raster-dem',
      tiles: [MAPTERHORN_DEM_URL],
      encoding: 'terrarium',
      tileSize: 512,
      maxzoom: 17,
    },
    'hillshade-dem': {
      type: 'raster-dem',
      tiles: [MAPTERHORN_DEM_URL],
      encoding: 'terrarium',
      tileSize: 512,
      maxzoom: 17,
    },
    'slope-overlay': {
      type: 'raster',
      tiles: ['slope://{z}/{x}/{y}'],
      tileSize: 512,
      maxzoom: 16,
    },
    'gps-accuracy': {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    },
    'active-route': {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    },
    'draw-waypoints': {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    },
  },
  layers: [
    {
      id: 'satellite-layer',
      type: 'raster',
      source: 'esri-imagery',
      layout: { visibility: 'none' },
      paint: { 'raster-fade-duration': 200 },
    },
    {
      id: 'osm-layer',
      type: 'raster',
      source: 'osm-standard',
      layout: { visibility: 'none' },
      paint: { 'raster-fade-duration': 200 },
    },
    {
      id: 'otm-layer',
      type: 'raster',
      source: 'opentopomap',
      layout: { visibility: state.renderMode === 'raster' ? 'visible' : 'none' },
      paint: {
        'raster-opacity': 1,
        'raster-fade-duration': 200,
        'raster-resampling': 'linear',
      },
    },
    {
      id: 'terrain-hillshade',
      type: 'hillshade',
      source: 'hillshade-dem',
      paint: {
        'hillshade-method': 'combined',
        'hillshade-illumination-anchor': 'map',
        'hillshade-illumination-direction': LIGHTING_PRESETS.classic.azimuth,
        'hillshade-illumination-altitude': LIGHTING_PRESETS.classic.altitude,
        'hillshade-exaggeration': 0.3,
        'hillshade-shadow-color': LIGHTING_PRESETS.classic.shadowColor,
        'hillshade-highlight-color': LIGHTING_PRESETS.classic.highlightColor,
        'hillshade-accent-color': LIGHTING_PRESETS.classic.accentColor,
      },
    },
    {
      id: 'slope-layer',
      type: 'raster',
      source: 'slope-overlay',
      layout: { visibility: 'none' },
      paint: {
        'raster-opacity': state.slopeOpacity,
        'raster-fade-duration': 150,
      },
    },
    {
      id: 'gps-accuracy-fill',
      type: 'fill',
      source: 'gps-accuracy',
      paint: {
        'fill-color': '#2563eb',
        'fill-opacity': 0.14,
      },
    },
    {
      id: 'gps-accuracy-stroke',
      type: 'line',
      source: 'gps-accuracy',
      paint: {
        'line-color': '#2563eb',
        'line-opacity': 0.45,
        'line-width': 1.5,
      },
    },
    {
      id: 'route-casing',
      type: 'line',
      source: 'active-route',
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': '#ffffff',
        'line-width': 6.5,
        'line-opacity': 0.9,
      },
    },
    {
      id: 'route-line',
      type: 'line',
      source: 'active-route',
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': '#bf4d27',
        'line-width': 3.8,
      },
    },
    {
      id: 'route-endpoints',
      type: 'circle',
      source: 'active-route',
      filter: ['==', ['geometry-type'], 'Point'],
      paint: {
        'circle-radius': 6,
        'circle-color': ['match', ['get', 'kind'], 'start', '#256448', 'end', '#bf4d27', '#1d2733'],
        'circle-stroke-width': 2.2,
        'circle-stroke-color': '#ffffff',
      },
    },
    {
      id: 'draw-points-layer',
      type: 'circle',
      source: 'draw-waypoints',
      paint: {
        'circle-radius': 5.5,
        'circle-color': '#bf4d27',
        'circle-stroke-width': 2,
        'circle-stroke-color': '#ffffff',
      },
    },
  ],
  terrain: {
    source: 'terrain-dem',
    exaggeration: state.exaggeration,
  },
  sky: {
    'sky-color': LIGHTING_PRESETS.classic.skyColor,
    'horizon-color': LIGHTING_PRESETS.classic.horizonColor,
    'fog-color': LIGHTING_PRESETS.classic.fogColor,
    'fog-ground-blend': 0.65,
    'horizon-fog-blend': 0.82,
    'sky-horizon-blend': 0.85,
    'atmosphere-blend': 0.85,
  },
};

const map = new maplibregl.Map({
  container: 'map',
  style: initialStyle,
  center: hashCamera ? hashCamera.center : initialPreset.center,
  zoom: hashCamera ? hashCamera.zoom : initialPreset.zoom,
  pitch: hashCamera ? hashCamera.pitch : initialPreset.pitch,
  bearing: hashCamera ? hashCamera.bearing : initialPreset.bearing,
  minZoom: 2,
  maxZoom: 19,
  maxPitch: 82,
  attributionControl: false,
  canvasContextAttributes: {
    antialias: true,
    preserveDrawingBuffer: true,
  },
});

// Mount MapLibre ScaleControl inside custom bottom-left container
const scaleCtrl = new maplibregl.ScaleControl({ maxWidth: 120, unit: 'metric' });
map.addControl(scaleCtrl, 'bottom-left');
const scaleHost = document.getElementById('scale-container');
if (scaleHost && scaleCtrl._container) {
  scaleHost.appendChild(scaleCtrl._container);
}

// 3D Route Probe Marker (synced with elevation chart hover / flyover)
const probeEl = document.createElement('div');
probeEl.className = 'route-probe-marker';
probeEl.innerHTML = '<div class="route-probe-pill">— m</div><div class="route-probe-dot"></div>';
const probePill = probeEl.querySelector('.route-probe-pill');
const routeProbeMarker = new maplibregl.Marker({ element: probeEl, anchor: 'bottom' });
let probeAttached = false;

function showProbeAtPoint(pt) {
  if (!pt) return;
  const eleText = typeof pt.ele === 'number' && Number.isFinite(pt.ele) ? `${Math.round(pt.ele)} m` : '— m';
  probePill.textContent = eleText;
  routeProbeMarker.setLngLat([pt.lng, pt.lat]);
  if (!probeAttached) {
    routeProbeMarker.addTo(map);
    probeAttached = true;
  }
}

function hideProbe() {
  if (probeAttached) {
    routeProbeMarker.remove();
    probeAttached = false;
  }
}

// Search Pin & GPX Waypoints
let searchPinMarker = null;
const gpxWaypointMarkers = [];

function updateGpsAccuracyCircle(lngLat, radiusM) {
  const src = map.getSource('gps-accuracy');
  if (!src) return;
  if (!lngLat || !Number.isFinite(radiusM) || radiusM <= 0) {
    src.setData({ type: 'FeatureCollection', features: [] });
    return;
  }
  const steps = 48;
  const latRad = (lngLat[1] * Math.PI) / 180;
  const dLat = radiusM / 111320;
  const dLng = radiusM / (111320 * Math.max(0.15, Math.cos(latRad)));
  const ring = [];
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * 2 * Math.PI;
    ring.push([lngLat[0] + Math.cos(theta) * dLng, lngLat[1] + Math.sin(theta) * dLat]);
  }
  src.setData({
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {},
        geometry: { type: 'Polygon', coordinates: [ring] },
      },
    ],
  });
}

// Elevation Chart instance
const elevationChart = createElevationChart({
  canvas: document.getElementById('elevation-canvas'),
  hoverReadoutEl: document.getElementById('elevation-hover-readout'),
  onHoverPoint(pt) {
    showProbeAtPoint(pt);
  },
  onLeave() {
    if (!state.isFlyoverActive) {
      hideProbe();
    }
  },
});

function updateRouteGeoJson(coords) {
  const src = map.getSource('active-route');
  if (!src) return;
  if (!coords || coords.length < 2) {
    src.setData({ type: 'FeatureCollection', features: [] });
    return;
  }

  const lineCoords = coords.map((c) => [c[0], c[1]]);
  src.setData({
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: lineCoords },
      },
      {
        type: 'Feature',
        properties: { kind: 'start' },
        geometry: { type: 'Point', coordinates: lineCoords[0] },
      },
      {
        type: 'Feature',
        properties: { kind: 'end' },
        geometry: { type: 'Point', coordinates: lineCoords[lineCoords.length - 1] },
      },
    ],
  });
}

function updateDrawWaypointsGeoJson() {
  const src = map.getSource('draw-waypoints');
  if (!src) return;
  src.setData({
    type: 'FeatureCollection',
    features: state.drawnCoords.map((c, idx) => ({
      type: 'Feature',
      properties: { idx },
      geometry: { type: 'Point', coordinates: [c[0], c[1]] },
    })),
  });
}

function clearRouteProfile() {
  state.activeRouteName = '';
  state.activeRawCoords = [];
  state.activeSampledPoints = [];
  state.activeRouteStats = null;
  updateRouteGeoJson([]);
  hideProbe();
  controls.hideElevationDrawer();
  controls.syncRouteActions(false);
}

function sampleActiveProfile(openDrawer) {
  const effectiveExag = state.terrainEnabled ? state.exaggeration : 0;
  const { points, stats } = densifyAndSampleRoute(state.activeRawCoords, map, effectiveExag, 60);
  state.activeSampledPoints = points;
  state.activeRouteStats = stats;
  controls.syncRouteActions(points.length >= 2);
  controls.showElevationDrawer(state.activeRouteName, stats, openDrawer);
  elevationChart.setData(points, stats);
}

// Retry once after tile loading. Updating the route source here would trigger another idle cycle.
function refreshProfileWhenIdle() {
  const initial = state.activeRouteStats;
  if (!initial || !state.terrainEnabled || state.exaggeration <= 0) return;
  map.once('idle', () => {
    if (state.terrainEnabled && state.exaggeration > 0 && state.activeRouteStats === initial
        && state.activeRawCoords.length >= 2) {
      sampleActiveProfile(false);
    }
  });
}

function recomputeAndDisplayRoute(name, rawCoords, { afterFlight = false } = {}) {
  state.activeRouteName = name;
  state.activeRawCoords = rawCoords;
  updateRouteGeoJson(rawCoords);
  sampleActiveProfile(true);
  if (afterFlight || state.activeRouteStats.hasIncompleteDem) refreshProfileWhenIdle();
}

function fitCameraToCoords(coords) {
  if (!coords || coords.length < 2) return;
  const bounds = new maplibregl.LngLatBounds(
    [coords[0][0], coords[0][1]],
    [coords[0][0], coords[0][1]],
  );
  for (const c of coords) {
    bounds.extend([c[0], c[1]]);
  }
  map.fitBounds(bounds, {
    padding: { top: 96, right: 356, bottom: 205, left: 60 },
    pitch: 58,
    duration: 1350,
    maxZoom: 14.5,
  });
}

function stopOrbit() {
  if (!state.isOrbiting) return;
  state.isOrbiting = false;
  if (state.orbitRafId) cancelAnimationFrame(state.orbitRafId);
  state.orbitRafId = null;
  controls.syncOrbitButton(false);
}

function stopFlyover() {
  if (!state.isFlyoverActive) return;
  state.isFlyoverActive = false;
  if (state.flyoverRafId) cancelAnimationFrame(state.flyoverRafId);
  state.flyoverRafId = null;
  controls.syncFlyoverButton(false, state.activeSampledPoints.length >= 2);
  elevationChart.setFlyoverIndex(-1);
  hideProbe();
}

function stopFlightMode() {
  if (!state.isFlightMode) return;
  state.isFlightMode = false;
  if (state.flightRafId) cancelAnimationFrame(state.flightRafId);
  state.flightRafId = null;
  controls.syncFlightMode(false);
}

function stopActiveAnimations() {
  stopOrbit();
  stopFlyover();
  stopFlightMode();
}

function updateTelemetryAt(lngLat) {
  state.lastPointerLngLat = lngLat;
  const exag = state.terrainEnabled ? state.exaggeration : 0;
  const ele = exag > 0 ? getTrueElevation(map, lngLat, exag) : null;
  const slope = exag > 0 ? estimateSlopeDegrees(map, lngLat, exag) : null;
  controls.updateTelemetry({
    elevationM: ele,
    slopeDeg: slope,
    coordsText: formatCoords(lngLat, state.coordFormat),
  });
}

let vectorInitialized = false;
let vectorInitPromise = null;
let vectorLayersMod = null;

async function ensureVectorInitialized() {
  if (vectorInitialized) return vectorLayersMod;
  if (vectorInitPromise) return vectorInitPromise;

  vectorInitPromise = (async () => {
    const mod = await import('./data/otmVectorLayers.js');
    vectorLayersMod = mod;

    const contourDemSource = new mlcontour.DemSource({
      url: MAPTERHORN_DEM_URL,
      encoding: 'terrarium',
      maxzoom: 15,
      sparse: true,
      worker: true,
      cacheSize: 100,
      timeoutMs: 10000,
    });
    contourDemSource.setupMaplibre(maplibregl);

    map.setGlyphs('https://fonts.undpgeohub.org/fonts/{fontstack}/{range}.pbf');
    map.setSprite('https://opentopomap.org/vector/otm_sprite');

    map.addSource('opentopomap-vector', {
      type: 'vector',
      tiles: ['https://opentopomap.org/otm/{z}/{x}/{y}.pbf'],
      maxzoom: 14,
    });

    map.addSource('contour-source', {
      type: 'vector',
      tiles: [
        contourDemSource.contourProtocolUrl({
          multiplier: 1,
          thresholds: {
            11: [100, 500],
            12: [50, 250],
            13: [25, 100],
            14: [20, 100],
            15: [10, 50],
          },
          contourLayer: 'contours',
          elevationKey: 'ele',
          levelKey: 'level',
          extent: 4096,
          buffer: 1,
        }),
      ],
      maxzoom: 15,
    });

    for (const layer of mod.OTM_VECTOR_GROUND_LAYERS) {
      map.addLayer(layer, 'satellite-layer');
    }
    const overlayBefore = map.getLayer('slope-layer') ? 'slope-layer' : 'route-casing';
    for (const layer of mod.OTM_VECTOR_OVERLAY_LAYERS) {
      map.addLayer(layer, overlayBefore);
    }

    vectorInitialized = true;
    return mod;
  })();

  return vectorInitPromise;
}

const appApi = {
  showToast,

  flyToPreset(presetId) {
    const preset = ALPINE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    stopActiveAnimations();
    controls.setActivePresetChip(preset.id);

    map.flyTo({
      center: preset.center,
      zoom: preset.zoom,
      pitch: state.terrainEnabled ? preset.pitch : 0,
      bearing: preset.bearing,
      duration: 1400,
      essential: true,
    });

    map.once('moveend', () => updateTelemetryAt(preset.peakLngLat));
  },

  flyToLocation({ name, lngLat, zoom = 13.2, pitch = 62, elevationHint }) {
    stopActiveAnimations();

    if (searchPinMarker) {
      searchPinMarker.remove();
      searchPinMarker = null;
    }

    const matchingPreset = ALPINE_PRESETS.find(
      (preset) => haversineMeters(lngLat, preset.peakLngLat) < 500,
    );
    controls.setActivePresetChip(matchingPreset ? matchingPreset.id : null);

    if (!matchingPreset) {
      const pinEl = document.createElement('div');
      pinEl.className = 'peak-marker-btn';
      const tri = document.createElement('span');
      tri.className = 'peak-marker-tri';
      const lbl = document.createElement('span');
      lbl.textContent = name;
      pinEl.append(tri, lbl);
      if (elevationHint) {
        const eleSpan = document.createElement('span');
        eleSpan.className = 'peak-marker-ele';
        eleSpan.textContent = elevationHint;
        pinEl.appendChild(eleSpan);
      }

      searchPinMarker = new maplibregl.Marker({ element: pinEl, anchor: 'bottom' })
        .setLngLat(lngLat)
        .addTo(map);
    }

    updateTelemetryAt(lngLat);

    map.flyTo({
      center: lngLat,
      zoom,
      pitch: state.terrainEnabled ? pitch : 0,
      duration: 1400,
      essential: true,
    });

    map.once('idle', () => updateTelemetryAt(lngLat));
  },

  applyBasemapState() {
    controls.syncBasemapUI({
      renderMode: state.renderMode,
      baseLayer: state.baseLayer,
      overlaysVisible: state.overlaysVisible,
    });

    if (!map.getLayer('satellite-layer')) {
      map.once('style.load', () => this.applyBasemapState());
      return;
    }

    const vis = (layerId, visible) => {
      if (map.getLayer(layerId)) {
        map.setLayoutProperty(layerId, 'visibility', visible ? 'visible' : 'none');
      }
    };
    const setGroupVis = (ids, visible) => {
      if (!vectorInitialized || !ids) return;
      for (const id of ids) vis(id, visible);
    };

    const isVector = state.renderMode === 'vector';

    vis('satellite-layer', state.baseLayer === 'satellite');
    vis('osm-layer', state.baseLayer === 'osm');

    if (!isVector) {
      if (vectorLayersMod) {
        setGroupVis(vectorLayersMod.OTM_VECTOR_GROUND_LAYER_IDS, false);
        setGroupVis(vectorLayersMod.OTM_VECTOR_OVERLAY_LAYER_IDS, false);
      }

      if (state.baseLayer === 'topo') {
        vis('otm-layer', true);
        map.setPaintProperty('otm-layer', 'raster-opacity', 1);
      } else {
        vis('otm-layer', state.overlaysVisible);
        map.setPaintProperty('otm-layer', 'raster-opacity', state.topoOpacity);
      }
    } else {
      vis('otm-layer', false);
      if (!vectorInitialized) {
        ensureVectorInitialized()
          .then(() => {
            if (state.renderMode === 'vector') {
              this.applyBasemapState();
            }
          })
          .catch(() => {
            showToast('Vektorkarten-Daten konnten nicht geladen werden.', true);
          });
        return;
      }
      setGroupVis(vectorLayersMod.OTM_VECTOR_GROUND_LAYER_IDS, state.baseLayer === 'topo');
      setGroupVis(vectorLayersMod.OTM_VECTOR_OVERLAY_LAYER_IDS, state.overlaysVisible);
      this.setVectorLanguage(state.vectorLang);
    }
  },

  setRenderMode(renderMode) {
    state.renderMode = renderMode;
    this.applyBasemapState();
  },

  setBaseLayer(baseLayer) {
    state.baseLayer = baseLayer;
    this.applyBasemapState();
  },

  setOverlaysVisible(visible) {
    state.overlaysVisible = visible;
    this.applyBasemapState();
  },

  setSlopeOverlayVisible(visible) {
    state.slopeVisible = visible;
    if (map.getLayer('slope-layer')) {
      map.setLayoutProperty('slope-layer', 'visibility', visible ? 'visible' : 'none');
      map.setPaintProperty('slope-layer', 'raster-opacity', state.slopeOpacity);
    }
  },

  setSlopeOverlayOpacity(opacity) {
    state.slopeOpacity = opacity;
    if (map.getLayer('slope-layer')) {
      map.setPaintProperty('slope-layer', 'raster-opacity', opacity);
    }
  },

  setVectorLanguage(lang) {
    state.vectorLang = lang;
    if (!vectorLayersMod) return;
    for (const { id, defaultTextField } of vectorLayersMod.OTM_VECTOR_TRANSLATABLE_LAYERS) {
      if (!map.getLayer(id)) continue;
      if (lang === 'nn') {
        map.setLayoutProperty(id, 'text-field', defaultTextField);
      } else {
        map.setLayoutProperty(id, 'text-field', ['coalesce', ['get', `name:${lang}`], ['get', 'name']]);
      }
    }
  },

  setTopoOpacity(opacity) {
    state.topoOpacity = opacity;
    const isHybrid = state.baseLayer === 'satellite' || state.baseLayer === 'osm';
    if (state.renderMode === 'raster' && isHybrid && state.overlaysVisible && map.getLayer('otm-layer')) {
      map.setPaintProperty('otm-layer', 'raster-opacity', opacity);
    }
  },

  setExaggeration(val) {
    state.exaggeration = val;
    if (state.terrainEnabled) {
      map.setTerrain({ source: 'terrain-dem', exaggeration: val });
    }
    updateTelemetryAt(state.lastPointerLngLat);
  },

  toggleTerrain3D() {
    state.terrainEnabled = !state.terrainEnabled;
    if (state.terrainEnabled) {
      map.setTerrain({ source: 'terrain-dem', exaggeration: state.exaggeration });
      if (state.activeRouteStats?.hasIncompleteDem) refreshProfileWhenIdle();
      if (map.getPitch() < 20) {
        map.easeTo({ pitch: 60, duration: 550 });
      }
    } else {
      map.setTerrain(null);
      map.easeTo({ pitch: 0, duration: 550 });
    }
    controls.syncTerrainButtons(state.terrainEnabled);
  },

  toggleGlobeProjection() {
    state.globeEnabled = !state.globeEnabled;
    map.setProjection({ type: state.globeEnabled ? 'globe' : 'mercator' });
    controls.syncGlobeButton(state.globeEnabled);
    if (state.globeEnabled && map.getZoom() > 6) {
      map.flyTo({ zoom: 4.5, pitch: 25, duration: 1100 });
    }
  },

  applyLightingPreset(presetId) {
    const p = LIGHTING_PRESETS[presetId];
    if (!p) return;
    state.lightingId = presetId;
    state.sunAzimuth = p.azimuth;
    state.sunAltitude = p.altitude;

    if (map.getLayer('terrain-hillshade')) {
      map.setPaintProperty('terrain-hillshade', 'hillshade-illumination-direction', p.azimuth);
      map.setPaintProperty('terrain-hillshade', 'hillshade-illumination-altitude', p.altitude);
      map.setPaintProperty('terrain-hillshade', 'hillshade-highlight-color', p.highlightColor);
      map.setPaintProperty('terrain-hillshade', 'hillshade-shadow-color', p.shadowColor);
      map.setPaintProperty('terrain-hillshade', 'hillshade-accent-color', p.accentColor);
    }

    map.setSky({
      'sky-color': p.skyColor,
      'horizon-color': p.horizonColor,
      'fog-color': p.fogColor,
      'fog-ground-blend': 0.65,
      'horizon-fog-blend': 0.82,
      'sky-horizon-blend': 0.85,
      'atmosphere-blend': 0.85,
    });
  },

  setSunDirection(deg) {
    state.sunAzimuth = deg;
    if (map.getLayer('terrain-hillshade')) {
      map.setPaintProperty('terrain-hillshade', 'hillshade-illumination-direction', deg);
    }
  },

  setSunAltitude(deg) {
    state.sunAltitude = deg;
    if (map.getLayer('terrain-hillshade')) {
      map.setPaintProperty('terrain-hillshade', 'hillshade-illumination-altitude', deg);
    }
  },

  setHillshadeIntensity(val) {
    state.hillshadeIntensity = val;
    if (map.getLayer('terrain-hillshade')) {
      map.setPaintProperty('terrain-hillshade', 'hillshade-exaggeration', val);
    }
  },

  applySunDateTime(date) {
    const center = map.getCenter();
    const { azimuth, altitude } = computeSunPosition(date, center.lat, center.lng);
    const clampedAlt = Math.max(2, Math.min(88, altitude));
    state.sunAzimuth = azimuth;
    state.sunAltitude = clampedAlt;
    const p = paletteForSunAltitude(altitude);

    if (map.getLayer('terrain-hillshade')) {
      map.setPaintProperty('terrain-hillshade', 'hillshade-illumination-direction', azimuth);
      map.setPaintProperty('terrain-hillshade', 'hillshade-illumination-altitude', clampedAlt);
      map.setPaintProperty('terrain-hillshade', 'hillshade-highlight-color', p.highlightColor);
      map.setPaintProperty('terrain-hillshade', 'hillshade-shadow-color', p.shadowColor);
      map.setPaintProperty('terrain-hillshade', 'hillshade-accent-color', p.accentColor);
    }

    map.setSky({
      'sky-color': p.skyColor,
      'horizon-color': p.horizonColor,
      'fog-color': p.fogColor,
      'fog-ground-blend': 0.65,
      'horizon-fog-blend': 0.82,
      'sky-horizon-blend': 0.85,
      'atmosphere-blend': 0.85,
    });

    return { azimuth, altitude };
  },

  loadSampleTour(tourId) {
    const tour = SAMPLE_TOURS[tourId];
    if (!tour) return;
    stopActiveAnimations();
    if (state.isDrawing) {
      state.isDrawing = false;
      document.querySelector('.map-stage').classList.remove('is-drawing');
      controls.syncDrawMode(false, 0);
    }

    controls.setActivePresetChip(tourId === 'zugspitze' || tourId === 'watzmann' || tourId === 'matterhorn' ? tourId : null);

    map.flyTo({
      center: tour.camera.center,
      zoom: tour.camera.zoom,
      pitch: state.terrainEnabled ? tour.camera.pitch : 0,
      bearing: tour.camera.bearing,
      duration: 1200,
    });

    recomputeAndDisplayRoute(tour.name, tour.coordinates, { afterFlight: true });
  },

  toggleDrawMode() {
    stopActiveAnimations();
    state.isDrawing = !state.isDrawing;
    document.querySelector('.map-stage').classList.toggle('is-drawing', state.isDrawing);

    if (state.isDrawing) {
      state.drawnCoords = [];
      updateDrawWaypointsGeoJson();
      controls.syncDrawMode(true, 0);
      showToast('Klicke mindestens 2 Punkte auf die Karte, um ein Höhenprofil zu erstellen.');
    } else {
      this.finishDrawMode();
    }
  },

  undoDrawPoint() {
    if (!state.isDrawing || state.drawnCoords.length === 0) return;
    state.drawnCoords.pop();
    updateDrawWaypointsGeoJson();
    controls.syncDrawMode(true, state.drawnCoords.length);
    if (state.drawnCoords.length >= 2) {
      recomputeAndDisplayRoute('Gezeichnete Route', state.drawnCoords);
    } else {
      clearRouteProfile();
    }
  },

  finishDrawMode() {
    state.isDrawing = false;
    document.querySelector('.map-stage').classList.remove('is-drawing');
    controls.syncDrawMode(false, state.drawnCoords.length);
    updateDrawWaypointsGeoJson();

    if (state.drawnCoords.length >= 2) {
      recomputeAndDisplayRoute('Eigene Geländeroute', [...state.drawnCoords]);
    }
  },

  importGpx(xmlText, fallbackName) {
    stopActiveAnimations();
    const { title, coordinates, waypoints } = parseGpxText(xmlText, fallbackName);
    this.clearGpxWaypoints();
    if (Array.isArray(waypoints) && waypoints.length > 0) {
      for (const wpt of waypoints) {
        const el = document.createElement('div');
        el.className = 'gpx-wpt-marker';
        el.title = [wpt.name, wpt.ele !== null ? `${Math.round(wpt.ele)} m` : '', wpt.desc].filter(Boolean).join(' · ') || 'Wegpunkt';
        const marker = new maplibregl.Marker({ element: el }).setLngLat([wpt.lng, wpt.lat]).addTo(map);
        gpxWaypointMarkers.push(marker);
      }
    }
    fitCameraToCoords(coordinates);
    recomputeAndDisplayRoute(title, coordinates);
    const wptNote = waypoints?.length ? ` (${waypoints.length} Wegpunkte)` : '';
    showToast(`GPX geladen: ${title}${wptNote}`);
  },

  clearGpxWaypoints() {
    for (const m of gpxWaypointMarkers) m.remove();
    gpxWaypointMarkers.length = 0;
  },

  exportActiveRoute() {
    if (state.activeSampledPoints.length < 2) return;
    exportToGpx(state.activeRouteName, state.activeSampledPoints);
    showToast('Route als GPX-Datei exportiert.');
  },

  clearActiveRoute() {
    stopFlyover();
    this.clearGpxWaypoints();
    state.drawnCoords = [];
    clearRouteProfile();
    updateDrawWaypointsGeoJson();
    controls.syncDrawMode(false, 0);
  },

  toggleOrbit() {
    if (state.isOrbiting) {
      stopOrbit();
      return;
    }
    stopFlyover();
    state.isOrbiting = true;
    state.orbitLastTs = performance.now();
    controls.syncOrbitButton(true);

    const step = (now) => {
      if (!state.isOrbiting) return;
      const dt = Math.min(0.1, (now - state.orbitLastTs) / 1000);
      state.orbitLastTs = now;
      map.setBearing((map.getBearing() + dt * 9) % 360);
      state.orbitRafId = requestAnimationFrame(step);
    };
    state.orbitRafId = requestAnimationFrame(step);
  },

  stopFlightMode() {
    stopFlightMode();
  },

  toggleFlightMode() {
    if (state.isFlightMode) {
      stopFlightMode();
      return;
    }
    stopOrbit();
    stopFlyover();
    state.isFlightMode = true;
    state.flightLastTs = performance.now();
    controls.syncFlightMode(true);

    if (map.getPitch() < 65) {
      map.easeTo({ pitch: 65, duration: 400 });
    }

    const pressedKeys = new Set();
    const onKeyDown = (e) => {
      if (!state.isFlightMode) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') {
        stopFlightMode();
        return;
      }
      const key = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'q', 'e', 'c', ' ', 'shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
        pressedKeys.add(key);
        if (key === ' ' || key.startsWith('arrow')) e.preventDefault();
      }
    };
    const onKeyUp = (e) => {
      pressedKeys.delete(e.key.toLowerCase());
    };
    const cleanupListeners = () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', cleanupListeners);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', cleanupListeners);

    const step = (now) => {
      if (!state.isFlightMode) {
        cleanupListeners();
        return;
      }
      const dt = Math.min(0.1, (now - state.flightLastTs) / 1000);
      state.flightLastTs = now;

      const forward = (pressedKeys.has('w') || pressedKeys.has('arrowup') ? 1 : 0) -
        (pressedKeys.has('s') || pressedKeys.has('arrowdown') ? 1 : 0);
      const turn = (pressedKeys.has('d') || pressedKeys.has('arrowright') ? 1 : 0) -
        (pressedKeys.has('a') || pressedKeys.has('arrowleft') ? 1 : 0);
      const climb = (pressedKeys.has('q') || pressedKeys.has(' ') ? 1 : 0) -
        (pressedKeys.has('e') || pressedKeys.has('c') ? 1 : 0);
      const boost = pressedKeys.has('shift') ? 2.5 : 1;

      if (forward !== 0 || turn !== 0 || climb !== 0) {
        const center = map.getCenter();
        let bearing = map.getBearing() + turn * 55 * dt;
        const zoom = Math.max(4, Math.min(17.5, map.getZoom() - climb * 0.9 * dt));
        const metersPerSec = 180 * Math.pow(2, 13 - zoom) * boost;
        const dist = forward * metersPerSec * dt;

        const rad = (bearing * Math.PI) / 180;
        const dLat = (dist * Math.cos(rad)) / 111320;
        const dLng = (dist * Math.sin(rad)) / (111320 * Math.max(0.15, Math.cos((center.lat * Math.PI) / 180)));

        map.jumpTo({
          center: [center.lng + dLng, Math.max(-85, Math.min(85, center.lat + dLat))],
          bearing,
          zoom,
        });
      }

      state.flightRafId = requestAnimationFrame(step);
    };
    state.flightRafId = requestAnimationFrame(step);
  },

  setGpsFollow(follow) {
    state.gpsFollow = follow;
    controls.syncGpsState(state.isGpsTracking, state.gpsFollow);
  },

  toggleGpsLocation() {
    if (state.isGpsTracking) {
      if (state.gpsWatchId !== null) {
        navigator.geolocation.clearWatch(state.gpsWatchId);
        state.gpsWatchId = null;
      }
      if (state.gpsMarker) {
        state.gpsMarker.remove();
        state.gpsMarker = null;
      }
      updateGpsAccuracyCircle(null, 0);
      state.isGpsTracking = false;
      controls.syncGpsState(false, state.gpsFollow);
      showToast('GPS-Ortung beendet');
      return;
    }

    if (!('geolocation' in navigator)) {
      showToast('GPS wird von diesem Browser nicht unterstützt.', true);
      return;
    }

    state.isGpsTracking = true;
    state.gpsFollow = true;
    controls.syncGpsState(true, true);
    let firstFix = true;

    state.gpsWatchId = navigator.geolocation.watchPosition(
      (pos) => {
        const lngLat = [pos.coords.longitude, pos.coords.latitude];
        const accuracyM = Number.isFinite(pos.coords.accuracy) ? Math.min(2000, pos.coords.accuracy) : 0;

        if (!state.gpsMarker) {
          const el = document.createElement('div');
          el.className = 'gps-user-marker';
          el.title = 'Meine GPS-Position';
          state.gpsMarker = new maplibregl.Marker({ element: el }).setLngLat(lngLat).addTo(map);
        } else {
          state.gpsMarker.setLngLat(lngLat);
        }
        updateGpsAccuracyCircle(lngLat, accuracyM);

        if (firstFix) {
          firstFix = false;
          map.flyTo({
            center: lngLat,
            zoom: Math.max(map.getZoom(), 14.5),
            pitch: 55,
            duration: 1200,
            essential: true,
          });
          showToast(accuracyM ? `GPS-Position gefunden (±${Math.round(accuracyM)} m)` : 'GPS-Position gefunden');
        } else if (state.gpsFollow) {
          map.easeTo({ center: lngLat, duration: 600 });
        }
      },
      () => {
        if (state.gpsWatchId !== null) {
          navigator.geolocation.clearWatch(state.gpsWatchId);
          state.gpsWatchId = null;
        }
        updateGpsAccuracyCircle(null, 0);
        state.isGpsTracking = false;
        controls.syncGpsState(false, state.gpsFollow);
        showToast('GPS-Position konnte nicht ermittelt werden.', true);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
    );
  },

  toggleRouteFlyover() {
    if (state.isFlyoverActive) {
      stopFlyover();
      return;
    }
    const pts = state.activeSampledPoints;
    if (pts.length < 2) return;

    stopOrbit();
    state.isFlyoverActive = true;
    controls.syncFlyoverButton(true, true);

    const durationMs = Math.min(28000, Math.max(9000, pts.length * 95));
    const startTs = performance.now();

    const step = (now) => {
      if (!state.isFlyoverActive) return;
      const progress = Math.min(1, (now - startTs) / durationMs);
      const exactIdx = progress * (pts.length - 1);
      const idx = Math.floor(exactIdx);
      const nextIdx = Math.min(pts.length - 1, idx + 1);
      const frac = exactIdx - idx;

      const a = pts[idx];
      const b = pts[nextIdx];
      const lng = a.lng + (b.lng - a.lng) * frac;
      const lat = a.lat + (b.lat - a.lat) * frac;
      const lookIdx = Math.min(pts.length - 1, idx + 4);
      const bearing = computeBearing([lng, lat], [pts[lookIdx].lng, pts[lookIdx].lat]);

      map.jumpTo({
        center: [lng, lat],
        zoom: 13.7,
        pitch: 66,
        bearing,
      });

      const currentPt = {
        ...a,
        lng,
        lat,
        ele:
          typeof a.ele === 'number' && typeof b.ele === 'number'
            ? a.ele + (b.ele - a.ele) * frac
            : a.ele,
      };
      showProbeAtPoint(currentPt);
      elevationChart.setFlyoverIndex(idx);

      if (progress < 1) {
        state.flyoverRafId = requestAnimationFrame(step);
      } else {
        stopFlyover();
      }
    };

    state.flyoverRafId = requestAnimationFrame(step);
  },

  captureScreenshot() {
    try {
      const dataUrl = map.getCanvas().toDataURL('image/png');
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = 'opentopomap-3d-ansicht.png';
      document.body.appendChild(link);
      link.click();
      link.remove();
      showToast('3D-Ansicht als PNG gespeichert.');
    } catch {
      showToast('PNG-Export konnte nicht erstellt werden.', true);
    }
  },

  resetNorth() {
    stopActiveAnimations();
    map.easeTo({ bearing: 0, duration: 500 });
  },

  resetNorthAndPitch() {
    stopActiveAnimations();
    map.easeTo({ bearing: 0, pitch: 0, duration: 600 });
  },

  zoomIn() {
    map.zoomIn({ duration: 300 });
  },

  zoomOut() {
    map.zoomOut({ duration: 300 });
  },

  toggleQuickPitch() {
    const isSteep = map.getPitch() > 18;
    map.easeTo({ pitch: isSteep ? 0 : 62, duration: 500 });
  },

  toggleCoordFormat() {
    state.coordFormat = state.coordFormat === 'decimal' ? 'dms' : 'decimal';
    controls.updateTelemetry({
      coordsText: formatCoords(state.lastPointerLngLat, state.coordFormat),
    });
  },
};

const controls = setupControls(appApi);
controls.setActivePresetChip(hashCamera ? null : initialPreset.id);
controls.syncBasemapUI({
  renderMode: state.renderMode,
  baseLayer: state.baseLayer,
  overlaysVisible: state.overlaysVisible,
});

function syncViewportHeight() {
  const vv = window.visualViewport;
  const activeTag = document.activeElement?.tagName;
  const isInputFocused = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';
  const isPinchZoomed = vv && Math.abs(vv.scale - 1) >= 0.02;

  if (isInputFocused || isPinchZoomed) {
    return;
  }

  const height = vv ? Math.min(window.innerHeight, vv.height) : window.innerHeight;
  const offsetTop = vv ? Math.max(0, Math.round(vv.offsetTop)) : 0;

  document.documentElement.style.setProperty('--app-height', `${Math.round(height)}px`);
  document.documentElement.style.setProperty('--app-offset-top', `${offsetTop}px`);

  if (typeof map.resize === 'function') {
    map.resize();
  }
}

syncViewportHeight();
window.addEventListener('resize', syncViewportHeight, { passive: true });
window.visualViewport?.addEventListener('resize', syncViewportHeight, { passive: true });
window.visualViewport?.addEventListener('scroll', syncViewportHeight, { passive: true });

// Stop orbit/flyover (and pause GPS follow) immediately on manual pointer or wheel interaction
const mapCanvasContainer = map.getCanvasContainer();
['mousedown', 'touchstart', 'wheel'].forEach((evtName) => {
  mapCanvasContainer.addEventListener(
    evtName,
    () => {
      stopActiveAnimations();
      if (state.isGpsTracking && state.gpsFollow) {
        state.gpsFollow = false;
        controls.syncGpsState(true, false);
      }
    },
    { passive: true },
  );
});

// Drag & Drop GPX files directly onto the 3D map
mapCanvasContainer.addEventListener('dragover', (e) => {
  e.preventDefault();
});
mapCanvasContainer.addEventListener('drop', async (e) => {
  e.preventDefault();
  const file = e.dataTransfer?.files?.[0];
  if (!file) return;
  if (!file.name.toLowerCase().endsWith('.gpx') && !file.type.includes('xml') && !file.type.includes('gpx')) {
    showToast('Bitte eine .gpx-Datei auf die Karte ziehen.', true);
    return;
  }
  try {
    const text = await file.text();
    appApi.importGpx(text, file.name.replace(/\.gpx$/i, ''));
  } catch (err) {
    showToast(err?.message || 'GPX-Datei konnte nicht gelesen werden.', true);
  }
});

let veilHidden = false;
let styleInitialized = false;
let hasPointerMoved = false;

function hideLoadingVeil() {
  if (veilHidden) return;
  veilHidden = true;
  const loadingVeil = document.getElementById('map-loading-veil');
  if (loadingVeil) {
    loadingVeil.classList.add('is-hidden');
  }
}

function onStyleReady() {
  if (styleInitialized) return;
  styleInitialized = true;

  if (state.renderMode !== 'raster' || state.baseLayer !== 'topo' || !state.overlaysVisible) {
    appApi.applyBasemapState();
  }

  controls.updateCompassAndPitch(map.getBearing(), map.getPitch());
  setTimeout(hideLoadingVeil, 4500);
}

if (map.isStyleLoaded()) {
  onStyleReady();
} else {
  map.once('style.load', onStyleReady);
}

map.on('sourcedata', (e) => {
  if (e.sourceId === 'terrain-dem' && (e.isSourceLoaded || e.tile?.state === 'loaded')) {
    hideLoadingVeil();
    if (!hasPointerMoved) {
      updateTelemetryAt(map.getCenter());
    }
  }
});

map.once('load', () => {
  hideLoadingVeil();
  if (!hasPointerMoved) {
    updateTelemetryAt(map.getCenter());
  }
});

map.once('idle', () => {
  hideLoadingVeil();
  if (!hasPointerMoved) {
    updateTelemetryAt(map.getCenter());
  }
});

// Live Telemetry on Pointer Move
let lastMoveTs = 0;
map.on('mousemove', (e) => {
  hasPointerMoved = true;
  const now = performance.now();
  if (now - lastMoveTs < 45) return;
  lastMoveTs = now;
  updateTelemetryAt(e.lngLat);
});

// Click to Add Waypoint during Route Drawing
map.on('click', (e) => {
  if (!state.isDrawing) return;
  state.drawnCoords.push([e.lngLat.lng, e.lngLat.lat]);
  updateDrawWaypointsGeoJson();
  controls.syncDrawMode(true, state.drawnCoords.length);

  if (state.drawnCoords.length >= 2) {
    recomputeAndDisplayRoute('Eigene Geländeroute', [...state.drawnCoords]);
  }
});

map.on('rotate', () => {
  controls.updateCompassAndPitch(map.getBearing(), map.getPitch());
});

map.on('pitch', () => {
  controls.updateCompassAndPitch(map.getBearing(), map.getPitch());
});

// Sync Camera State to URL Hash
let hashTimer = null;
map.on('moveend', () => {
  controls.updateCompassAndPitch(map.getBearing(), map.getPitch());
  if (hashTimer) clearTimeout(hashTimer);
  hashTimer = setTimeout(() => {
    const c = map.getCenter();
    const z = map.getZoom().toFixed(2);
    const lat = c.lat.toFixed(4);
    const lng = c.lng.toFixed(4);
    const b = Math.round(map.getBearing());
    const p = Math.round(map.getPitch());
    window.history.replaceState(null, '', `#${z}/${lat}/${lng}/${b}/${p}`);
  }, 220);
});

map.on('error', (e) => {
  // Ignore transient aborted tile fetches while panning quickly
  const msg = e?.error?.message || '';
  if (msg && !msg.toLowerCase().includes('abort')) {
    console.warn('[OpenTopoMap 3D]', msg);
  }
});
}

setupAutoUpdater(showToast);
setupPrivacyAndConsent({
  onConsentGranted: startMapApp,
});

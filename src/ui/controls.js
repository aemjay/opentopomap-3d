import { ALPINE_PRESETS } from '../data/presets.js';
import { LIGHTING_PRESETS } from '../data/sampleTours.js';
import { formatDuration } from '../utils/geo.js';
import { formatTimeMinutes } from '../utils/solar.js';

export function setupControls(app) {
  const els = {
    presetBar: document.getElementById('preset-bar'),
    searchInput: document.getElementById('search-input'),
    searchClearBtn: document.getElementById('search-clear-btn'),
    searchResults: document.getElementById('search-results'),

    hudThemeBtn: document.getElementById('hud-theme-btn'),
    studioToggleBtn: document.getElementById('studio-toggle-btn'),
    studioCloseBtn: document.getElementById('studio-close-btn'),
    studioPanel: document.getElementById('studio-panel'),

    modeRasterBtn: document.getElementById('mode-raster-btn'),
    modeVectorBtn: document.getElementById('mode-vector-btn'),
    basemapSelect: document.getElementById('basemap-select'),
    overlaysToggle: document.getElementById('overlays-toggle'),
    topoOpacityRow: document.getElementById('topo-opacity-row'),
    topoOpacitySlider: document.getElementById('topo-opacity-slider'),
    topoOpacityValue: document.getElementById('topo-opacity-value'),
    vectorOptionsRow: document.getElementById('vector-options-row'),
    vectorLangSelect: document.getElementById('vector-lang-select'),
    slopeOverlayToggle: document.getElementById('slope-overlay-toggle'),
    slopeOptionsRow: document.getElementById('slope-options-row'),
    slopeOpacitySlider: document.getElementById('slope-opacity-slider'),
    slopeOpacityValue: document.getElementById('slope-opacity-value'),
    mapAttribution: document.getElementById('map-attribution'),

    exaggerationSlider: document.getElementById('exaggeration-slider'),
    exaggerationValue: document.getElementById('exaggeration-value'),
    toggle2d3dBtn: document.getElementById('toggle-2d-3d-btn'),
    toggleGlobeBtn: document.getElementById('toggle-globe-btn'),

    sunPresetGroup: document.getElementById('sun-preset-group'),
    sunDateInput: document.getElementById('sun-date-input'),
    sunTimeSlider: document.getElementById('sun-time-slider'),
    sunTimeValue: document.getElementById('sun-time-value'),
    sunAzimuthSlider: document.getElementById('sun-azimuth-slider'),
    sunAzimuthValue: document.getElementById('sun-azimuth-value'),
    sunAltitudeSlider: document.getElementById('sun-altitude-slider'),
    sunAltitudeValue: document.getElementById('sun-altitude-value'),
    hillshadeSlider: document.getElementById('hillshade-intensity-slider'),
    hillshadeValue: document.getElementById('hillshade-intensity-value'),

    tourSelect: document.getElementById('tour-select'),
    drawRouteBtn: document.getElementById('draw-route-btn'),
    flyRouteBtn: document.getElementById('fly-route-btn'),
    gpxUploadInput: document.getElementById('gpx-upload-input'),
    gpxExportBtn: document.getElementById('gpx-export-btn'),
    clearRouteBtn: document.getElementById('clear-route-btn'),

    orbitBtn: document.getElementById('orbit-btn'),
    screenshotBtn: document.getElementById('screenshot-btn'),
    flightModeBtn: document.getElementById('flight-mode-btn'),
    gpsLocateBtn: document.getElementById('gps-locate-btn'),
    gpsFollowRow: document.getElementById('gps-follow-row'),
    gpsFollowToggle: document.getElementById('gps-follow-toggle'),

    drawBanner: document.getElementById('draw-mode-banner'),
    drawPointCount: document.getElementById('draw-point-count'),
    drawUndoBtn: document.getElementById('draw-undo-btn'),
    drawFinishBtn: document.getElementById('draw-finish-btn'),
    flightBanner: document.getElementById('flight-mode-banner'),
    flightExitBtn: document.getElementById('flight-exit-btn'),

    compassResetBtn: document.getElementById('compass-reset-btn'),
    compassNeedle: document.getElementById('compass-needle'),
    zoomInBtn: document.getElementById('zoom-in-btn'),
    zoomOutBtn: document.getElementById('zoom-out-btn'),
    pitchToggleBtn: document.getElementById('pitch-toggle-btn'),

    hudElevation: document.getElementById('hud-elevation'),
    hudSlope: document.getElementById('hud-slope'),
    hudCoords: document.getElementById('hud-coords'),
    hudCoordsBtn: document.getElementById('hud-coords-btn'),

    elevationDrawer: document.getElementById('elevation-drawer'),
    elevationTitle: document.getElementById('elevation-title'),
    statDistance: document.getElementById('stat-distance'),
    statAscent: document.getElementById('stat-ascent'),
    statDescent: document.getElementById('stat-descent'),
    statMaxEle: document.getElementById('stat-max-ele'),
    statMinEle: document.getElementById('stat-min-ele'),
    statDuration: document.getElementById('stat-duration'),
    elevationMinimizeBtn: document.getElementById('elevation-minimize-btn'),
    elevationCloseBtn: document.getElementById('elevation-close-btn'),
  };

  // Populate Alpine Presets
  const presetButtons = new Map();
  for (const preset of ALPINE_PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'preset-chip';
    btn.dataset.presetId = preset.id;
    btn.title = `${preset.name} (${preset.region})`;

    const nameSpan = document.createElement('span');
    nameSpan.textContent = preset.name;
    const eleSpan = document.createElement('span');
    eleSpan.className = 'preset-chip-ele';
    eleSpan.textContent = preset.elevationLabel;

    btn.append(nameSpan, eleSpan);
    btn.addEventListener('click', () => {
      app.flyToPreset(preset.id);
    });
    els.presetBar.appendChild(btn);
    presetButtons.set(preset.id, btn);
  }

  function setActivePresetChip(id) {
    for (const [presetId, btn] of presetButtons.entries()) {
      btn.classList.toggle('is-active', presetId === id);
    }
  }

  // Collapse Studio by default on narrow viewports
  let studioOpen = window.innerWidth > 640;
  function syncStudioOpenState() {
    els.studioPanel.classList.toggle('is-collapsed', !studioOpen);
    document.body.classList.toggle('is-studio-collapsed', !studioOpen);
    els.studioToggleBtn.setAttribute('aria-expanded', String(studioOpen));
  }
  syncStudioOpenState();

  els.studioToggleBtn.addEventListener('click', () => {
    studioOpen = !studioOpen;
    syncStudioOpenState();
  });

  els.studioCloseBtn.addEventListener('click', () => {
    studioOpen = false;
    syncStudioOpenState();
  });

  // HUD Light/Dark Theme Switch
  els.hudThemeBtn.addEventListener('click', () => {
    const root = document.documentElement;
    const next = root.getAttribute('data-hud-theme') === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-hud-theme', next);
    window.dispatchEvent(new CustomEvent('hudthemechange', { detail: next }));
    app.showToast(next === 'dark' ? 'Alpin-Dunkel-HUD aktiviert' : 'Pergament-HUD aktiviert');
  });

  // Search with /api/geocode + direct Nominatim fallback
  let searchTimer = null;
  let searchAbort = null;
  let activeResults = [];
  let highlightedIndex = -1;

  async function performGeocode(query) {
    if (searchAbort) searchAbort.abort();
    searchAbort = new AbortController();

    const params = new URLSearchParams({ q: query });
    try {
      const res = await fetch(`/api/geocode?${params.toString()}`, {
        signal: searchAbort.signal,
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) return data;
      }
    } catch (err) {
      if (err.name === 'AbortError') throw err;
    }

    // Fallback directly to Nominatim when served without Vite middleware
    const directUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&extratags=1&limit=7&accept-language=de,en&q=${encodeURIComponent(query)}`;
    const directRes = await fetch(directUrl, { signal: searchAbort.signal });
    if (!directRes.ok) return [];
    const directData = await directRes.json();
    return Array.isArray(directData) ? directData : [];
  }

  function closeSearchDropdown() {
    els.searchResults.classList.add('hidden');
    els.searchInput.setAttribute('aria-expanded', 'false');
    highlightedIndex = -1;
  }

  function selectSearchItem(item) {
    const lat = Number.parseFloat(item.lat);
    const lon = Number.parseFloat(item.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;

    const primaryName = item.name || item.display_name.split(',')[0].trim();
    els.searchInput.value = primaryName;
    els.searchClearBtn.classList.remove('hidden');
    closeSearchDropdown();

    const isPeak = item.type === 'peak' || item.category === 'natural';
    app.flyToLocation({
      name: primaryName,
      lngLat: [lon, lat],
      zoom: isPeak ? 13.4 : 12.6,
      pitch: 62,
      elevationHint: item.extratags?.ele ? `${item.extratags.ele} m` : null,
    });
  }

  function renderSearchDropdown(items) {
    activeResults = items;
    highlightedIndex = -1;
    els.searchResults.innerHTML = '';

    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'search-empty';
      empty.textContent = 'Keine passenden Gipfel oder Orte gefunden.';
      els.searchResults.appendChild(empty);
      els.searchResults.classList.remove('hidden');
      els.searchInput.setAttribute('aria-expanded', 'true');
      return;
    }

    items.forEach((item, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'search-result-item';
      btn.setAttribute('role', 'option');
      btn.dataset.idx = String(idx);

      const main = document.createElement('div');
      main.className = 'search-result-main';

      const name = document.createElement('span');
      name.className = 'search-result-name';
      name.textContent = item.name || item.display_name.split(',')[0];

      const sub = document.createElement('span');
      sub.className = 'search-result-sub';
      sub.textContent = item.display_name;

      main.append(name, sub);
      btn.appendChild(main);

      const eleRaw = item.extratags?.ele;
      const typeLabel = eleRaw ? `${eleRaw} m` : item.type || item.category || '';
      if (typeLabel) {
        const tag = document.createElement('span');
        tag.className = 'search-result-tag';
        tag.textContent = typeLabel;
        btn.appendChild(tag);
      }

      btn.addEventListener('click', () => selectSearchItem(item));
      els.searchResults.appendChild(btn);
    });

    els.searchResults.classList.remove('hidden');
    els.searchInput.setAttribute('aria-expanded', 'true');
  }

  function updateHighlight() {
    const items = els.searchResults.querySelectorAll('.search-result-item');
    items.forEach((el, idx) => {
      el.classList.toggle('is-highlighted', idx === highlightedIndex);
    });
  }

  els.searchInput.addEventListener('input', () => {
    const q = els.searchInput.value.trim();
    els.searchClearBtn.classList.toggle('hidden', q.length === 0);

    if (searchTimer) clearTimeout(searchTimer);
    if (q.length < 2) {
      closeSearchDropdown();
      return;
    }

    searchTimer = setTimeout(async () => {
      try {
        const results = await performGeocode(q);
        renderSearchDropdown(results);
      } catch (err) {
        if (err.name !== 'AbortError') {
          closeSearchDropdown();
          app.showToast('Suche vorübergehend nicht erreichbar.', true);
        }
      }
    }, 350);
  });

  els.searchInput.addEventListener('keydown', (e) => {
    if (els.searchResults.classList.contains('hidden')) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (activeResults.length) {
        highlightedIndex = (highlightedIndex + 1) % activeResults.length;
        updateHighlight();
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (activeResults.length) {
        highlightedIndex = (highlightedIndex - 1 + activeResults.length) % activeResults.length;
        updateHighlight();
      }
    } else if (e.key === 'Enter') {
      if (activeResults.length) {
        e.preventDefault();
        selectSearchItem(activeResults[highlightedIndex >= 0 ? highlightedIndex : 0]);
      }
    } else if (e.key === 'Escape') {
      closeSearchDropdown();
    }
  });

  els.searchClearBtn.addEventListener('click', () => {
    els.searchInput.value = '';
    els.searchClearBtn.classList.add('hidden');
    closeSearchDropdown();
    els.searchInput.focus();
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.brand-search-card')) {
      closeSearchDropdown();
    }
  });

  function syncBasemapUI({ renderMode, baseLayer, overlaysVisible }) {
    const isVector = renderMode === 'vector';
    const isHybrid = baseLayer === 'satellite' || baseLayer === 'osm';
    els.basemapSelect.value = baseLayer;
    els.overlaysToggle.checked = overlaysVisible;
    els.modeRasterBtn.classList.toggle('seg-btn--active', !isVector);
    els.modeVectorBtn.classList.toggle('seg-btn--active', isVector);
    els.topoOpacityRow.classList.toggle('hidden', !(isHybrid && !isVector && overlaysVisible));
    els.vectorOptionsRow.classList.toggle('hidden', !isVector);

    if (els.mapAttribution) {
      if (isVector) {
        els.mapAttribution.innerHTML =
          'Kartendaten: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>-Mitwirkende | ' +
          'Darstellung: © <a href="https://opentopomap.org/vector/" target="_blank" rel="noopener noreferrer">OpenTopoMap Vektor</a> | ' +
          'Höhendaten/Konturen: © <a href="https://mapterhorn.com/attribution" target="_blank" rel="noopener noreferrer">Mapterhorn</a>';
      } else {
        els.mapAttribution.innerHTML =
          'Kartendaten: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>-Mitwirkende, SRTM | ' +
          'Darstellung: © <a href="https://opentopomap.org" target="_blank" rel="noopener noreferrer">OpenTopoMap</a> (CC-BY-SA) | ' +
          'Höhendaten: © <a href="https://mapterhorn.com/attribution" target="_blank" rel="noopener noreferrer">Mapterhorn</a>';
      }
    }
  }

  // Basemap, Render Mode, Overlays & Hybrid Opacity
  els.modeRasterBtn.addEventListener('click', () => {
    app.setRenderMode('raster');
  });

  els.modeVectorBtn.addEventListener('click', () => {
    app.setRenderMode('vector');
  });

  els.basemapSelect.addEventListener('change', () => {
    app.setBaseLayer(els.basemapSelect.value);
  });

  els.overlaysToggle.addEventListener('change', () => {
    app.setOverlaysVisible(els.overlaysToggle.checked);
  });

  els.vectorLangSelect.addEventListener('change', () => {
    app.setVectorLanguage(els.vectorLangSelect.value);
  });

  els.topoOpacitySlider.addEventListener('input', () => {
    const pct = Number(els.topoOpacitySlider.value);
    els.topoOpacityValue.textContent = `${pct}%`;
    app.setTopoOpacity(pct / 100);
  });

  // Slope angle overlay (30°–45°)
  if (els.slopeOverlayToggle) {
    els.slopeOverlayToggle.addEventListener('change', () => {
      const enabled = els.slopeOverlayToggle.checked;
      els.slopeOptionsRow?.classList.toggle('hidden', !enabled);
      app.setSlopeOverlayVisible(enabled);
    });
  }
  if (els.slopeOpacitySlider) {
    els.slopeOpacitySlider.addEventListener('input', () => {
      const pct = Number(els.slopeOpacitySlider.value);
      els.slopeOpacityValue.textContent = `${pct}%`;
      app.setSlopeOverlayOpacity(pct / 100);
    });
  }

  // Exaggeration & 3D/2D & Globe
  els.exaggerationSlider.addEventListener('input', () => {
    const val = Number.parseFloat(els.exaggerationSlider.value);
    els.exaggerationValue.textContent = `${val.toFixed(1)}×`;
    app.setExaggeration(val);
  });

  els.toggle2d3dBtn.addEventListener('click', () => {
    app.toggleTerrain3D();
  });

  els.toggleGlobeBtn.addEventListener('click', () => {
    app.toggleGlobeProjection();
  });

  // Lighting Presets, Date/Time & Hillshade Sliders
  const sunButtons = Array.from(els.sunPresetGroup.querySelectorAll('.seg-btn'));
  function clearActiveSunPreset() {
    sunButtons.forEach((b) => b.classList.remove('seg-btn--active'));
  }

  const now = new Date();
  const pad2 = (n) => String(n).padStart(2, '0');
  if (els.sunDateInput) {
    els.sunDateInput.value = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  }
  if (els.sunTimeSlider && els.sunTimeValue) {
    const nowMin = Math.round((now.getHours() * 60 + now.getMinutes()) / 15) * 15;
    els.sunTimeSlider.value = String(Math.min(1439, nowMin));
    els.sunTimeValue.textContent = formatTimeMinutes(nowMin);
  }

  function applyDateTimeSun() {
    if (!els.sunDateInput?.value || !els.sunTimeSlider) return;
    clearActiveSunPreset();
    const mins = Number(els.sunTimeSlider.value);
    els.sunTimeValue.textContent = formatTimeMinutes(mins);
    const [yr, mo, dy] = els.sunDateInput.value.split('-').map(Number);
    const hh = Math.floor(mins / 60);
    const mm = mins % 60;
    const targetDate = new Date(yr, (mo || 1) - 1, dy || 1, hh, mm, 0);
    const result = app.applySunDateTime(targetDate);
    if (result) {
      els.sunAzimuthSlider.value = String(result.azimuth);
      els.sunAzimuthValue.textContent = `${result.azimuth}°`;
      const clampedAlt = Math.max(5, Math.min(85, result.altitude));
      els.sunAltitudeSlider.value = String(clampedAlt);
      els.sunAltitudeValue.textContent = `${result.altitude}°`;
    }
  }

  els.sunDateInput?.addEventListener('change', applyDateTimeSun);
  els.sunTimeSlider?.addEventListener('input', applyDateTimeSun);

  sunButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.sunPreset;
      const preset = LIGHTING_PRESETS[id];
      if (!preset) return;
      clearActiveSunPreset();
      btn.classList.add('seg-btn--active');

      els.sunAzimuthSlider.value = String(preset.azimuth);
      els.sunAzimuthValue.textContent = `${preset.azimuth}°`;
      els.sunAltitudeSlider.value = String(preset.altitude);
      els.sunAltitudeValue.textContent = `${preset.altitude}°`;

      app.applyLightingPreset(id);
    });
  });

  els.sunAzimuthSlider.addEventListener('input', () => {
    clearActiveSunPreset();
    const deg = Number(els.sunAzimuthSlider.value);
    els.sunAzimuthValue.textContent = `${deg}°`;
    app.setSunDirection(deg);
  });

  els.sunAltitudeSlider.addEventListener('input', () => {
    clearActiveSunPreset();
    const deg = Number(els.sunAltitudeSlider.value);
    els.sunAltitudeValue.textContent = `${deg}°`;
    app.setSunAltitude(deg);
  });

  els.hillshadeSlider.addEventListener('input', () => {
    const pct = Number(els.hillshadeSlider.value);
    els.hillshadeValue.textContent = `${pct}%`;
    app.setHillshadeIntensity(pct / 100);
  });

  // Tours, Drawing & GPX
  els.tourSelect.addEventListener('change', () => {
    const tourId = els.tourSelect.value;
    if (tourId) {
      app.loadSampleTour(tourId);
    }
  });

  els.drawRouteBtn.addEventListener('click', () => {
    app.toggleDrawMode();
  });

  els.drawUndoBtn.addEventListener('click', () => {
    app.undoDrawPoint();
  });

  els.drawFinishBtn.addEventListener('click', () => {
    app.finishDrawMode();
  });

  els.flyRouteBtn.addEventListener('click', () => {
    app.toggleRouteFlyover();
  });

  els.gpxUploadInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      app.importGpx(text, file.name.replace(/\.gpx$/i, ''));
    } catch (err) {
      app.showToast(err.message || 'GPX-Datei konnte nicht gelesen werden.', true);
    } finally {
      els.gpxUploadInput.value = '';
    }
  });

  els.gpxExportBtn.addEventListener('click', () => {
    app.exportActiveRoute();
  });

  els.clearRouteBtn.addEventListener('click', () => {
    els.tourSelect.value = '';
    app.clearActiveRoute();
  });

  // Orbit, Flight Mode, GPS, Screenshot, Peak Markers
  els.orbitBtn.addEventListener('click', () => {
    app.toggleOrbit();
  });

  els.flightModeBtn.addEventListener('click', () => {
    app.toggleFlightMode();
  });

  els.flightExitBtn.addEventListener('click', () => {
    app.stopFlightMode();
  });

  els.gpsLocateBtn.addEventListener('click', () => {
    app.toggleGpsLocation();
  });

  els.gpsFollowToggle?.addEventListener('change', () => {
    app.setGpsFollow(els.gpsFollowToggle.checked);
  });

  els.screenshotBtn.addEventListener('click', () => {
    app.captureScreenshot();
  });

  // Compass & Camera Controls
  els.compassResetBtn.addEventListener('click', () => {
    app.resetNorth();
  });
  els.compassResetBtn.addEventListener('dblclick', () => {
    app.resetNorthAndPitch();
  });
  els.zoomInBtn.addEventListener('click', () => app.zoomIn());
  els.zoomOutBtn.addEventListener('click', () => app.zoomOut());
  els.pitchToggleBtn.addEventListener('click', () => app.toggleQuickPitch());

  // Coordinates Format Toggle
  els.hudCoordsBtn.addEventListener('click', () => {
    app.toggleCoordFormat();
  });

  // Elevation Drawer Minimize / Close
  els.elevationMinimizeBtn.addEventListener('click', () => {
    const minimized = els.elevationDrawer.classList.toggle('is-minimized');
    els.elevationMinimizeBtn.style.transform = minimized ? 'rotate(180deg)' : '';
  });

  els.elevationCloseBtn.addEventListener('click', () => {
    els.tourSelect.value = '';
    app.clearActiveRoute();
  });

  return {
    els,
    setActivePresetChip,
    syncBasemapUI,
    syncTerrainButtons(is3D) {
      els.toggle2d3dBtn.classList.toggle('ctrl-btn--active', is3D);
      els.toggle2d3dBtn.setAttribute('aria-pressed', String(is3D));
      els.toggle2d3dBtn.querySelector('span:last-child').textContent = is3D ? '3D-Relief aktiv' : '2D-Flachansicht';
      els.exaggerationSlider.disabled = !is3D;
    },
    syncGlobeButton(isGlobe) {
      els.toggleGlobeBtn.classList.toggle('ctrl-btn--active', isGlobe);
      els.toggleGlobeBtn.setAttribute('aria-pressed', String(isGlobe));
    },
    syncOrbitButton(isOrbiting) {
      els.orbitBtn.classList.toggle('ctrl-btn--contour-active', isOrbiting);
      els.orbitBtn.setAttribute('aria-pressed', String(isOrbiting));
      els.orbitBtn.querySelector('span').textContent = isOrbiting ? 'Rundflug stoppen' : '3D-Rundflug';
    },
    syncFlightMode(isFlightMode) {
      els.flightModeBtn.classList.toggle('ctrl-btn--contour-active', isFlightMode);
      els.flightModeBtn.setAttribute('aria-pressed', String(isFlightMode));
      els.flightModeBtn.querySelector('span').textContent = isFlightMode ? 'Flugmodus aktiv' : 'Flugmodus';
      els.flightBanner.classList.toggle('hidden', !isFlightMode);
    },
    syncGpsState(isTracking, isFollowing = true) {
      els.gpsLocateBtn.classList.toggle('ctrl-btn--active', isTracking);
      els.gpsLocateBtn.setAttribute('aria-pressed', String(isTracking));
      els.gpsLocateBtn.querySelector('span').textContent = isTracking ? 'GPS aktiv' : 'Meine Position';
      els.gpsFollowRow?.classList.toggle('hidden', !isTracking);
      if (els.gpsFollowToggle) {
        els.gpsFollowToggle.checked = isFollowing;
      }
    },
    syncDrawMode(isDrawing, pointCount) {
      els.drawRouteBtn.classList.toggle('ctrl-btn--contour-active', isDrawing);
      els.drawRouteBtn.setAttribute('aria-pressed', String(isDrawing));
      els.drawBanner.classList.toggle('hidden', !isDrawing);
      els.drawPointCount.textContent = pointCount === 1 ? '1 Punkt' : `${pointCount} Punkte`;
      els.drawUndoBtn.disabled = pointCount === 0;
    },
    syncFlyoverButton(isFlying, hasRoute) {
      els.flyRouteBtn.disabled = !hasRoute;
      els.flyRouteBtn.classList.toggle('ctrl-btn--contour-active', isFlying);
      els.flyRouteBtn.querySelector('span').textContent = isFlying ? 'Flug stoppen' : 'Streckenflug';
    },
    syncRouteActions(hasRoute) {
      els.flyRouteBtn.disabled = !hasRoute;
      els.gpxExportBtn.disabled = !hasRoute;
      els.clearRouteBtn.disabled = !hasRoute;
    },
    updateCompassAndPitch(bearing, pitch) {
      els.compassNeedle.style.transform = `rotate(${-bearing}deg)`;
      els.pitchToggleBtn.textContent = pitch > 18 ? '3D' : '2D';
    },
    updateTelemetry({ elevationM, slopeDeg, coordsText }) {
      if (elevationM !== undefined) {
        els.hudElevation.textContent = elevationM !== null ? `${Math.round(elevationM)} m` : '— m';
      }
      if (slopeDeg !== undefined) {
        els.hudSlope.textContent = slopeDeg !== null ? `${slopeDeg}°` : '— °';
      }
      if (coordsText !== undefined) {
        els.hudCoords.textContent = coordsText;
      }
    },
    showElevationDrawer(title, stats, openDrawer = true) {
      els.elevationTitle.textContent = title || 'Aktive Route';
      els.statDistance.textContent = `${stats.distanceKm.toFixed(2)} km`;
      els.statAscent.textContent = `+${stats.ascentM} Hm`;
      els.statDescent.textContent = `−${stats.descentM} Hm`;
      els.statMaxEle.textContent = stats.maxEleM !== null ? `${stats.maxEleM} m` : '— m';
      els.statMinEle.textContent = stats.minEleM !== null ? `${stats.minEleM} m` : '— m';
      if (els.statDuration) {
        els.statDuration.textContent = formatDuration(stats.durationMin);
      }
      if (openDrawer) {
        els.elevationDrawer.classList.remove('hidden', 'is-minimized');
        els.elevationMinimizeBtn.style.transform = '';
      }
    },
    hideElevationDrawer() {
      els.elevationDrawer.classList.add('hidden');
    },
  };
}

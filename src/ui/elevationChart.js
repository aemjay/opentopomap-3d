/**
 * Interactive High-DPI Canvas Elevation Profile with slope coloring and 3D terrain hover sync.
 */
export function createElevationChart({ canvas, hoverReadoutEl, onHoverPoint, onLeave }) {
  let currentPoints = [];
  let currentStats = null;
  let hoverIndex = -1;
  let flyoverIndex = -1;

  const ctx = canvas.getContext('2d');

  function getThemeColors() {
    const style = getComputedStyle(document.documentElement);
    const isDark = document.documentElement.getAttribute('data-hud-theme') === 'dark';
    return {
      text: style.getPropertyValue('--text-secondary').trim() || (isDark ? '#b8c3cf' : '#4a5562'),
      textStrong: style.getPropertyValue('--text-primary').trim() || (isDark ? '#f1f3f5' : '#1b2430'),
      grid: isDark ? 'rgba(220, 230, 240, 0.10)' : 'rgba(30, 42, 54, 0.09)',
      fillTop: isDark ? 'rgba(191, 96, 56, 0.34)' : 'rgba(191, 77, 39, 0.24)',
      fillBottom: isDark ? 'rgba(191, 96, 56, 0.03)' : 'rgba(191, 77, 39, 0.02)',
      crosshair: isDark ? 'rgba(245, 245, 245, 0.48)' : 'rgba(25, 36, 48, 0.42)',
      dotFill: '#bf4d27',
      dotStroke: isDark ? '#182029' : '#ffffff',
    };
  }

  function slopeColor(gradePct) {
    const absGrade = Math.abs(gradePct || 0);
    if (absGrade >= 24) return '#b93822'; // Steep alpine terrain
    if (absGrade >= 13) return '#c86a27'; // Moderate steepness
    return '#2b7351'; // Gentle trail
  }

  function resizeAndDraw() {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(rect.width * dpr);
    const targetH = Math.round(rect.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    draw(rect.width, rect.height, dpr);
  }

  function draw(width, height, dpr) {
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const colors = getThemeColors();
    const validPoints = currentPoints.filter((p) => typeof p.ele === 'number' && Number.isFinite(p.ele));

    if (currentPoints.length < 2 || validPoints.length < 2) {
      ctx.fillStyle = colors.text;
      ctx.font = '500 12px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Höhendaten für das 3D-Profil werden geladen…', width / 2, height / 2);
      ctx.restore();
      return;
    }

    const padLeft = 48;
    const padRight = 14;
    const padTop = 12;
    const padBottom = 22;
    const plotW = Math.max(40, width - padLeft - padRight);
    const plotH = Math.max(30, height - padTop - padBottom);

    const maxDistKm = Math.max(0.05, currentPoints[currentPoints.length - 1].distanceKm || 0.05);
    const rawMin = currentStats?.minEleM ?? Math.min(...validPoints.map((p) => p.ele));
    const rawMax = currentStats?.maxEleM ?? Math.max(...validPoints.map((p) => p.ele));
    const span = Math.max(40, rawMax - rawMin);
    const minEle = Math.floor((rawMin - span * 0.08) / 10) * 10;
    const maxEle = Math.ceil((rawMax + span * 0.1) / 10) * 10;
    const eleRange = Math.max(10, maxEle - minEle);

    const xForDist = (km) => padLeft + (km / maxDistKm) * plotW;
    const yForEle = (ele) => padTop + plotH - ((ele - minEle) / eleRange) * plotH;

    // Horizontal Elevation Grid Lines
    const ySteps = 3;
    ctx.font = '500 11px "JetBrains Mono", monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    ctx.lineWidth = 1;

    for (let i = 0; i <= ySteps; i++) {
      const frac = i / ySteps;
      const eleVal = Math.round(minEle + eleRange * frac);
      const y = Math.round(padTop + plotH - frac * plotH) + 0.5;

      ctx.strokeStyle = colors.grid;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(padLeft + plotW, y);
      ctx.stroke();

      ctx.fillStyle = colors.text;
      ctx.fillText(`${eleVal} m`, padLeft - 6, y);
    }

    // Distance Axis Ticks
    const xTicks = width < 480 ? 3 : 5;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let i = 0; i <= xTicks; i++) {
      const frac = i / xTicks;
      const distKm = maxDistKm * frac;
      const x = padLeft + frac * plotW;
      ctx.fillStyle = colors.text;
      const label = maxDistKm < 2 ? `${Math.round(distKm * 1000)} m` : `${distKm.toFixed(1)} km`;
      ctx.fillText(label, Math.min(width - 20, Math.max(padLeft + 10, x)), padTop + plotH + 6);
    }

    // Compute screen coordinates for valid points
    const coords = [];
    for (let i = 0; i < currentPoints.length; i++) {
      const pt = currentPoints[i];
      if (typeof pt.ele !== 'number' || !Number.isFinite(pt.ele)) continue;
      coords.push({
        idx: i,
        x: xForDist(pt.distanceKm),
        y: yForEle(pt.ele),
        pt,
      });
    }

    if (coords.length >= 2) {
      // Filled Area Under Curve
      const grad = ctx.createLinearGradient(0, padTop, 0, padTop + plotH);
      grad.addColorStop(0, colors.fillTop);
      grad.addColorStop(1, colors.fillBottom);

      ctx.beginPath();
      ctx.moveTo(coords[0].x, padTop + plotH);
      for (const c of coords) {
        ctx.lineTo(c.x, c.y);
      }
      ctx.lineTo(coords[coords.length - 1].x, padTop + plotH);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      // Slope-colored Profile Line
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 1; i < coords.length; i++) {
        const a = coords[i - 1];
        const b = coords[i];
        ctx.strokeStyle = slopeColor(b.pt.gradePct);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }

    // Active Hover or Flyover Indicator
    const activeIdx = hoverIndex >= 0 ? hoverIndex : flyoverIndex;
    if (activeIdx >= 0 && currentPoints[activeIdx]) {
      const activePt = currentPoints[activeIdx];
      if (typeof activePt.ele === 'number' && Number.isFinite(activePt.ele)) {
        const ax = xForDist(activePt.distanceKm);
        const ay = yForEle(activePt.ele);

        ctx.strokeStyle = colors.crosshair;
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(ax, padTop);
        ctx.lineTo(ax, padTop + plotH);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = colors.dotFill;
        ctx.strokeStyle = colors.dotStroke;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(ax, ay, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  function findNearestPointIndex(clientX) {
    if (currentPoints.length < 2) return -1;
    const rect = canvas.getBoundingClientRect();
    const padLeft = 48;
    const padRight = 14;
    const plotW = Math.max(40, rect.width - padLeft - padRight);
    const maxDistKm = Math.max(0.05, currentPoints[currentPoints.length - 1].distanceKm || 0.05);

    const localX = clientX - rect.left;
    const ratio = Math.max(0, Math.min(1, (localX - padLeft) / plotW));
    const targetKm = ratio * maxDistKm;

    let bestIdx = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < currentPoints.length; i++) {
      const diff = Math.abs(currentPoints[i].distanceKm - targetKm);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  function handlePointerMove(clientX) {
    const idx = findNearestPointIndex(clientX);
    if (idx < 0 || idx === hoverIndex) return;
    hoverIndex = idx;
    const pt = currentPoints[idx];

    if (hoverReadoutEl && pt) {
      const eleTxt = typeof pt.ele === 'number' ? `${Math.round(pt.ele)} m` : '—';
      const gradeSign = pt.gradePct > 0.5 ? '+' : '';
      const gradeTxt = `${gradeSign}${Math.round(pt.gradePct || 0)}%`;
      hoverReadoutEl.textContent = `${pt.distanceKm.toFixed(2)} km · ${eleTxt} (${gradeTxt})`;
    }

    resizeAndDraw();
    if (pt && typeof onHoverPoint === 'function') {
      onHoverPoint(pt, idx);
    }
  }

  function handlePointerLeave() {
    if (hoverIndex === -1) return;
    hoverIndex = -1;
    if (hoverReadoutEl) hoverReadoutEl.textContent = '';
    resizeAndDraw();
    if (typeof onLeave === 'function') {
      onLeave();
    }
  }

  canvas.addEventListener('mousemove', (e) => handlePointerMove(e.clientX));
  canvas.addEventListener('mouseleave', handlePointerLeave);
  canvas.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length > 0) {
        handlePointerMove(e.touches[0].clientX);
      }
    },
    { passive: true },
  );
  canvas.addEventListener('touchend', handlePointerLeave);

  const resizeObserver = new ResizeObserver(() => resizeAndDraw());
  resizeObserver.observe(canvas);

  window.addEventListener('hudthemechange', resizeAndDraw);

  return {
    setData(points, stats) {
      currentPoints = points || [];
      currentStats = stats || null;
      hoverIndex = -1;
      flyoverIndex = -1;
      if (hoverReadoutEl) hoverReadoutEl.textContent = '';
      resizeAndDraw();
    },
    setFlyoverIndex(idx) {
      flyoverIndex = idx;
      const pt = currentPoints[idx];
      if (hoverReadoutEl && pt && hoverIndex === -1) {
        const eleTxt = typeof pt.ele === 'number' ? `${Math.round(pt.ele)} m` : '—';
        hoverReadoutEl.textContent = `${pt.distanceKm.toFixed(2)} km · ${eleTxt}`;
      }
      resizeAndDraw();
    },
    redraw: resizeAndDraw,
  };
}

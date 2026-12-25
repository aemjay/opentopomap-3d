const UPDATE_CHECK_INTERVAL_MS = 60_000;
const RELOAD_COOLDOWN_MS = 30_000;
const AUTO_RELOAD_SECONDS = 8;
const GUARD_STORAGE_KEY = 'otm3d_update_guard';

async function sha256Hex(buffer) {
  if (!globalThis.crypto?.subtle) return null;
  const digest = await globalThis.crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function readReloadGuard() {
  try {
    const raw = sessionStorage.getItem(GUARD_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeReloadGuard(checksum) {
  try {
    sessionStorage.setItem(
      GUARD_STORAGE_KEY,
      JSON.stringify({ checksum, ts: Date.now() }),
    );
  } catch {
    // Ignore storage errors (private mode, quota)
  }
}

function wasRecentlyAttempted(checksum) {
  const guard = readReloadGuard();
  if (!guard || guard.checksum !== checksum) return false;
  return Date.now() - Number(guard.ts || 0) < RELOAD_COOLDOWN_MS;
}

function extractAssetPathsFromHtml(htmlText) {
  const paths = new Set();
  const re = /(?:src|href)=["']\/(assets\/[^"'?#]+)["']/g;
  let match;
  while ((match = re.exec(htmlText)) !== null) {
    paths.add(match[1]);
  }
  return Array.from(paths);
}

/**
 * Verifies the new build on the server by downloading index.html and its
 * referenced asset bundles and comparing their SHA-256 checksums against the manifest.
 */
async function verifyBuildIntegrity(manifest) {
  const files = manifest?.files;
  if (!files || typeof files !== 'object' || !files['index.html']) {
    return { ok: true, verifiedCount: 0, mode: 'version-only' };
  }

  const cacheBust = `?_v=${encodeURIComponent(manifest.version)}&_t=${Date.now()}`;
  const htmlRes = await fetch(`/${cacheBust}`, { cache: 'no-store' });
  if (!htmlRes.ok) {
    return { ok: false, reason: 'index-fetch-failed' };
  }

  const htmlBuf = await htmlRes.arrayBuffer();
  const htmlHash = await sha256Hex(htmlBuf);
  if (htmlHash && htmlHash !== files['index.html']) {
    return { ok: false, reason: 'index-checksum-mismatch' };
  }

  // Also check server-side SHA-256 header if Web Crypto is unavailable
  const headerHash = htmlRes.headers.get('X-Content-SHA256');
  if (!htmlHash && headerHash && headerHash !== files['index.html']) {
    return { ok: false, reason: 'index-header-mismatch' };
  }

  const htmlText = new TextDecoder().decode(htmlBuf);
  const assetPaths = extractAssetPathsFromHtml(htmlText).filter((p) => Boolean(files[p]));

  for (const relPath of assetPaths) {
    const assetRes = await fetch(`/${relPath}?_t=${Date.now()}`, { cache: 'no-cache' });
    if (!assetRes.ok) {
      return { ok: false, reason: `asset-missing:${relPath}` };
    }
    const assetBuf = await assetRes.arrayBuffer();
    const assetHash = await sha256Hex(assetBuf);
    if (assetHash && assetHash !== files[relPath]) {
      return { ok: false, reason: `asset-checksum-mismatch:${relPath}` };
    }
  }

  return {
    ok: true,
    verifiedCount: 1 + assetPaths.length,
    mode: htmlHash ? 'sha256' : 'header-sha256',
  };
}

function reloadPreservingState(version) {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('v', version);
    window.location.replace(url.toString());
  } catch {
    window.location.reload();
  }
}

function showUpdateBanner({ version, checksum, verifiedCount, onUpdateNow, onDismiss }) {
  const existing = document.getElementById('update-banner');
  if (existing) existing.remove();

  const banner = document.createElement('div');
  banner.id = 'update-banner';
  banner.className = 'update-banner glass-panel';
  banner.setAttribute('role', 'status');
  banner.setAttribute('aria-live', 'polite');

  const shortHash = (checksum || version || '').slice(0, 8);
  const info = document.createElement('div');
  info.className = 'update-banner-info';

  const title = document.createElement('strong');
  title.textContent = 'Neue Version geprüft & bereit';

  const meta = document.createElement('span');
  meta.className = 'update-banner-meta mono-value';
  const checkText = verifiedCount > 0 ? `SHA-256 ✓ (${verifiedCount} Dateien)` : 'Prüfsumme ✓';
  meta.textContent = `${checkText} · #${shortHash}`;

  info.append(title, meta);

  const actions = document.createElement('div');
  actions.className = 'update-banner-actions';

  let secondsLeft = AUTO_RELOAD_SECONDS;
  const nowBtn = document.createElement('button');
  nowBtn.type = 'button';
  nowBtn.className = 'ctrl-btn ctrl-btn--compact ctrl-btn--primary';
  nowBtn.textContent = `Jetzt laden (${secondsLeft}s)`;

  const laterBtn = document.createElement('button');
  laterBtn.type = 'button';
  laterBtn.className = 'ctrl-btn ctrl-btn--compact';
  laterBtn.textContent = 'Später';

  const countdownId = setInterval(() => {
    secondsLeft -= 1;
    if (secondsLeft <= 0) {
      clearInterval(countdownId);
      onUpdateNow();
    } else {
      nowBtn.textContent = `Jetzt laden (${secondsLeft}s)`;
    }
  }, 1000);

  nowBtn.addEventListener('click', () => {
    clearInterval(countdownId);
    onUpdateNow();
  });

  laterBtn.addEventListener('click', () => {
    clearInterval(countdownId);
    banner.remove();
    onDismiss?.();
  });

  actions.append(laterBtn, nowBtn);
  banner.append(info, actions);
  document.body.appendChild(banner);
}

/**
 * Strips the transient `?v=` cache-buster added during an update reload so URLs stay clean.
 */
function cleanVersionQueryParam() {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('v')) {
      url.searchParams.delete('v');
      window.history.replaceState(null, '', url.toString());
    }
  } catch {
    // Ignore history API errors
  }
}

export function setupAutoUpdater(showToast) {
  cleanVersionQueryParam();

  let currentVersion = null;
  let currentChecksum = null;
  let isChecking = false;
  let updatePending = false;
  let dismissedChecksum = null;

  async function checkForUpdate({ force = false } = {}) {
    if (isChecking || updatePending) return;
    isChecking = true;

    try {
      const res = await fetch(`/api/version?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return;
      const manifest = await res.json();
      const nextVersion = manifest?.version;
      const nextChecksum = manifest?.checksum || nextVersion;
      if (!nextVersion || nextVersion === 'dev') return;

      if (currentVersion === null) {
        currentVersion = nextVersion;
        currentChecksum = nextChecksum;
        return;
      }

      const changed = nextChecksum !== currentChecksum || nextVersion !== currentVersion;
      if (!changed && !force) return;

      if (dismissedChecksum === nextChecksum && !force) return;
      if (wasRecentlyAttempted(nextChecksum)) return;

      // Verify SHA-256 checksums before presenting or triggering reload
      const integrity = await verifyBuildIntegrity(manifest);
      if (!integrity.ok) {
        console.warn('[updater] Checksum verification failed, postponing reload:', integrity.reason);
        return;
      }

      updatePending = true;
      showToast?.('Neue Version per SHA-256 geprüft und verfügbar.');

      showUpdateBanner({
        version: nextVersion,
        checksum: nextChecksum,
        verifiedCount: integrity.verifiedCount,
        onUpdateNow() {
          writeReloadGuard(nextChecksum);
          reloadPreservingState(nextVersion);
        },
        onDismiss() {
          dismissedChecksum = nextChecksum;
          updatePending = false;
        },
      });
    } catch {
      // Ignore transient network errors
    } finally {
      isChecking = false;
    }
  }

  // Trigger immediate verified update check if a lazy-loaded chunk fails after a deploy
  const onPreloadError = () => {
    checkForUpdate({ force: true });
  };
  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      checkForUpdate();
    }
  };
  const onOnline = () => {
    checkForUpdate();
  };

  checkForUpdate();
  const intervalId = setInterval(() => checkForUpdate(), UPDATE_CHECK_INTERVAL_MS);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('online', onOnline);
  window.addEventListener('vite:preloadError', onPreloadError);

  return () => {
    clearInterval(intervalId);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('online', onOnline);
    window.removeEventListener('vite:preloadError', onPreloadError);
  };
}

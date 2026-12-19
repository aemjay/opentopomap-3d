export function setupAutoUpdater(showToast) {
  let currentVersion = null;
  let updateTriggered = false;

  async function checkForUpdate() {
    if (updateTriggered) return;
    try {
      const res = await fetch(`/api/version?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      const nextVersion = data?.version;
      if (!nextVersion) return;

      if (currentVersion === null) {
        currentVersion = nextVersion;
        return;
      }

      if (nextVersion !== currentVersion) {
        updateTriggered = true;
        showToast?.('Neue Version verfügbar – App wird aktualisiert…');
        setTimeout(() => {
          window.location.reload();
        }, 1500);
      }
    } catch {
      // Ignore transient network errors
    }
  }

  checkForUpdate();
  const intervalId = setInterval(checkForUpdate, 60_000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      checkForUpdate();
    }
  });

  return () => clearInterval(intervalId);
}

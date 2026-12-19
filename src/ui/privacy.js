const CONSENT_STORAGE_KEY = 'otm3d_consent_v2';
const GOOGLE_FONTS_URL =
  'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap';

let fontsLoaded = false;

function loadGoogleFonts() {
  if (fontsLoaded || document.querySelector('link[data-otm-fonts="true"]')) return;
  fontsLoaded = true;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = GOOGLE_FONTS_URL;
  link.dataset.otmFonts = 'true';
  document.head.appendChild(link);
}

function readStoredConsent() {
  try {
    const raw = localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.fonts === 'boolean') return parsed;
  } catch {
    // Ignore storage errors in restricted contexts
  }
  return null;
}

function saveConsent(fontsAllowed) {
  const payload = {
    necessary: true,
    fonts: Boolean(fontsAllowed),
    updatedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage errors
  }
  if (payload.fonts) {
    loadGoogleFonts();
  }
  return payload;
}

export function setupPrivacyAndConsent({ onConsentGranted } = {}) {
  const banner = document.getElementById('consent-banner');
  const acceptBtn = document.getElementById('consent-accept-btn');
  const rejectBtn = document.getElementById('consent-reject-btn');
  const bannerPrivacyLink = document.getElementById('consent-privacy-link');

  const modal = document.getElementById('privacy-modal');
  const modalCloseBtn = document.getElementById('privacy-close-btn');
  const modalConsentBtn = document.getElementById('privacy-reopen-consent-btn');

  const openPrivacyBtn = document.getElementById('open-privacy-btn');
  const openConsentBtn = document.getElementById('open-consent-btn');

  function showBanner() {
    if (banner) banner.classList.remove('hidden');
  }

  function hideBanner() {
    if (banner) banner.classList.add('hidden');
  }

  function openPrivacyModal() {
    if (!modal) return;
    modal.classList.remove('hidden');
    modalCloseBtn?.focus();
  }

  function closePrivacyModal() {
    if (!modal) return;
    modal.classList.add('hidden');
  }

  const existing = readStoredConsent();
  if (existing) {
    if (existing.fonts) loadGoogleFonts();
    hideBanner();
    onConsentGranted?.(existing);
  } else {
    showBanner();
  }

  acceptBtn?.addEventListener('click', () => {
    const payload = saveConsent(true);
    hideBanner();
    onConsentGranted?.(payload);
  });

  rejectBtn?.addEventListener('click', () => {
    const payload = saveConsent(false);
    hideBanner();
    onConsentGranted?.(payload);
  });

  bannerPrivacyLink?.addEventListener('click', (e) => {
    e.preventDefault();
    openPrivacyModal();
  });

  openPrivacyBtn?.addEventListener('click', openPrivacyModal);
  openConsentBtn?.addEventListener('click', showBanner);
  modalCloseBtn?.addEventListener('click', closePrivacyModal);

  modalConsentBtn?.addEventListener('click', () => {
    closePrivacyModal();
    showBanner();
  });

  modal?.addEventListener('click', (e) => {
    if (e.target === modal) {
      closePrivacyModal();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal && !modal.classList.contains('hidden')) {
      closePrivacyModal();
    }
  });
}

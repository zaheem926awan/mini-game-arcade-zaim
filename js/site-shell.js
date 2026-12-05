/**
 * Site Shell - shared navigation + footer markup.
 *
 * The static pages (about, contact, privacy-policy, terms, games, 404) ship
 * their own copy of this markup in plain HTML so they work without JavaScript.
 * The arcade portal (index.html) renders its views with JavaScript, so it uses
 * these helpers to output exactly the same links.
 *
 * To add / rename a page, update SITE_LINKS here AND the static HTML pages.
 */
(function (root) {
  const SITE_LINKS = [
    { label: 'Home', href: '/' },
    { label: 'Games', href: '/games' },
    { label: 'About', href: '/about' },
    { label: 'Contact', href: '/contact' }
  ];

  const LEGAL_LINKS = [
    { label: 'Privacy Policy', href: '/privacy-policy' },
    { label: 'Terms & Conditions', href: '/terms' }
  ];

  function linkList(links, current) {
    return links
      .map(l => `<a href="${l.href}"${l.href === current ? ' aria-current="page"' : ''}>${l.label}</a>`)
      .join('');
  }

  const SiteShell = {
    SITE_LINKS,
    LEGAL_LINKS,

    /** Slim navigation strip rendered under the portal's own navbar. */
    subnavHTML(current) {
      return `
        <div class="site-subnav">
          <nav class="nav-links" aria-label="Site pages">${linkList(SITE_LINKS, current)}</nav>
        </div>`;
    },

    /** Footer shared by every page. */
    footerHTML() {
      const year = new Date().getFullYear();
      return `
        <footer class="arcade-footer site-footer">
          <div class="footer-brand"><svg class="vx-mark" viewBox="0 0 32 32" width="32" height="32" aria-hidden="true" focusable="false"><rect width="32" height="32" rx="7" fill="var(--signal)"/><path fill="var(--ink-0)" d="M6 7h5v5H6zM21 7h5v5h-5zM9 12h5v5H9zM18 12h5v5h-5zM12 17h8v5h-8zM13 22h6v4h-6z"/></svg> NEO ARCADE</div>
          <p>A free collection of 10 browser mini-games. No downloads, no sign-up.</p>
          <nav class="footer-nav" aria-label="Footer">
            ${linkList(SITE_LINKS, null)}${linkList(LEGAL_LINKS, null)}
          </nav>
          <p class="footer-copy">&copy; <span data-year>${year}</span> Neo Arcade Vault. All rights reserved.</p>
        </footer>`;
    }
  };

  root.SiteShell = SiteShell;

  // Small-screen menu: one delegated handler serves every page (the portal renders its header with JS).
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('click', (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('#nav-btn-menu') : null;
      if (!btn) return;
      const bar = btn.closest('.arcade-navbar');
      if (!bar) return;
      const open = !bar.classList.contains('is-open');
      bar.classList.toggle('is-open', open);
      btn.setAttribute('aria-expanded', String(open));
    });
  }

  // Keep the copyright year current on the static pages.
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('DOMContentLoaded', () => {
      const year = String(new Date().getFullYear());
      document.querySelectorAll('[data-year]').forEach(el => { el.textContent = year; });
    });
  }



  /**
   * Privacy-first consent controls.
   * Non-essential analytics and advertising scripts are not requested until
   * the visitor makes an affirmative choice. Essential game functionality is
   * unaffected.
   */
  const CONSENT_KEY = 'nav-cookie-consent-v1';
  const GA4_ID = 'G-LJY94260LN';
  const ADSENSE_CLIENT = 'ca-pub-8741071461836921';
  const ADSTERRA_SRC = 'https://bauval.org/21/f5643e09b3751077037f15de9a136f69';

  function readConsent() {
    try {
      const raw = root.localStorage.getItem(CONSENT_KEY);
      if (!raw) return null;
      const value = JSON.parse(raw);
      if (!value || value.version !== 1 ||
          typeof value.analytics !== 'boolean' ||
          typeof value.advertising !== 'boolean') return null;
      return value;
    } catch (_) {
      return null;
    }
  }

  function loadAnalytics() {
    if (root.__navAnalyticsLoaded) return;
    root.__navAnalyticsLoaded = true;
    root.dataLayer = root.dataLayer || [];
    root.gtag = function () { root.dataLayer.push(arguments); };
    root.gtag('js', new Date());
    root.gtag('config', GA4_ID);
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA4_ID;
    document.head.appendChild(script);
  }

  function loadAdvertising() {
    // Adsterra Native Banner is used on the Games directory only.
    const adsterraContainer = document.getElementById('container-f5643e09b3751077037f15de9a136f69');
    if (adsterraContainer && !root.__navAdsterraLoaded) {
      root.__navAdsterraLoaded = true;
      const adScript = document.createElement('script');
      adScript.async = true;
      adScript.fetchPriority = 'high';
      adScript.setAttribute('data-cfasync', 'false');
      adScript.src = ADSTERRA_SRC;
      document.head.appendChild(adScript);
    }

    // The existing AdSense client is loaded on the homepage only.
    if ((location.pathname === '/' || location.pathname === '/index.html') && !root.__navAdSenseLoaded) {
      root.__navAdSenseLoaded = true;
      const adsense = document.createElement('script');
      adsense.async = true;
      adsense.crossOrigin = 'anonymous';
      adsense.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + ADSENSE_CLIENT;
      document.head.appendChild(adsense);
    }
  }

  function saveConsent(analytics, advertising) {
    const value = {
      version: 1,
      analytics: Boolean(analytics),
      advertising: Boolean(advertising),
      savedAt: new Date().toISOString()
    };
    try {
      root.localStorage.setItem(CONSENT_KEY, JSON.stringify(value));
    } catch (_) {
      // If storage is unavailable, do not enable optional scripts for this visit.
      return false;
    }
    if (value.analytics) loadAnalytics();
    if (value.advertising) loadAdvertising();
    return true;
  }

  function initConsentUI() {
    if (!document.body || document.getElementById('nav-cookie-consent')) return;

    const saved = readConsent();
    if (saved) {
      if (saved.analytics) loadAnalytics();
      if (saved.advertising) loadAdvertising();
    }

    const rootEl = document.createElement('section');
    rootEl.id = 'nav-cookie-consent';
    rootEl.className = 'nav-cookie-consent';
    rootEl.setAttribute('aria-label', 'Cookie and privacy choices');
    rootEl.innerHTML = `
      <div class="nav-cookie-card" role="region" aria-labelledby="nav-cookie-title">
        <div class="nav-cookie-copy">
          <p class="nav-cookie-eyebrow">YOUR PRIVACY</p>
          <h2 id="nav-cookie-title">Your choice matters</h2>
          <p>We use essential browser storage to make the games work. With your permission, we also use analytics to understand site usage and advertising services to support the arcade. You can accept, reject, or customize optional services. <a href="/privacy-policy">Read our Privacy Policy</a>.</p>
        </div>
        <div class="nav-cookie-actions">
          <button type="button" class="nav-cookie-btn nav-cookie-accept" data-consent-action="accept">Accept all</button>
          <button type="button" class="nav-cookie-btn nav-cookie-reject" data-consent-action="reject">Reject optional</button>
          <button type="button" class="nav-cookie-link" data-consent-action="settings" aria-expanded="false">Cookie settings</button>
        </div>
        <div class="nav-cookie-settings" hidden>
          <div class="nav-cookie-setting-row">
            <div><strong>Essential storage</strong><small>Required for core site and game features. Always active.</small></div>
            <span class="nav-cookie-required">Always on</span>
          </div>
          <label class="nav-cookie-setting-row" for="nav-consent-analytics">
            <span><strong>Analytics</strong><small>Helps us understand visits and improve the site (Google Analytics 4).</small></span>
            <input id="nav-consent-analytics" type="checkbox">
          </label>
          <label class="nav-cookie-setting-row" for="nav-consent-advertising">
            <span><strong>Advertising</strong><small>Allows advertising services such as Adsterra and Google AdSense to load.</small></span>
            <input id="nav-consent-advertising" type="checkbox">
          </label>
          <p class="nav-cookie-note">If a service has already loaded on this page, a changed choice takes full effect on your next page load.</p>
          <button type="button" class="nav-cookie-btn nav-cookie-save" data-consent-action="save">Save my choices</button>
        </div>
      </div>
    `;

    const reopen = document.createElement('button');
    reopen.type = 'button';
    reopen.id = 'nav-cookie-reopen';
    reopen.className = 'nav-cookie-reopen';
    reopen.textContent = 'Cookie settings';
    reopen.setAttribute('aria-label', 'Reopen cookie settings');

    document.body.appendChild(rootEl);
    document.body.appendChild(reopen);

    const settings = rootEl.querySelector('.nav-cookie-settings');
    const analyticsInput = rootEl.querySelector('#nav-consent-analytics');
    const advertisingInput = rootEl.querySelector('#nav-consent-advertising');

    function showBanner(show) {
      rootEl.hidden = !show;
      reopen.hidden = show;
    }
    function openSettings() {
      settings.hidden = false;
      const btn = rootEl.querySelector('[data-consent-action="settings"]');
      btn.setAttribute('aria-expanded', 'true');
      const current = readConsent();
      analyticsInput.checked = current ? current.analytics : false;
      advertisingInput.checked = current ? current.advertising : false;
    }

    if (saved) showBanner(false);
    else showBanner(true);

    rootEl.addEventListener('click', function (event) {
      const button = event.target.closest('[data-consent-action]');
      if (!button) return;
      const action = button.getAttribute('data-consent-action');
      if (action === 'accept') {
        if (saveConsent(true, true)) showBanner(false);
      } else if (action === 'reject') {
        if (saveConsent(false, false)) showBanner(false);
      } else if (action === 'settings') {
        openSettings();
      } else if (action === 'save') {
        if (saveConsent(analyticsInput.checked, advertisingInput.checked)) showBanner(false);
      }
    });

    reopen.addEventListener('click', function () {
      showBanner(true);
      openSettings();
    });
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initConsentUI, { once: true });
    } else {
      initConsentUI();
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { SiteShell };
  }
})(typeof window !== 'undefined' ? window : globalThis);

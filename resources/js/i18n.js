/**
 * Prunex Internationalization (i18n) Engine
 * Handles language switching between German (default) and English.
 * 
 * Usage:
 *   1. Add data-i18n="key" to any element to translate its textContent
 *   2. Add data-i18n-html="key" to translate innerHTML (for content with links/spans)
 *   3. Add data-i18n-placeholder="key" for input placeholders
 *   4. Add data-i18n-label="key" for aria-labels
 *   5. Add data-i18n-content="key" to <meta> tags (description, og:*)
 *   6. Use window.i18n.t('key') in JS for programmatic translations
 *
 * Language comes from ?lang=de|en first, then localStorage, then German.
 *
 * The engine loads after componentsLoaded event, so shared components are translated too.
 */
(function () {
  'use strict';

  const DEFAULT_LANG = 'de';
  const SUPPORTED = ['de', 'en'];
  const STORAGE_KEY = 'prunex_lang';
  const SITE_ORIGIN = 'https://prunex.ai';
  let translations = {};
  let currentLang = DEFAULT_LANG;

  // ?lang=de|en in the URL wins, so each language has its own crawlable URL
  // (used by hreflang and the sitemap). Then the visitor's saved choice.
  function getUrlLang() {
    try {
      var lang = new URLSearchParams(window.location.search).get('lang');
      return SUPPORTED.indexOf(lang) !== -1 ? lang : null;
    } catch (e) {
      return null;
    }
  }

  // Pages built by tools/build.mjs carry data-static-lang: German at /...,
  // English at /en/.... The page itself fixes the language.
  function staticLang() {
    return document.documentElement.getAttribute('data-static-lang');
  }

  function alternateHref(lang) {
    var link = document.querySelector('link[rel="alternate"][hreflang="' + lang + '"]');
    return link ? link.getAttribute('href') : null;
  }

  function getSavedLang() {
    if (staticLang()) return staticLang();
    var fromUrl = getUrlLang();
    if (fromUrl) return fromUrl;
    try {
      var saved = localStorage.getItem(STORAGE_KEY);
      return SUPPORTED.indexOf(saved) !== -1 ? saved : DEFAULT_LANG;
    } catch (e) {
      return DEFAULT_LANG;
    }
  }

  // Pages whose body is written in one language only (blog articles) set
  // <html data-content-lang="en">; their lang attribute and canonical stay fixed.
  function contentLang() {
    return document.documentElement.getAttribute('data-content-lang');
  }

  // Canonical: the German (default) version is the bare URL, English is ?lang=en.
  function updateCanonical() {
    if (contentLang() || staticLang()) return;
    var url = SITE_ORIGIN + window.location.pathname.replace(/index\.html$/, '');
    if (currentLang !== DEFAULT_LANG) url += '?lang=' + currentLang;
    var link = document.querySelector('link[rel="canonical"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'canonical';
      document.head.appendChild(link);
    }
    link.href = url;
    var og = document.querySelector('meta[property="og:url"]');
    if (og) og.setAttribute('content', url);
  }

  // Keep ?lang in the address bar after a switch, so a shared link opens in
  // the same language.
  function updateUrlParam() {
    try {
      var params = new URLSearchParams(window.location.search);
      if (currentLang === DEFAULT_LANG) params.delete('lang');
      else params.set('lang', currentLang);
      var q = params.toString();
      history.replaceState(null, '', window.location.pathname + (q ? '?' + q : '') + window.location.hash);
    } catch (e) { /* silent */ }
  }

  function saveLang(lang) {
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch (e) { /* silent */ }
  }

  function getBasePath() {
    // The site is served from the domain root (prunex.ai). Pages live at
    // /pages/... (German) and /en/pages/... (English), so a relative base
    // would point at the wrong folder.
    return '/';
  }

  async function loadTranslations(lang) {
    var basePath = getBasePath();
    var url = basePath + 'resources/i18n/' + lang + '.json';
    try {
      var response = await fetch(url);
      if (!response.ok) throw new Error('Failed to load ' + url);
      return await response.json();
    } catch (error) {
      console.error('i18n load error:', error);
      return {};
    }
  }

  function t(key) {
    if (!key) return '';
    var parts = key.split('.');
    var value = translations;
    for (var i = 0; i < parts.length; i++) {
      if (value && typeof value === 'object' && parts[i] in value) {
        value = value[parts[i]];
      } else {
        return key; // fallback to key
      }
    }
    return typeof value === 'string' ? value : key;
  }

  function applyTranslations() {
    // Text content
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      var key = el.getAttribute('data-i18n');
      var val = t(key);
      if (val !== key) el.textContent = val;
    });

    // HTML content (for elements with embedded tags)
    document.querySelectorAll('[data-i18n-html]').forEach(function (el) {
      var key = el.getAttribute('data-i18n-html');
      var val = t(key);
      if (val !== key) el.innerHTML = val;
    });

    // Placeholders
    document.querySelectorAll('[data-i18n-placeholder]').forEach(function (el) {
      var key = el.getAttribute('data-i18n-placeholder');
      var val = t(key);
      if (val !== key) el.placeholder = val;
    });

    // Aria-labels
    document.querySelectorAll('[data-i18n-label]').forEach(function (el) {
      var key = el.getAttribute('data-i18n-label');
      var val = t(key);
      if (val !== key) el.setAttribute('aria-label', val);
    });

    // <title> and meta tags (description, og:title, og:description)
    document.querySelectorAll('[data-i18n-content]').forEach(function (el) {
      var key = el.getAttribute('data-i18n-content');
      var val = t(key);
      if (val !== key) el.setAttribute('content', val);
    });

    // Update html lang attribute
    document.documentElement.lang = contentLang() || currentLang;
    var ogLocale = document.querySelector('meta[property="og:locale"]');
    if (ogLocale && !contentLang()) ogLocale.setAttribute('content', currentLang === 'de' ? 'de_DE' : 'en_GB');
    updateCanonical();

    // Update switcher button state
    updateSwitcherUI();
  }

  function updateSwitcherUI() {
    var btns = document.querySelectorAll('.lang-btn');
    btns.forEach(function (btn) {
      var lang = btn.getAttribute('data-lang');
      btn.classList.toggle('active', lang === currentLang);
    });
  }

  async function switchLanguage(lang) {
    if (lang === currentLang && Object.keys(translations).length > 0) return;
    currentLang = lang;
    saveLang(lang);
    updateUrlParam();
    translations = await loadTranslations(lang);
    applyTranslations();
    // Dispatch event for dynamic components (assessment, demo chat)
    document.dispatchEvent(new CustomEvent('languageChanged', { detail: { lang: lang } }));
  }

  function initSwitcher() {
    document.addEventListener('click', function (e) {
      var btn = e.target.closest('.lang-btn');
      if (!btn) return;
      var lang = btn.getAttribute('data-lang');
      if (!lang) return;
      // On built pages the switch is a link to the other language's page.
      if (btn.tagName === 'A') { saveLang(lang); return; }
      switchLanguage(lang);
    });
  }

  // Old links like /pages/offerings.html?lang=en now have their own page:
  // send them there, and drop a ?lang that matches the page.
  function redirectOldLangParam() {
    var wanted = getUrlLang();
    if (!wanted || !staticLang()) return false;
    if (wanted !== staticLang()) {
      var target = alternateHref(wanted);
      if (target) {
        // Same site, so keep the current host (also works on a local preview).
        var path = new URL(target, window.location.href).pathname;
        window.location.replace(path + window.location.hash);
        return true;
      }
    }
    try {
      var params = new URLSearchParams(window.location.search);
      params.delete('lang');
      var q = params.toString();
      history.replaceState(null, '', window.location.pathname + (q ? '?' + q : '') + window.location.hash);
    } catch (e) { /* silent */ }
    return false;
  }

  if (redirectOldLangParam()) return;

  async function init() {
    currentLang = getSavedLang();
    if (getUrlLang()) saveLang(currentLang);
    translations = await loadTranslations(currentLang);
    applyTranslations();
    initSwitcher();
    // Dispatch initial load event so dynamic components can initialize
    document.dispatchEvent(new CustomEvent('languageChanged', { detail: { lang: currentLang } }));
  }

  // Wait for components to be loaded first
  document.addEventListener('componentsLoaded', function () {
    init();
  });

  // Expose API for JS files
  window.i18n = {
    t: function (key) { return t(key); },
    switchLanguage: switchLanguage,
    getCurrentLang: function () { return currentLang; },
    onReady: function (callback) {
      if (Object.keys(translations).length > 0) {
        callback();
      } else {
        document.addEventListener('languageChanged', function handler() {
          document.removeEventListener('languageChanged', handler);
          callback();
        });
      }
    }
  };
})();

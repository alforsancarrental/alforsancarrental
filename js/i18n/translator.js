const DICTIONARY_CACHE = new Map();

function getBasePath() {
  const path = window.location.pathname;
  if (path.includes('/pages/') || path.includes('/portal/') || path.includes('/admin/')) {
    return '../js/i18n';
  }
  return './js/i18n';
}

export async function loadDictionary(lang = 'en') {
  const normalized = lang === 'ar' ? 'ar' : 'en';
  if (DICTIONARY_CACHE.has(normalized)) {
    return DICTIONARY_CACHE.get(normalized);
  }

  const base = getBasePath();
  const res = await fetch(`${base}/${normalized}.json`, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Failed to load ${normalized}.json dictionary`);
  }

  const dict = await res.json();
  DICTIONARY_CACHE.set(normalized, dict);
  return dict;
}

export function applyLanguageDirection(lang = 'en') {
  const normalized = lang === 'ar' ? 'ar' : 'en';
  const html = document.documentElement;
  html.setAttribute('lang', normalized);
  html.setAttribute('dir', normalized === 'ar' ? 'rtl' : 'ltr');
}

export function translateDom(dict) {
  if (!dict) return;

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (key && Object.prototype.hasOwnProperty.call(dict, key)) {
      el.textContent = dict[key];
    }
  });

  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const key = el.getAttribute('data-i18n-placeholder');
    if (key && Object.prototype.hasOwnProperty.call(dict, key)) {
      el.setAttribute('placeholder', dict[key]);
    }
  });
}

export async function setActiveLanguage(lang = 'en') {
  const normalized = lang === 'ar' ? 'ar' : 'en';
  localStorage.setItem('alforsan_lang', normalized);
  applyLanguageDirection(normalized);

  try {
    const dict = await loadDictionary(normalized);
    translateDom(dict);
    return dict;
  } catch (err) {
    console.warn('Translation dictionary warning:', err.message);
    return null;
  }
}

export async function initTranslator() {
  const savedLang = localStorage.getItem('alforsan_lang') || 'en';
  const dict = await setActiveLanguage(savedLang);

  window.addEventListener('alforsan:languageChange', async (event) => {
    const nextLang = event.detail || localStorage.getItem('alforsan_lang') || 'en';
    await setActiveLanguage(nextLang);
  });

  return dict;
}

export function formatLocalizedDate(dateInput, lang = null) {
  const activeLang = lang || localStorage.getItem('alforsan_lang') || 'en';
  const locale = activeLang === 'ar' ? 'ar-AE' : 'en-AE';
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
}
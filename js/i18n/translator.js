const DICTIONARY_CACHE = new Map();
const ORIGINAL_TEXT = new WeakMap();
const ORIGINAL_ATTRIBUTES = new WeakMap();
let activeDictionary = null;
let translationObserver = null;
let regionNames = null;

const TRANSLATABLE_ATTRIBUTES = ['placeholder', 'title', 'aria-label', 'alt'];

function getTextTranslation(text, translations) {
  if (Object.prototype.hasOwnProperty.call(translations, text)) {
    return translations[text];
  }
  if (document.documentElement.lang !== 'ar') return null;

  const vehicleCount = text.match(/^(\d+) Vehicles? Found$/);
  if (vehicleCount) {
    const count = Number(vehicleCount[1]);
    const label = count === 1 ? 'سيارة متاحة' : count === 2 ? 'سيارتان متاحتان' : 'سيارات متاحة';
    return `${vehicleCount[1]} ${label}`;
  }

  const passengers = text.match(/^(\d+) Passengers$/);
  if (passengers) return `${passengers[1]} ركاب`;

  const seats = text.match(/^(\d+) seats$/i);
  if (seats) return `${seats[1]} مقاعد`;

  const bags = text.match(/^(\d+)\s+Bags?$/i);
  if (bags) {
    const count = Number(bags[1]);
    const label = count === 1 ? 'حقيبة' : count === 2 ? 'حقيبتان' : 'حقائب';
    return `${bags[1]} ${label}`;
  }

  const vehicleClass = text.match(/^(.+) · (\d{4})$/);
  if (vehicleClass && Object.prototype.hasOwnProperty.call(translations, vehicleClass[1])) {
    return `${translations[vehicleClass[1]]} · ${vehicleClass[2]}`;
  }

  const vehicleClassWithBullet = text.match(/^(.+) • (\d{4})$/);
  if (vehicleClassWithBullet && Object.prototype.hasOwnProperty.call(translations, vehicleClassWithBullet[1])) {
    return `${translations[vehicleClassWithBullet[1]]} • ${vehicleClassWithBullet[2]}`;
  }

  const extraDistancePrice = text.match(/^(.+) \/ km$/i);
  if (extraDistancePrice) return `${extraDistancePrice[1]} / كم`;

  const mileage = text.match(/^(\d+)\s+km\s*\/\s*day$/i);
  if (mileage) return `${mileage[1]} كم / يوم`;

  const dailyPrice = text.match(/^(.+)\/day$/i);
  if (dailyPrice) return `${dailyPrice[1]} / يوم`;

  const brandedCategory = text.match(/^ALFORSAN (.+)$/i);
  if (brandedCategory) {
    const category = brandedCategory[1].replace(/\s+and\s+/i, ' & ').toLowerCase();
    const categoryKey = Object.keys(translations).find((key) => key.toLowerCase() === category);
    if (categoryKey) return `الفرسان ${translations[categoryKey]}`;
  }

  const doors = text.match(/^(\d+) Doors$/);
  if (doors) return `${doors[1]} أبواب`;

  const suitcases = text.match(/^(\d+) Suitcases$/);
  if (suitcases) return `${suitcases[1]} حقائب`;

  const bookingCount = text.match(/^(\d+) Bookings$/);
  if (bookingCount) return `${bookingCount[1]} حجوزات`;

  const rentalDays = text.match(/^(\d+) Day\(s\)$/);
  if (rentalDays) return formatArabicDayCount(rentalDays[1]);

  const rentalSummary = text.match(/^(\d+) Days? \((.+)\)$/);
  if (rentalSummary) {
    const tier = Object.prototype.hasOwnProperty.call(translations, rentalSummary[2])
      ? translations[rentalSummary[2]]
      : rentalSummary[2];
    return `${formatArabicDayCount(rentalSummary[1])} (${tier})`;
  }

  const baseRental = text.match(/^Base Rental \((.+)\/day\)$/);
  if (baseRental) return `الإيجار الأساسي (${baseRental[1]} / يوم)`;

  const additionalServices = text.match(/^Additional Services \((\d+)\)$/);
  if (additionalServices) return `الخدمات الإضافية (${additionalServices[1]})`;

  const coupon = text.match(/^Coupon \((.+)\)$/);
  if (coupon) return `قسيمة (${coupon[1]})`;

  const vat = text.match(/^UAE VAT \((\d+(?:\.\d+)?)%\)$/);
  if (vat) return `ضريبة القيمة المضافة في الإمارات (${vat[1]}٪)`;

  const utilization = text.match(/^(\d+)% Active\/Booked$/);
  if (utilization) return `${utilization[1]}٪ نشطة / محجوزة`;

  const galleryView = text.match(/^View (\d+)$/);
  if (galleryView) return `عرض ${galleryView[1]}`;

  const roles = text.match(/^Roles: (.+)$/);
  if (roles) return `الأدوار: ${roles[1]}`;

  const uploadFailure = text.match(/^Account created, but document upload failed: (.+)\. Sign in and retry from Customer Portal > Documents\.$/);
  if (uploadFailure) {
    return `تم إنشاء الحساب، لكن تعذر رفع المستند: ${uploadFailure[1]}. سجّل الدخول وأعد المحاولة من بوابة العملاء > المستندات.`;
  }

  const vehicleTitle = text.match(/^(.+) \((\d{4})\) \| ALFORSAN Car Rental$/);
  if (vehicleTitle) return `${vehicleTitle[1]} (${vehicleTitle[2]}) | الفرسان لتأجير السيارات`;

  return null;
}

function formatArabicDayCount(value) {
  const count = Number(value);
  const remainder = count % 100;
  const unit = count === 1
    ? 'يوم'
    : count === 2
      ? 'يومان'
      : remainder >= 3 && remainder <= 10
        ? 'أيام'
        : 'يوماً';
  return `${value} ${unit}`;
}

function getLocalizedCountryName(name) {
  if (typeof Intl.DisplayNames !== 'function') return null;
  if (!regionNames) {
    const englishNames = new Intl.DisplayNames(['en'], { type: 'region' });
    const arabicNames = new Intl.DisplayNames(['ar-AE'], { type: 'region' });
    regionNames = new Map();

    for (let first = 65; first <= 90; first += 1) {
      for (let second = 65; second <= 90; second += 1) {
        const code = String.fromCharCode(first, second);
        const englishName = englishNames.of(code);
        const arabicName = arabicNames.of(code);
        if (englishName !== code && englishName !== 'Unknown Region' && arabicName !== code) {
          regionNames.set(englishName, arabicName);
        }
      }
    }

    const countryAliases = {
      'Cape Verde': 'CV',
      'Czech Republic': 'CZ',
      'Bosnia and Herzegovina': 'BA',
      'Democratic Republic of the Congo': 'CD',
      'Ivory Coast': 'CI',
      Iran: 'IR',
      Myanmar: 'MM',
      'North Korea': 'KP',
      Russia: 'RU',
      'South Korea': 'KR',
      Syria: 'SY',
      Taiwan: 'TW',
      Tanzania: 'TZ',
      Turkey: 'TR',
      Vietnam: 'VN'
    };
    Object.entries(countryAliases).forEach(([country, code]) => {
      regionNames.set(country, arabicNames.of(code));
    });
  }

  return regionNames.get(name) || null;
}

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
  if (!dict || !document.body) return;
  activeDictionary = dict;

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (key && Object.prototype.hasOwnProperty.call(dict, key) && el.textContent !== dict[key]) {
      el.textContent = dict[key];
    }
  });

  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const key = el.getAttribute('data-i18n-placeholder');
    if (key && Object.prototype.hasOwnProperty.call(dict, key) && el.getAttribute('placeholder') !== dict[key]) {
      el.setAttribute('placeholder', dict[key]);
    }
  });

  const textTranslations = dict.__text || {};
  const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
  let textNode;
  while ((textNode = walker.nextNode())) {
    const parent = textNode.parentElement;
    if (!parent || parent.closest('[data-i18n]') || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(parent.tagName)) {
      continue;
    }

    if (!ORIGINAL_TEXT.has(textNode)) {
      ORIGINAL_TEXT.set(textNode, textNode.nodeValue);
    }
    const original = ORIGINAL_TEXT.get(textNode);
    const normalized = original.trim().replace(/\s+/g, ' ');
    const isCountryOption = parent.tagName === 'OPTION' &&
      ['regNationality', 'regIdCountry', 'regLicenceCountry'].includes(parent.parentElement?.id);
    const translated = getTextTranslation(normalized, textTranslations) ||
      (document.documentElement.lang === 'ar' && isCountryOption
        ? getLocalizedCountryName(normalized)
        : null);

    const leading = original.match(/^\s*/)[0];
    const trailing = original.match(/\s*$/)[0];
    const value = translated
      ? `${leading}${translated}${trailing}`
      : original;
    if (textNode.nodeValue !== value) textNode.nodeValue = value;
  }

  document.documentElement.querySelectorAll('*').forEach((el) => {
    TRANSLATABLE_ATTRIBUTES.forEach((attribute) => {
      if (!el.hasAttribute(attribute)) return;
      if (attribute === 'placeholder' && el.hasAttribute('data-i18n-placeholder')) return;
      let originals = ORIGINAL_ATTRIBUTES.get(el);
      if (!originals) {
        originals = new Map();
        ORIGINAL_ATTRIBUTES.set(el, originals);
      }
      if (!originals.has(attribute)) {
        originals.set(attribute, el.getAttribute(attribute));
      }

      const original = originals.get(attribute);
      const key = original.trim().replace(/\s+/g, ' ');
      const translated = getTextTranslation(key, textTranslations);
      const value = translated || original;
      if (el.getAttribute(attribute) !== value) {
        el.setAttribute(attribute, value);
      }
    });
  });

  if (!translationObserver) {
    translationObserver = new MutationObserver(() => {
      if (activeDictionary) translateDom(activeDictionary);
    });
    translationObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: TRANSLATABLE_ATTRIBUTES,
      childList: true,
      characterData: true,
      subtree: true
    });
  }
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
import { APP_CONFIG } from '../config/env.js';
import { getCurrentUserContext, logoutUser } from '../services/authService.js';
import { initTranslator, applyLanguageDirection } from '../i18n/translator.js';

export function initNavbar() {
  const mobileToggle = document.getElementById('mobileMenuToggle');
  const navLinks = document.getElementById('primaryNavLinks');
  const currencySelect = document.getElementById('currencySwitcher');
  const langSelect = document.getElementById('languageSwitcher');

  if (mobileToggle && navLinks) {
    mobileToggle.addEventListener('click', () => {
      const expanded = mobileToggle.getAttribute('aria-expanded') === 'true';
      mobileToggle.setAttribute('aria-expanded', String(!expanded));
      navLinks.classList.toggle('open');
    });
  }

  // Currency persistence & broadcast event
  const savedCurrency = localStorage.getItem('alforsan_currency') || APP_CONFIG.DEFAULT_CURRENCY;
  if (currencySelect) {
    currencySelect.value = savedCurrency;
    currencySelect.addEventListener('change', (e) => {
      localStorage.setItem('alforsan_currency', e.target.value);
      window.dispatchEvent(new CustomEvent('alforsan:currencyChange', { detail: e.target.value }));
    });
  }

  // Language & RTL direction persistence + dictionary translation
  const savedLang = localStorage.getItem('alforsan_lang') || 'en';
  applyLanguageDirection(savedLang);
  initTranslator();

  if (langSelect) {
    langSelect.value = savedLang;
    langSelect.addEventListener('change', (e) => {
      const lang = e.target.value;
      localStorage.setItem('alforsan_lang', lang);
      applyLanguageDirection(lang);
      window.dispatchEvent(new CustomEvent('alforsan:languageChange', { detail: lang }));
    });
  }

  syncAuthNavButton();
}

async function syncAuthNavButton() {
  const loginLink = document.querySelector('.nav-actions a[href*="login.html"]');
  if (!loginLink) return;

  const context = await getCurrentUserContext();
  if (!context) return;

  const isNested = window.location.pathname.includes('/pages/') ||
                   window.location.pathname.includes('/portal/') ||
                   window.location.pathname.includes('/admin/');
  const prefix = isNested ? '../' : '';

  const targetHref = context.isStaff
    ? `${prefix}admin/dashboard.html`
    : `${prefix}portal/dashboard.html`;
  const targetLabel = context.isStaff ? 'Admin Panel' : 'My Portal';

  loginLink.href = targetHref;
  loginLink.textContent = targetLabel;
  loginLink.classList.remove('btn--outline-gold');
  loginLink.classList.add('btn--gold');

  const signOutBtn = document.createElement('button');
  signOutBtn.type = 'button';
  signOutBtn.className = 'btn btn--outline-gold';
  signOutBtn.style.padding = '0.52rem 0.9rem';
  signOutBtn.textContent = 'Sign Out';
  signOutBtn.addEventListener('click', () => logoutUser(`${prefix}index.html`));
  loginLink.insertAdjacentElement('afterend', signOutBtn);
}

export function applyDirection(lang) {
  applyLanguageDirection(lang);
}

export function formatPrice(amountInAED) {
  const code = localStorage.getItem('alforsan_currency') || APP_CONFIG.DEFAULT_CURRENCY;
  const currency = APP_CONFIG.SUPPORTED_CURRENCIES[code] || APP_CONFIG.SUPPORTED_CURRENCIES.AED;
  const converted = amountInAED * currency.rate;
  const locale = (localStorage.getItem('alforsan_lang') || 'en') === 'ar' ? 'ar-AE' : 'en-AE';
  const formatted = converted.toLocaleString(locale, {
    minimumFractionDigits: currency.decimals,
    maximumFractionDigits: currency.decimals
  });
  return `${currency.symbol} ${formatted}`;
}
export function initAnalytics(measurementId = '') {
  if (!measurementId || !/^G-[A-Z0-9]+$/i.test(measurementId)) {
    return;
  }

  if (document.getElementById('alforsan-ga-script')) {
    return;
  }

  const script = document.createElement('script');
  script.id = 'alforsan-ga-script';
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  document.head.appendChild(script);

  window.dataLayer = window.dataLayer || [];
  function gtag() {
    window.dataLayer.push(arguments);
  }
  window.gtag = gtag;
  gtag('js', new Date());
  gtag('config', measurementId, { anonymize_ip: true });
}

export function trackEvent(eventName, params = {}) {
  if (typeof window.gtag === 'function') {
    window.gtag('event', eventName, params);
  }
}

export async function shareCurrentPage({ title = 'ALFORSAN Car Rental', text = '' } = {}) {
  const shareData = {
    title,
    text: text || document.querySelector('meta[name="description"]')?.content || title,
    url: window.location.href
  };

  if (navigator.share) {
    await navigator.share(shareData);
    return { method: 'native' };
  }

  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(shareData.url);
    return { method: 'clipboard', url: shareData.url };
  }

  return { method: 'fallback', url: shareData.url };
}
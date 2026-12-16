import { initNavbar } from './navbar.js';

export function renderSubpageShell({
  title,
  eyebrow,
  subtitle,
  bodyHtml,
  activeNav = ''
}) {
  const root = document.getElementById('subpageRoot');
  if (!root) return;

  root.innerHTML = `
    <header class="site-header">
      <div class="container navbar">
        <a href="../index.html" class="brand-logo" aria-label="ALFORSAN Car Rental Home">
          <div class="brand-logo__mark">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#D4AF37" stroke-width="2">
              <polygon points="12 2 19 21 12 17 5 21 12 2"></polygon>
            </svg>
          </div>
          <div class="brand-logo__text">
            <span class="brand-logo__name">ALFORSAN</span>
            <span class="brand-logo__tagline">Car Rental</span>
          </div>
        </a>

        <nav class="nav-links" id="primaryNavLinks" aria-label="Main Navigation">
          <a href="../index.html">Home</a>
          <a href="cars.html" class="${activeNav === 'cars' ? 'active' : ''}">Our Cars</a>
          <div class="nav-dropdown">
            <a href="services.html" class="${activeNav === 'services' ? 'active' : ''}">Services ▾</a>
            <div class="nav-dropdown__menu">
              <a href="airport-delivery.html">Airport Delivery</a>
              <a href="monthly-rental.html">Monthly Rental</a>
              <a href="long-term-rental.html">Long-Term Rental</a>
              <a href="corporate-rental.html">Corporate Rental</a>
            </div>
          </div>
          <a href="offers.html" class="${activeNav === 'offers' ? 'active' : ''}">Special Offers</a>
          <a href="about.html" class="${activeNav === 'about' ? 'active' : ''}">About Us</a>
          <a href="contact.html" class="${activeNav === 'contact' ? 'active' : ''}">Contact</a>
        </nav>

        <div class="nav-actions">
          <select id="currencySwitcher" class="nav-select" aria-label="Select Currency">
            <option value="AED">AED</option>
            <option value="USD">USD</option>
            <option value="EUR">EUR</option>
            <option value="GBP">GBP</option>
            <option value="IQD">IQD</option>
          </select>
          <select id="languageSwitcher" class="nav-select" aria-label="Select Language">
            <option value="en">EN</option>
            <option value="ar">العربية</option>
          </select>
          <a href="login.html" class="btn btn--outline-gold" style="padding: 0.52rem 1.05rem;">Login</a>
          <button class="mobile-toggle" id="mobileMenuToggle" aria-label="Toggle Menu" aria-expanded="false">☰</button>
        </div>
      </div>
    </header>

    <section class="page-banner">
      <div class="container">
        <span class="section-eyebrow">${eyebrow}</span>
        <h1 class="section-title" style="margin-bottom: 0.65rem;">${title}</h1>
        <p class="section-subtitle" style="max-width: 680px;">${subtitle}</p>
      </div>
    </section>

    <main>
      ${bodyHtml}
    </main>

    <footer class="site-footer">
      <div class="container">
        <div class="footer-grid">
          <div>
            <h4 class="footer-heading">ALFORSAN CAR RENTAL</h4>
            <p style="font-size: 0.9rem;">International &amp; UAE luxury, executive, and everyday mobility solutions.</p>
          </div>
          <div>
            <h4 class="footer-heading">Rentals</h4>
            <ul class="footer-links">
              <li><a href="cars.html">Our Cars</a></li>
              <li><a href="booking.html">Online Booking</a></li>
              <li><a href="monthly-rental.html">Monthly Rental</a></li>
              <li><a href="long-term-rental.html">Long-Term Rental</a></li>
              <li><a href="corporate-rental.html">Corporate Rental</a></li>
            </ul>
          </div>
          <div>
            <h4 class="footer-heading">Support &amp; Policies</h4>
            <ul class="footer-links">
              <li><a href="airport-delivery.html">Airport Delivery</a></li>
              <li><a href="faq.html">FAQ</a></li>
              <li><a href="terms.html">Terms &amp; Conditions</a></li>
              <li><a href="privacy.html">Privacy Policy</a></li>
              <li><a href="cancellation.html">Cancellation Policy</a></li>
            </ul>
          </div>
          <div>
            <h4 class="footer-heading">Portals</h4>
            <ul class="footer-links">
              <li><a href="contact.html">Contact Us</a></li>
              <li><a href="login.html">Login</a></li>
              <li><a href="register.html">Customer Registration</a></li>
              <li><a href="../portal/dashboard.html">Customer Portal</a></li>
              <li><a href="../admin/dashboard.html">Admin Dashboard</a></li>
            </ul>
          </div>
        </div>
        <div class="footer-bottom">
          <p>&copy; 2026 ALFORSAN CAR RENTAL. All rights reserved.</p>
          <p>UAE • International Operations</p>
        </div>
      </div>
    </footer>

    <a
      href="https://wa.me/971500000000?text=Hello%20ALFORSAN%2C%20I%20would%20like%20assistance."
      target="_blank"
      rel="noopener noreferrer"
      class="whatsapp-float"
      aria-label="WhatsApp Support"
    >WA</a>
  `;

  initNavbar();
}
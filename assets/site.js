/* Elevate Learning — shared page chrome + small UI helpers. */
(function () {
  'use strict';
  var NAV = [
    ['index.html', 'Home'],
    ['subjects.html', 'Subjects'],
    ['how-it-works.html', 'How It Works'],
    ['pricing.html', 'Pricing'],
    ['become-a-tutor.html', 'Become a Tutor'],
    ['signin.html', 'Sign In']
  ];

  function renderChrome(current) {
    var header = document.querySelector('header.site');
    if (header) {
      var links = NAV.map(function (n) {
        var cur = n[0] === current ? ' aria-current="page"' : '';
        return '<a href="' + n[0] + '"' + cur + '>' + n[1] + '</a>';
      }).join('');
      header.innerHTML =
        '<div class="bar"><a class="brand" href="index.html">Elevate<em>.</em> Learning</a>' +
        '<nav class="main" aria-label="Main">' + links + '</nav></div>';
      initReveals();
    }
    var footer = document.querySelector('footer.site');
    if (footer) {
      footer.innerHTML =
        '<div class="bar"><p><strong>Elevate Learning</strong> (provisional brand) — one-on-one online K–12 tutoring, Texas first.</p>' +
        '<p>Demo build: all data on this site is synthetic. Payments run in Stripe <strong>test mode</strong> only. ' +
        'W-9 forms and payment details are handled by secure external providers — never on this site.</p>' +
        '<p><a href="faq.html">FAQ</a> · <a href="about.html">About</a> · <a href="contact.html">Contact</a> · <a href="find-a-tutor.html">Find a Tutor</a></p>' +
        '<p>Policies (DRAFT — pending legal review): <a href="privacy.html">Privacy</a> · <a href="terms.html">Terms</a> · ' +
        '<a href="safeguarding.html">Child Safeguarding</a> · <a href="cancellation.html">Cancellation &amp; Refunds</a></p></div>';
    }
  }

  /* Scroll reveals (MOTION_SPEC M1): fade + 12px rise, 420ms, stagger ≤80ms.
   * Reduced-motion users and no-IntersectionObserver browsers get the final
   * state immediately — content is never hidden from them. */
  function initReveals() {
    var els = document.querySelectorAll('.reveal');
    if (!els.length) return;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || !('IntersectionObserver' in window)) {
      els.forEach(function (e) { e.classList.add('in'); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en, i) {
        if (en.isIntersecting) {
          en.target.style.transitionDelay = (i * 80) + 'ms';
          en.target.classList.add('in');
          io.unobserve(en.target);
        }
      });
    }, { threshold: 0.15 });
    els.forEach(function (e) { io.observe(e); });
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(n) { return '$' + Number(n).toFixed(2); }

  /* Show validation errors: summary box (aria-live) + per-field messages. */
  function showErrors(form, errors) {
    clearErrors(form);
    var keys = Object.keys(errors);
    if (!keys.length) return;
    var box = document.createElement('div');
    box.className = 'form-errors';
    box.setAttribute('role', 'alert');
    box.innerHTML = '<strong>Please fix the following:</strong><ul>' +
      keys.map(function (k) { return '<li>' + esc(errors[k]) + '</li>'; }).join('') + '</ul>';
    form.prepend(box);
    keys.forEach(function (k) {
      var input = form.elements[k];
      if (input && input.setAttribute) {
        input.setAttribute('aria-invalid', 'true');
        var msg = document.createElement('p');
        msg.className = 'error-text';
        msg.textContent = errors[k];
        var field = input.closest('.field') || input.parentElement;
        if (field) field.appendChild(msg);
      }
    });
    box.focus && box.setAttribute('tabindex', '-1');
    box.focus && box.focus();
  }
  function clearErrors(form) {
    form.querySelectorAll('.form-errors, .error-text').forEach(function (el) { el.remove(); });
    form.querySelectorAll('[aria-invalid]').forEach(function (el) { el.removeAttribute('aria-invalid'); });
  }
  function showSuccess(form, text) {
    clearErrors(form);
    var box = document.createElement('div');
    box.className = 'form-success';
    box.setAttribute('role', 'status');
    box.textContent = text;
    form.prepend(box);
  }

  /* Truthful confirmation suffix: when no live backend is connected the
   * demo must say so — nothing was sent, booked, or charged for real. */
  function demoSuffix() {
    var isLocal = !window.ElevateData || window.ElevateData.mode() !== 'supabase';
    return isLocal
      ? ' DEMO ONLY: saved on this device only — nothing was sent, booked, or charged.'
      : '';
  }
  function initials(name) {
    var clean = String(name || '?').replace(/\([^)]*\)/g, '').trim();
    var words = clean.split(/\s+/).filter(function (w) { return /[A-Za-z]/.test(w.charAt(0)); });
    return words.slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join('') || '?';
  }

  window.ElevateUI = { renderChrome: renderChrome, esc: esc, money: money, showErrors: showErrors, showSuccess: showSuccess, clearErrors: clearErrors, demoSuffix: demoSuffix, initials: initials };
})();

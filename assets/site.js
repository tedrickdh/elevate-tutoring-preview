/* Elevate Learning — shared page chrome + small UI helpers. */
(function () {
  'use strict';
  var NAV = [
    ['index.html', 'Home'],
    ['services.html', 'Services'],
    ['pricing.html', 'Pricing'],
    ['faq.html', 'FAQ'],
    ['find-a-tutor.html', 'Find a Tutor'],
    ['become-a-tutor.html', 'Become a Tutor'],
    ['parent.html', 'Parent Dashboard'],
    ['tutor.html', 'Tutor Dashboard'],
    ['admin.html', 'Admin']
  ];

  function renderChrome(current) {
    var header = document.querySelector('header.site');
    if (header) {
      var links = NAV.map(function (n) {
        var cur = n[0] === current ? ' aria-current="page"' : '';
        return '<a href="' + n[0] + '"' + cur + '>' + n[1] + '</a>';
      }).join('');
      header.innerHTML =
        '<div class="bar"><a class="brand" href="index.html">Elevate <span>Learning</span></a>' +
        '<nav class="main" aria-label="Main">' + links + '</nav></div>';
    }
    var footer = document.querySelector('footer.site');
    if (footer) {
      footer.innerHTML =
        '<div class="bar"><p><strong>Elevate Learning</strong> (provisional brand) — one-on-one online K–12 tutoring, Texas first.</p>' +
        '<p>Demo build: all data on this site is synthetic. Payments run in Stripe <strong>test mode</strong> only. ' +
        'W-9 forms and payment details are handled by secure external providers — never on this site.</p>' +
        '<p><a href="faq.html">FAQ</a> · <a href="pricing.html">Pricing</a> · <a href="become-a-tutor.html">Become a Tutor</a></p></div>';
    }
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

  window.ElevateUI = { renderChrome: renderChrome, esc: esc, money: money, showErrors: showErrors, showSuccess: showSuccess, clearErrors: clearErrors };
})();

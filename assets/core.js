/*
 * Elevate Learning — core business logic.
 * Pure functions + constants. No DOM, no storage. Loaded by the browser
 * (window.ElevateCore) and by the Node test suite (module.exports).
 *
 * HARD RULES encoded here:
 *  - Pricing split always sums: parent price = tutor pay + company share.
 *  - Intake/application forms collect MINIMAL data only. No SSN, no bank
 *    details, no student date of birth — those never touch this app.
 *  - Earnings count COMPLETED sessions only.
 */
(function (global) {
  'use strict';

  /* ---------------- Pricing (per 60-minute session, USD) ---------------- */
  var PRICING = {
    elementary: { label: 'Elementary (K–5)',            parent: 40, tutor: 22, company: 18 },
    middle:     { label: 'Middle School (6–8)',         parent: 45, tutor: 25, company: 20 },
    high:       { label: 'High School (9–12)',          parent: 50, tutor: 30, company: 20 },
    advanced:   { label: 'Advanced / AP / Test Prep',   parent: 60, tutor: 35, company: 25 }
  };
  var LEVELS = Object.keys(PRICING);

  function priceFor(level) {
    var row = PRICING[level];
    if (!row) throw new Error('Unknown level: ' + level);
    return { level: level, label: row.label, parent: row.parent, tutor: row.tutor, company: row.company };
  }

  /* Advertised tutor pay range across all levels (used in recruiting copy). */
  function tutorPayRange() {
    var pays = LEVELS.map(function (l) { return PRICING[l].tutor; });
    return { min: Math.min.apply(null, pays), max: Math.max.apply(null, pays) };
  }

  /* ---------------- Earnings ---------------- */
  /* Only sessions with status 'completed' earn. Returns totals + per-level rows. */
  function computeEarnings(sessions, tutorId) {
    var byLevel = {};
    var total = 0, count = 0;
    (sessions || []).forEach(function (s) {
      if (s.tutorId !== tutorId || s.status !== 'completed') return;
      var row = priceFor(s.level);
      var share = (s.rateTutor != null ? s.rateTutor : row.tutor);
      if (!byLevel[s.level]) byLevel[s.level] = { label: row.label, sessions: 0, amount: 0 };
      byLevel[s.level].sessions += 1;
      byLevel[s.level].amount += share;
      total += share;
      count += 1;
    });
    return { tutorId: tutorId, completedSessions: count, total: total, byLevel: byLevel };
  }

  /* What a parent owes for a set of their sessions (requested/confirmed/completed). */
  function computeParentCharges(sessions, parentId) {
    var total = 0, count = 0;
    (sessions || []).forEach(function (s) {
      if (s.parentId !== parentId) return;
      if (s.status === 'cancelled' || s.status === 'declined') return;
      total += (s.priceParent != null ? s.priceParent : priceFor(s.level).parent);
      count += 1;
    });
    return { parentId: parentId, sessions: count, total: total };
  }

  /* ---------------- Session lifecycle ---------------- */
  var SESSION_TRANSITIONS = {
    requested: ['confirmed', 'declined', 'cancelled'],
    confirmed: ['completed', 'cancelled'],
    completed: [],
    declined: [],
    cancelled: []
  };
  function canTransition(from, to) {
    return (SESSION_TRANSITIONS[from] || []).indexOf(to) !== -1;
  }

  /* ---------------- Roles & access ---------------- */
  var ROLES = ['parent', 'tutor', 'admin'];
  /* area -> roles allowed. Anything not listed is denied. */
  var ACCESS = {
    publicSite:      ['parent', 'tutor', 'admin', 'visitor'],
    parentDashboard: ['parent'],
    parentIntake:    ['parent', 'visitor'],
    tutorDashboard:  ['tutor'],
    tutorEarnings:   ['tutor'],
    tutorApply:      ['tutor', 'visitor'],
    adminConsole:    ['admin'],
    screening:       ['admin'],
    credentials:     ['admin'],
    checkout:        ['parent']
  };
  function canAccess(role, area) {
    var allowed = ACCESS[area];
    if (!allowed) return false;
    return allowed.indexOf(role) !== -1;
  }

  /* ---------------- Validation helpers ---------------- */
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  function isEmail(v) { return typeof v === 'string' && EMAIL_RE.test(v.trim()); }
  function nonEmpty(v) { return typeof v === 'string' && v.trim().length > 0; }

  /* Fields this app must NEVER accept, on any form (defense in depth). */
  var FORBIDDEN_FIELDS = ['ssn', 'socialSecurityNumber', 'bankAccount', 'bankRouting', 'accountNumber', 'routingNumber', 'dateOfBirth', 'dob'];
  function containsForbiddenField(obj) {
    if (!obj || typeof obj !== 'object') return null;
    for (var i = 0; i < FORBIDDEN_FIELDS.length; i++) {
      if (Object.prototype.hasOwnProperty.call(obj, FORBIDDEN_FIELDS[i])) return FORBIDDEN_FIELDS[i];
    }
    return null;
  }

  function result(errors) { return { valid: Object.keys(errors).length === 0, errors: errors }; }

  /*
   * Parent intake. Minimal student data by design: first name + grade band
   * only. No DOB, no school name required, no health/records data.
   */
  function validateParentIntake(data) {
    var bad = containsForbiddenField(data);
    if (bad) return result({ _form: 'This form never collects ' + bad + '. Please remove it.' });
    var e = {};
    data = data || {};
    if (!nonEmpty(data.parentName)) e.parentName = 'Your name is required.';
    if (!isEmail(data.parentEmail || '')) e.parentEmail = 'Enter a valid email address.';
    if (!nonEmpty(data.studentFirstName)) e.studentFirstName = "Student's first name is required.";
    if (LEVELS.indexOf(data.level) === -1) e.level = 'Choose a level.';
    if (!nonEmpty(data.subject)) e.subject = 'Choose or enter a subject.';
    if (data.guardianConfirmed !== true) e.guardianConfirmed = 'Please confirm you are the parent or legal guardian.';
    if (data.termsAccepted !== true) e.termsAccepted = 'Please accept the terms to continue.';
    return result(e);
  }

  /* Tutor application. Rates are negotiated; acknowledging the contractor
   * terms (no guaranteed hours, no exclusivity) is required. */
  function validateTutorApplication(data) {
    var bad = containsForbiddenField(data);
    if (bad) return result({ _form: 'This form never collects ' + bad + '. W-9 and payment details are handled by secure external providers later.' });
    var e = {};
    data = data || {};
    if (!nonEmpty(data.fullName)) e.fullName = 'Your name is required.';
    if (!isEmail(data.email || '')) e.email = 'Enter a valid email address.';
    if (!Array.isArray(data.subjects) || data.subjects.length === 0) e.subjects = 'Select at least one subject.';
    if (!Array.isArray(data.levels) || data.levels.length === 0 ||
        !data.levels.every(function (l) { return LEVELS.indexOf(l) !== -1; })) {
      e.levels = 'Select at least one valid level.';
    }
    var types = ['current-teacher', 'former-teacher', 'retired-teacher', 'education-student', 'stem-student', 'specialist'];
    if (types.indexOf(data.experienceType) === -1) e.experienceType = 'Tell us your background.';
    if (typeof data.yearsExperience !== 'number' || isNaN(data.yearsExperience) || data.yearsExperience < 0 || data.yearsExperience > 60) {
      e.yearsExperience = 'Enter years of experience (0–60).';
    }
    if (!nonEmpty(data.bio) || data.bio.trim().length < 40) e.bio = 'Tell families a little about yourself (at least 40 characters).';
    if (data.contractorAck !== true) e.contractorAck = 'Please acknowledge the independent-contractor terms.';
    if (data.backgroundCheckConsent !== true) e.backgroundCheckConsent = 'Please consent to a background check through our secure external provider.';
    return result(e);
  }

  /* Booking request (from Find a Tutor / parent dashboard). */
  function validateBookingRequest(data) {
    var e = {};
    data = data || {};
    if (!nonEmpty(data.tutorId)) e.tutorId = 'Choose a tutor.';
    if (LEVELS.indexOf(data.level) === -1) e.level = 'Choose a level.';
    if (!nonEmpty(data.subject)) e.subject = 'Choose a subject.';
    if (!nonEmpty(data.dateTime)) e.dateTime = 'Pick a date and time.';
    else if (isNaN(Date.parse(data.dateTime))) e.dateTime = 'That date/time is not valid.';
    return result(e);
  }

  /* Credential checklist states (the checks themselves run with external
   * providers; this app only tracks status). */
  var CREDENTIAL_STEPS = ['certification', 'identity', 'backgroundCheck', 'agreement', 'w9'];
  var CREDENTIAL_STATES = ['not-started', 'in-progress', 'verified', 'issue'];
  function validateCredentialState(step, state) {
    return CREDENTIAL_STEPS.indexOf(step) !== -1 && CREDENTIAL_STATES.indexOf(state) !== -1;
  }
  /* A tutor may be booked only when every credential step is verified. */
  function tutorClearedForBooking(credentials) {
    if (!credentials) return false;
    return CREDENTIAL_STEPS.every(function (step) { return credentials[step] === 'verified'; });
  }

  /* Application screening states for the admin console. */
  var APPLICATION_STATES = ['submitted', 'under-review', 'info-requested', 'approved', 'declined'];
  var APPLICATION_TRANSITIONS = {
    'submitted': ['under-review', 'info-requested', 'approved', 'declined'],
    'under-review': ['info-requested', 'approved', 'declined'],
    'info-requested': ['under-review', 'approved', 'declined'],
    'approved': [],
    'declined': []
  };
  function canSetApplicationState(from, to) {
    return (APPLICATION_TRANSITIONS[from] || []).indexOf(to) !== -1;
  }


  /* ---------------- Payment lifecycle (V2) ----------------
   * Payment happens ONLY after tutor acceptance (session 'confirmed').
   * In production the 'paid' state is set by a verified Stripe webhook;
   * the demo simulates that webhook. A paid session that is cancelled
   * moves to 'refunded' (simulated refund in demo). */
  var PAYMENT_STATUSES = ['unpaid', 'pending', 'paid', 'failed', 'refunded'];
  var PAYMENT_TRANSITIONS = {
    unpaid: ['pending', 'paid'],
    pending: ['paid', 'failed'],
    failed: ['pending', 'paid'],
    paid: ['refunded'],
    refunded: []
  };
  function canPaymentTransition(from, to) {
    return (PAYMENT_TRANSITIONS[from] || []).indexOf(to) !== -1;
  }

  /* ---------------- Consent evidence (V2) ----------------
   * Every acceptance records WHICH policy version was accepted and WHEN.
   * Policy texts are DRAFTS pending owner/legal review (see policy pages). */
  var POLICY_VERSION = '2026-12-09-draft-v1';
  var CONSENT_KINDS = ['parent-terms', 'tutor-contractor', 'background-authorization', 'consultation-contact'];

  /* ---------------- Booking rules (V2) ----------------
   * Enforced in the data layer on every booking, in both modes:
   * tutor cleared + qualified, subject/level match, posted availability,
   * America/Chicago wall-clock handling, future slots only, and no
   * double-booking (60-minute sessions may not overlap for one tutor). */
  var BOOKING_TIMEZONE = 'America/Chicago';
  var WEEKDAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

  function parseDateTimeParts(dt) {
    var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(dt || ''));
    if (!m) return null;
    return { y: +m[1], mo: +m[2], d: +m[3], h: +m[4], mi: +m[5] };
  }
  /* Canonical wall-clock key (minutes) — comparable across records. */
  function slotKey(dt) {
    var p = parseDateTimeParts(dt);
    if (!p) return null;
    return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi) / 60000;
  }
  function slotWeekday(dt) {
    var p = parseDateTimeParts(dt);
    if (!p) return null;
    return new Date(Date.UTC(p.y, p.mo - 1, p.d)).getUTCDay();
  }
  /* Convert an America/Chicago wall-clock time to a UTC instant (ms),
   * using Intl so DST is handled correctly. */
  function centralToUtcMs(dt) {
    var p = parseDateTimeParts(dt);
    if (!p) return null;
    var guess = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi);
    try {
      var fmt = new Intl.DateTimeFormat('en-US', {
        timeZone: BOOKING_TIMEZONE, hourCycle: 'h23',
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit'
      });
      var parts = {};
      fmt.formatToParts(new Date(guess)).forEach(function (x) { parts[x.type] = x.value; });
      var asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
      return guess - (asUtc - guess);
    } catch (e) {
      return guess;
    }
  }
  /* Availability entries are display slots like "Mon 4:00 PM". */
  function parseAvailabilitySlot(slot) {
    var m = /^([A-Za-z]{3})\s+(\d{1,2}):(\d{2})\s*([AP]M)$/i.exec(String(slot || '').trim());
    if (!m) return null;
    var day = WEEKDAYS[m[1].slice(0, 1).toUpperCase() + m[1].slice(1, 3).toLowerCase()];
    if (day == null) return null;
    var h = (+m[2]) % 12;
    if (/PM/i.test(m[4])) h += 12;
    return { weekday: day, minutes: h * 60 + (+m[3]) };
  }
  function matchesAvailability(availability, dt) {
    var wd = slotWeekday(dt);
    var p = parseDateTimeParts(dt);
    if (wd == null || !p) return false;
    var mins = p.h * 60 + p.mi;
    return (availability || []).some(function (slot) {
      var s = parseAvailabilitySlot(slot);
      return s && s.weekday === wd && s.minutes === mins;
    });
  }
  function findBookingConflict(sessions, tutorId, dt) {
    var key = slotKey(dt);
    if (key == null) return null;
    var hit = null;
    (sessions || []).forEach(function (s) {
      if (hit || s.tutorId !== tutorId) return;
      if (s.status !== 'requested' && s.status !== 'confirmed') return;
      var k = slotKey(s.dateTime);
      if (k != null && Math.abs(k - key) < 60) hit = s;
    });
    return hit;
  }
  function validateBookingRules(tutors, sessions, data, nowMs) {
    var e = {};
    data = data || {};
    var tutor = (tutors || []).find(function (t) { return t.id === data.tutorId; });
    if (!tutor) { e.tutorId = 'Choose a tutor.'; return result(e); }
    if (!tutorClearedForBooking(tutor.credentials)) e.tutorId = 'That tutor has not completed screening yet and cannot be booked.';
    if (LEVELS.indexOf(data.level) === -1) e.level = 'Choose a level.';
    else if (tutor.levels.indexOf(data.level) === -1) e.level = 'This tutor does not teach that level.';
    if (!nonEmpty(data.subject)) e.subject = 'Choose a subject.';
    else if (tutor.subjects.indexOf(data.subject) === -1) e.subject = 'This tutor does not teach that subject.';
    var instant = centralToUtcMs(data.dateTime);
    if (instant == null) e.dateTime = 'Pick a date and time.';
    else if (instant <= (nowMs == null ? Date.now() : nowMs)) e.dateTime = 'Choose a future date and time (Central).';
    else if (!matchesAvailability(tutor.availability, data.dateTime)) e.dateTime = "That time is not in the tutor's posted availability.";
    else if (findBookingConflict(sessions, data.tutorId, data.dateTime)) e.dateTime = 'The tutor already has a session at that time. Pick another slot.';
    return result(e);
  }

  /* ---------------- Email templates (V2) ----------------
   * Demo mode writes these to the in-app outbox — nothing is really sent. */
  var EMAIL_TEMPLATES = {
    bookingRequested: function (s, tutor) {
      return { subject: 'We received your booking request — Elevate Learning',
        body: 'Your one-on-one ' + s.subject + ' session request with ' + (tutor ? tutor.name : 'your tutor') +
              ' for ' + s.dateTime.replace('T', ' ') + ' (Central) is with the tutor now. ' +
              'You will only be asked to pay after the tutor accepts.' };
    },
    bookingConfirmed: function (s, tutor) {
      return { subject: 'Your tutor accepted — complete payment to confirm',
        body: (tutor ? tutor.name : 'Your tutor') + ' accepted your ' + s.subject + ' session on ' +
              s.dateTime.replace('T', ' ') + ' (Central). Complete payment from your parent dashboard to confirm the booking.' };
    },
    applicationReceived: function (a) {
      return { subject: 'Application received — Elevate Learning',
        body: 'Thanks for applying to tutor with Elevate Learning, ' + a.fullName + '. ' +
              'Our team will review your application and email you the next steps for credential verification and your background check.' };
    },
    consultationReceived: function (r) {
      return { subject: 'We received your consultation request — Elevate Learning',
        body: 'Thanks, ' + r.parentName + '. We received your free consultation request and will reply to ' + r.parentEmail + '.' };
    },
    paymentConfirmed: function (s) {
      return { subject: 'Payment confirmed — Elevate Learning',
        body: 'Payment for your ' + s.subject + ' session on ' + s.dateTime.replace('T', ' ') +
              ' (Central) is confirmed. Your session summary will appear in your dashboard after the session.' };
    }
  };
  function renderEmail(template, a, b) {
    var fn = EMAIL_TEMPLATES[template];
    if (!fn) throw new Error('Unknown email template: ' + template);
    return fn(a, b);
  }

  var api = {
    PRICING: PRICING, LEVELS: LEVELS, ROLES: ROLES,
    SESSION_TRANSITIONS: SESSION_TRANSITIONS,
    PAYMENT_STATUSES: PAYMENT_STATUSES, PAYMENT_TRANSITIONS: PAYMENT_TRANSITIONS,
    POLICY_VERSION: POLICY_VERSION, CONSENT_KINDS: CONSENT_KINDS,
    BOOKING_TIMEZONE: BOOKING_TIMEZONE, EMAIL_TEMPLATES: EMAIL_TEMPLATES,
    CREDENTIAL_STEPS: CREDENTIAL_STEPS, CREDENTIAL_STATES: CREDENTIAL_STATES,
    APPLICATION_STATES: APPLICATION_STATES, FORBIDDEN_FIELDS: FORBIDDEN_FIELDS,
    priceFor: priceFor, tutorPayRange: tutorPayRange,
    computeEarnings: computeEarnings, computeParentCharges: computeParentCharges,
    canTransition: canTransition, canAccess: canAccess,
    canPaymentTransition: canPaymentTransition,
    slotKey: slotKey, slotWeekday: slotWeekday, centralToUtcMs: centralToUtcMs,
    parseAvailabilitySlot: parseAvailabilitySlot, matchesAvailability: matchesAvailability,
    findBookingConflict: findBookingConflict, validateBookingRules: validateBookingRules,
    renderEmail: renderEmail,
    isEmail: isEmail, containsForbiddenField: containsForbiddenField,
    validateParentIntake: validateParentIntake,
    validateTutorApplication: validateTutorApplication,
    validateBookingRequest: validateBookingRequest,
    validateCredentialState: validateCredentialState,
    tutorClearedForBooking: tutorClearedForBooking,
    canSetApplicationState: canSetApplicationState
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.ElevateCore = api;
})(typeof window !== 'undefined' ? window : globalThis);

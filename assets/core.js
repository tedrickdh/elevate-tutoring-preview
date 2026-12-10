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
      if (!byLevel[s.level]) byLevel[s.level] = { label: row.label, sessions: 0, amount: 0 };
      byLevel[s.level].sessions += 1;
      byLevel[s.level].amount += row.tutor;
      total += row.tutor;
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
      total += priceFor(s.level).parent;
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

  var api = {
    PRICING: PRICING, LEVELS: LEVELS, ROLES: ROLES,
    SESSION_TRANSITIONS: SESSION_TRANSITIONS,
    CREDENTIAL_STEPS: CREDENTIAL_STEPS, CREDENTIAL_STATES: CREDENTIAL_STATES,
    APPLICATION_STATES: APPLICATION_STATES, FORBIDDEN_FIELDS: FORBIDDEN_FIELDS,
    priceFor: priceFor, tutorPayRange: tutorPayRange,
    computeEarnings: computeEarnings, computeParentCharges: computeParentCharges,
    canTransition: canTransition, canAccess: canAccess,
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

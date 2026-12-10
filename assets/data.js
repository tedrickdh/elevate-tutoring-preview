/*
 * Elevate Learning — data-access layer (window.ElevateData).
 *
 * ONE API for the whole front-end, two backends:
 *  - "supabase" mode: when assets/config.js carries a Supabase project URL +
 *    anon key (and the supabase-js CDN script loaded), reads/writes go to the
 *    tables defined in supabase/schema.sql. Row Level Security in that schema
 *    is the access control — the anon key is public by design. There is NO
 *    service-role key anywhere in this codebase.
 *  - "local" mode (default): falls back to the localStorage demo store in
 *    assets/store.js, so the site stays fully demonstrable with no backend.
 *
 * Public pages (pricing, tutor directory) render ONLY from this layer —
 * never from hard-coded markup — in both modes.
 *
 * Shape mapping: the app works with the local shapes from store.js; this
 * layer translates to/from the schema's snake_case columns and cents.
 */
(function (global) {
  'use strict';

  /* ================= pure mapping helpers (unit-tested) ================= */
  function dollars(cents) { return Number(cents) / 100; }
  function cents(dollars_) { return Math.round(Number(dollars_) * 100); }

  function labelFor(level) {
    var Core = global.ElevateCore;
    try { return Core.priceFor(level).label; } catch (e) { return level; }
  }

  function pricingRowToLocal(row) {
    return { level: row.level, label: labelFor(row.level),
             parent: dollars(row.parent_cents), tutor: dollars(row.tutor_cents), company: dollars(row.company_cents) };
  }
  function pricingLocalToRow(p) {
    return { level: p.level, parent_cents: cents(p.parent), tutor_cents: cents(p.tutor), company_cents: cents(p.company) };
  }

  var CRED_COLUMNS = {
    certification: 'cert_state', identity: 'identity_state',
    backgroundCheck: 'background_state', agreement: 'agreement_state', w9: 'w9_state'
  };
  function blankCredentials() {
    var c = {};
    Object.keys(CRED_COLUMNS).forEach(function (step) { c[step] = 'not-started'; });
    return c;
  }
  function credentialsFromTutorRow(row) {
    var c = {};
    Object.keys(CRED_COLUMNS).forEach(function (step) { c[step] = row[CRED_COLUMNS[step]] || 'not-started'; });
    return c;
  }
  function credentialsToTutorRow(creds) {
    var r = {};
    Object.keys(CRED_COLUMNS).forEach(function (step) { r[CRED_COLUMNS[step]] = creds[step]; });
    return r;
  }

  /* tutors row (+ optional profiles embed for the display name). */
  function tutorRowToLocal(row) {
    return {
      id: row.id,
      name: row.full_name || (row.profiles && row.profiles.full_name) || 'Tutor',
      experienceType: row.experience_type, yearsExperience: row.years_experience,
      subjects: row.subjects || [], levels: row.levels || [],
      bio: row.bio || '', availability: row.availability || [],
      credentials: credentialsFromTutorRow(row)
    };
  }
  function tutorLocalToRow(t) {
    var row = {
      experience_type: t.experienceType, years_experience: t.yearsExperience,
      subjects: t.subjects || [], levels: t.levels || [],
      bio: t.bio || '', availability: t.availability || []
    };
    var creds = credentialsToTutorRow(t.credentials || blankCredentials());
    Object.keys(creds).forEach(function (k) { row[k] = creds[k]; });
    return row;
  }

  function sessionRowToLocal(row, summariesBySession, studentsById) {
    var st = row.student_id && studentsById ? studentsById[row.student_id] : null;
    return {
      id: row.id, parentId: row.parent_id, tutorId: row.tutor_id,
      studentFirstName: st ? st.first_name : 'Student',
      level: row.level, subject: row.subject,
      dateTime: row.starts_at ? String(row.starts_at).slice(0, 16) : '',
      status: row.status, meetLink: row.meet_link || null,
      priceParent: row.price_parent_cents != null ? dollars(row.price_parent_cents) : null,
      rateTutor: row.rate_tutor_cents != null ? dollars(row.rate_tutor_cents) : null,
      paymentStatus: row.payment_status || 'unpaid',
      summary: summariesBySession && summariesBySession[row.id] ? summariesBySession[row.id] : null
    };
  }
  function sessionLocalToRow(s, studentId) {
    return {
      parent_id: s.parentId, tutor_id: s.tutorId, student_id: studentId || null,
      level: s.level, subject: s.subject,
      starts_at: s.dateTime ? new Date(s.dateTime).toISOString() : new Date().toISOString(),
      status: s.status, meet_link: s.meetLink || null,
      price_parent_cents: s.priceParent != null ? cents(s.priceParent) : null,
      rate_tutor_cents: s.rateTutor != null ? cents(s.rateTutor) : null,
      payment_status: s.paymentStatus || 'unpaid'
    };
  }

  function applicationRowToLocal(row) {
    return {
      id: row.id, status: row.status,
      submittedAt: row.submitted_at ? String(row.submitted_at).slice(0, 10) : '',
      fullName: row.full_name, email: row.email,
      experienceType: row.experience_type, yearsExperience: row.years_experience,
      subjects: row.subjects || [], levels: row.levels || [], bio: row.bio,
      /* Credential tracking starts on the tutor record created at approval;
       * the applications table itself carries no credential columns. */
      credentials: blankCredentials()
    };
  }
  function applicationLocalToRow(a) {
    return {
      full_name: a.fullName, email: a.email, experience_type: a.experienceType,
      years_experience: a.yearsExperience, subjects: a.subjects || [],
      levels: a.levels || [], bio: a.bio, status: a.status || 'submitted'
    };
  }

  /* ================= mode / client ================= */
  var client = null, clientTried = false;
  function supabaseClient() {
    if (clientTried) return client;
    clientTried = true;
    var cfg = global.ElevateConfig || {};
    if (cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY &&
        global.supabase && typeof global.supabase.createClient === 'function') {
      try { client = global.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY); }
      catch (e) { client = null; }
    }
    return client;
  }
  function mode() { return supabaseClient() ? 'supabase' : 'local'; }
  function localStore() { return global.ElevateStore; }
  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  function isUuid(id) { return typeof id === 'string' && UUID_RE.test(id); }
  function warn(what, err) {
    if (global.console && console.warn) console.warn('[ElevateData] ' + what, err || '');
  }

  /* ================= pricing ================= */
  function localPricing() {
    var Core = global.ElevateCore;
    return Core.LEVELS.map(function (l) {
      var p = Core.priceFor(l);
      return { level: l, label: p.label, parent: p.parent, tutor: p.tutor, company: p.company };
    });
  }
  function getPricing() {
    var sb = supabaseClient();
    if (!sb) return Promise.resolve(localPricing());
    return sb.from('pricing').select('level, parent_cents, tutor_cents, company_cents')
      .then(function (res) {
        if (res.error || !res.data || !res.data.length) { warn('pricing read failed; using built-in table', res.error); return localPricing(); }
        var order = global.ElevateCore.LEVELS;
        return res.data.map(pricingRowToLocal).sort(function (a, b) {
          return order.indexOf(a.level) - order.indexOf(b.level);
        });
      })
      .catch(function (err) { warn('pricing read failed; using built-in table', err); return localPricing(); });
  }

  /* ================= tutors (public directory) ================= */
  var TUTOR_COLS = 'id, experience_type, years_experience, subjects, levels, bio, availability, ' +
                   'cert_state, identity_state, background_state, agreement_state, w9_state';
  function getTutors() {
    var sb = supabaseClient();
    if (!sb) return Promise.resolve(localStore().load().tutors);
    return sb.from('tutors').select(TUTOR_COLS + ', profiles(full_name)')
      .then(function (res) { return res.error ? sb.from('tutors').select(TUTOR_COLS) : res; })
      .then(function (res) {
        if (res.error || !res.data) { warn('tutors read failed', res.error); return []; }
        return res.data.map(tutorRowToLocal);
      })
      .catch(function (err) { warn('tutors read failed', err); return []; });
  }

  /* ================= feature flags (V2 P2, off by default) ================= */
  function features() {
    var f = (global.ElevateConfig && global.ElevateConfig.FEATURES) || {};
    return { referrals: !!f.referrals, analytics: !!f.analytics };
  }
  /* Privacy-conscious analytics hook: a no-op unless explicitly enabled in
   * config, and it never sends identifiers — event names only. */
  function trackEvent(name) {
    if (!features().analytics) return;
    if (global.console && console.info) console.info('[ElevateAnalytics]', name);
  }

  /* ================= consent evidence + email outbox (V2) ================= */
  function recordConsent(state, entry) {
    var Core = global.ElevateCore;
    var rec = {
      id: nextId('consent', state.consents || []),
      role: entry.role, kind: entry.kind,
      policyVersion: Core.POLICY_VERSION,
      name: entry.name || '', email: entry.email || '',
      at: new Date().toISOString()
    };
    state.consents = state.consents || [];
    state.consents.push(rec);
    var sb = supabaseClient();
    if (sb) {
      sb.from('consents').insert({
        role: rec.role, kind: rec.kind, policy_version: rec.policyVersion,
        name: rec.name, email: rec.email, accepted_at: rec.at
      }).then(function (res) { if (res.error) warn('consent insert failed', res.error); })
        .catch(function (err) { warn('consent insert failed', err); });
    }
    return rec;
  }

  /* Demo mode: emails are recorded in the outbox, NEVER sent. In Supabase
   * mode they are queued as rows in email_outbox for a future sender. */
  function queueEmail(state, to, template, a, b) {
    var Core = global.ElevateCore;
    var msg = Core.renderEmail(template, a, b);
    var rec = {
      id: nextId('mail', state.outbox || []), to: to, template: template,
      subject: msg.subject, body: msg.body,
      at: new Date().toISOString(), mode: mode()
    };
    var sb = supabaseClient();
    if (sb) {
      sb.from('email_outbox').insert({
        to_email: to, template: template, subject: msg.subject, body: msg.body
      }).then(function (res) { if (res.error) warn('email queue failed', res.error); })
        .catch(function (err) { warn('email queue failed', err); });
    } else {
      state.outbox = state.outbox || [];
      state.outbox.push(rec);
    }
    trackEvent('email_queued');
    return rec;
  }

  /* ================= whole-state (dashboards) ================= */
  function prefsFromLocal() {
    try {
      var s = localStore().load();
      return { currentRole: s.currentRole, currentParentId: s.currentParentId, currentTutorId: s.currentTutorId };
    } catch (e) {
      return { currentRole: 'visitor', currentParentId: null, currentTutorId: null };
    }
  }
  function savePrefsLocal(state) {
    try {
      var s = localStore().load();
      s.currentRole = state.currentRole; s.currentParentId = state.currentParentId; s.currentTutorId = state.currentTutorId;
      localStore().save(s);
    } catch (e) { /* prefs are a convenience only */ }
  }

  function settle(promise, fallback) {
    return Promise.resolve(promise).then(function (res) {
      return (res && !res.error && res.data) ? res.data : fallback;
    }).catch(function () { return fallback; });
  }

  function loadSupabaseState(sb) {
    return Promise.all([
      settle(sb.from('tutors').select(TUTOR_COLS + ', profiles(full_name)'), null)
        .then(function (rows) { return rows ? rows.map(tutorRowToLocal) : getTutors(); }),
      settle(sb.from('applications').select('*'), []),
      settle(sb.from('sessions').select('*'), []),
      settle(sb.from('session_summaries').select('session_id, body'), []),
      settle(sb.from('students').select('id, parent_id, first_name, level'), []),
      settle(sb.from('parents').select('id, profiles(full_name, email)'), []),
      settle(sb.from('consents').select('*'), []),
      settle(sb.from('email_outbox').select('*'), []),
      settle(sb.from('consultations').select('*'), [])
    ]).then(function (r) {
      var tutors = r[0], applications = r[1].map(applicationRowToLocal);
      var summariesBySession = {};
      r[3].forEach(function (s) { summariesBySession[s.session_id] = s.body; });
      var studentsById = {}, studentsByParent = {};
      r[4].forEach(function (s) {
        studentsById[s.id] = s;
        (studentsByParent[s.parent_id] = studentsByParent[s.parent_id] || [])
          .push({ firstName: s.first_name, level: s.level });
      });
      var parents = r[5].map(function (p) {
        return { id: p.id, name: (p.profiles && p.profiles.full_name) || 'Parent',
                 email: (p.profiles && p.profiles.email) || '',
                 students: studentsByParent[p.id] || [] };
      });
      var sessions = r[2].map(function (row) { return sessionRowToLocal(row, summariesBySession, studentsById); });
      var consents = r[6].map(function (c) {
        return { id: c.id, role: c.role, kind: c.kind, policyVersion: c.policy_version,
                 name: c.name || '', email: c.email || '', at: c.accepted_at };
      });
      var outbox = r[7].map(function (m) {
        return { id: m.id, to: m.to_email, template: m.template, subject: m.subject,
                 body: m.body, at: m.created_at, mode: 'supabase' };
      });
      var consultations = r[8].map(function (c) {
        return { id: c.id, kind: c.kind || 'consultation', parentName: c.parent_name,
                 parentEmail: c.parent_email, message: c.message, at: c.created_at };
      });
      var prefs = prefsFromLocal();
      var state = {
        currentRole: prefs.currentRole, currentParentId: prefs.currentParentId, currentTutorId: prefs.currentTutorId,
        parents: parents, tutors: tutors, applications: applications, sessions: sessions, intakes: [],
        consents: consents, outbox: outbox, consultations: consultations
      };
      if (!tutors.some(function (t) { return t.id === state.currentTutorId; }) && tutors.length) {
        state.currentTutorId = tutors[0].id;
      }
      if (!parents.some(function (p) { return p.id === state.currentParentId; }) && parents.length) {
        state.currentParentId = parents[0].id;
      }
      return state;
    });
  }

  function loadState() {
    var sb = supabaseClient();
    if (!sb) return Promise.resolve(localStore().load());
    return loadSupabaseState(sb);
  }

  /* Dashboard mutations in Supabase mode: persist what the schema + RLS
   * support directly (application status, tutor availability/credentials,
   * session status/meet link, session summaries). Records created locally
   * with non-UUID ids are inserted through addApplication/addSession instead. */
  function saveSupabaseState(sb, state) {
    savePrefsLocal(state);
    var ops = [];
    state.applications.forEach(function (a) {
      if (isUuid(a.id)) ops.push(sb.from('applications').update({ status: a.status }).eq('id', a.id));
    });
    state.tutors.forEach(function (t) {
      if (isUuid(t.id)) {
        var row = credentialsToTutorRow(t.credentials || blankCredentials());
        row.availability = t.availability || [];
        ops.push(sb.from('tutors').update(row).eq('id', t.id));
      }
    });
    state.sessions.forEach(function (s) {
      if (isUuid(s.id)) {
        ops.push(sb.from('sessions').update({ status: s.status, meet_link: s.meetLink || null, payment_status: s.paymentStatus || 'unpaid' }).eq('id', s.id));
        if (s.summary) {
          ops.push(sb.from('session_summaries').upsert(
            { session_id: s.id, tutor_id: s.tutorId, body: s.summary }, { onConflict: 'session_id' }));
        }
      }
    });
    return Promise.all(ops.map(function (p) {
      return Promise.resolve(p).then(function (res) { if (res && res.error) warn('save failed', res.error); });
    })).catch(function (err) { warn('save failed', err); });
  }

  function saveState(state) {
    var sb = supabaseClient();
    if (!sb) { localStore().save(state); return Promise.resolve(); }
    return saveSupabaseState(sb, state);
  }

  /* ================= record creation ================= */
  function addApplication(app) {
    var sb = supabaseClient();
    if (!sb) {
      var st = localStore().load();
      st.applications.push(app);
      recordConsent(st, { role: 'tutor', kind: 'tutor-contractor', name: app.fullName, email: app.email });
      recordConsent(st, { role: 'tutor', kind: 'background-authorization', name: app.fullName, email: app.email });
      queueEmail(st, app.email, 'applicationReceived', app);
      localStore().save(st);
      return Promise.resolve(app);
    }
    recordConsent({ consents: [] }, { role: 'tutor', kind: 'tutor-contractor', name: app.fullName, email: app.email });
    recordConsent({ consents: [] }, { role: 'tutor', kind: 'background-authorization', name: app.fullName, email: app.email });
    queueEmail({ outbox: [] }, app.email, 'applicationReceived', app);
    return sb.from('applications').insert(applicationLocalToRow(app)).select().single()
      .then(function (res) {
        if (res.error) { warn('application insert failed', res.error); return app; }
        return applicationRowToLocal(res.data);
      })
      .catch(function (err) { warn('application insert failed', err); return app; });
  }

  /* Booking entry point — enforces the V2 booking rules in BOTH modes
   * (cleared + qualified tutor, subject/level match, posted availability,
   * Central-time future slots, no double-booking), snapshots the parent
   * price + negotiated tutor rate onto the session, and records the
   * confirmation email in the outbox. Resolves { ok, session } or
   * { ok: false, errors }. In Supabase mode the partial unique index on
   * (tutor_id, starts_at) is the atomic backstop for the conflict check. */
  function addSession(state, session) {
    var Core = global.ElevateCore;
    var price = Core.priceFor(session.level);
    session.priceParent = price.parent;
    session.rateTutor = price.tutor;
    session.paymentStatus = 'unpaid';
    var sb = supabaseClient();
    if (!sb) {
      var res = Core.validateBookingRules(state.tutors, state.sessions, session, Date.now());
      if (!res.valid) return Promise.resolve({ ok: false, errors: res.errors });
      state.sessions.push(session);
      var tutor = state.tutors.find(function (t) { return t.id === session.tutorId; });
      var parent = state.parents.find(function (x) { return x.id === session.parentId; });
      queueEmail(state, parent ? parent.email : '', 'bookingRequested', session, tutor);
      localStore().save(state);
      trackEvent('booking_created');
      return Promise.resolve({ ok: true, session: session });
    }
    return getTutors().then(function (tutors) {
      return sb.from('sessions').select('tutor_id, starts_at, status').eq('tutor_id', session.tutorId)
        .then(function (q) {
          var existing = (q.data || []).map(function (row) {
            return { tutorId: row.tutor_id, dateTime: String(row.starts_at).slice(0, 16), status: row.status };
          });
          var res = Core.validateBookingRules(tutors, existing, session, Date.now());
          if (!res.valid) return { ok: false, errors: res.errors };
          return sb.from('sessions').insert(sessionLocalToRow(session, null)).select().single()
            .then(function (ins) {
              if (ins.error) {
                warn('session insert failed', ins.error);
                return { ok: false, errors: { dateTime: 'That slot was just taken. Pick another time.' } };
              }
              var saved = sessionRowToLocal(ins.data, null, null);
              saved.studentFirstName = session.studentFirstName;
              state.sessions.push(saved);
              return { ok: true, session: saved };
            });
        });
    }).catch(function (err) { warn('booking failed', err); return { ok: false, errors: { _form: 'Booking failed. Please try again.' } }; });
  }

  /* Simulated verified-webhook payment events (demo). In production these
   * states are set ONLY by the Stripe webhook handler, never by the browser. */
  function applyPaymentEvent(state, sessionId, eventType) {
    var Core = global.ElevateCore;
    var s = state.sessions.find(function (x) { return x.id === sessionId; });
    if (!s) return false;
    var to = eventType === 'payment_succeeded' ? 'paid' : (eventType === 'payment_failed' ? 'failed' : null);
    if (!to || !Core.canPaymentTransition(s.paymentStatus || 'unpaid', to)) return false;
    s.paymentStatus = to;
    if (to === 'paid') {
      var parent = state.parents.find(function (x) { return x.id === s.parentId; });
      queueEmail(state, parent ? parent.email : '', 'paymentConfirmed', s);
    }
    trackEvent('payment_' + to);
    return true;
  }

  /* Cancellation with the refund rule: a paid session that is cancelled
   * moves its payment to 'refunded' (simulated in demo). */
  function cancelSession(state, sessionId) {
    var Core = global.ElevateCore;
    var s = state.sessions.find(function (x) { return x.id === sessionId; });
    if (!s || !Core.canTransition(s.status, 'cancelled')) return false;
    s.status = 'cancelled';
    if (s.paymentStatus === 'paid' && Core.canPaymentTransition('paid', 'refunded')) {
      s.paymentStatus = 'refunded';
    }
    trackEvent('session_cancelled');
    return true;
  }

  /* Free consultation / contact request (demo outbox flow). Operational
   * capacity for consultations is pending owner confirmation — see README. */
  function addConsultation(state, req) {
    state.consultations = state.consultations || [];
    var rec = Object.assign({ id: nextId('consult', state.consultations), at: new Date().toISOString() }, req);
    state.consultations.push(rec);
    queueEmail(state, req.parentEmail, 'consultationReceived', rec);
    var sb = supabaseClient();
    if (sb) {
      sb.from('consultations').insert({
        kind: rec.kind || 'consultation', parent_name: rec.parentName,
        parent_email: rec.parentEmail, message: rec.message || ''
      }).then(function (res) { if (res.error) warn('consultation insert failed', res.error); })
        .catch(function (err) { warn('consultation insert failed', err); });
    } else {
      localStore().save(state);
    }
    return Promise.resolve(rec);
  }

  /* Parent intake: local mode mutates state exactly as the demo always has.
   * Supabase mode additionally records the student (first name + level only)
   * under the signed-in parent — RLS restricts that insert to the parent
   * themself, so it takes effect once auth is wired at go-live. */
  function addIntake(state, data) {
    var intake = Object.assign(
      { id: nextId('intake', state.intakes), parentId: state.currentParentId }, data);
    state.intakes.push(intake);
    recordConsent(state, { role: 'parent', kind: 'parent-terms', name: data.parentName, email: data.parentEmail });
    var parent = state.parents.find(function (p) { return p.id === state.currentParentId; });
    if (parent) {
      parent.name = data.parentName; parent.email = data.parentEmail;
      parent.students.push({ firstName: data.studentFirstName, level: data.level });
    }
    var sb = supabaseClient();
    if (sb && isUuid(state.currentParentId)) {
      sb.from('students').insert(
        { parent_id: state.currentParentId, first_name: data.studentFirstName, level: data.level })
        .then(function (res) { if (res.error) warn('student insert failed (auth wiring pending)', res.error); })
        .catch(function (err) { warn('student insert failed (auth wiring pending)', err); });
    }
    return intake;
  }

  function resetDemo() {
    if (!supabaseClient()) return Promise.resolve(localStore().reset());
    return loadState();
  }

  function nextId(prefix, list) {
    if (localStore() && localStore().nextId) return localStore().nextId(prefix, list || []);
    return prefix + '-' + Date.now().toString(36);
  }

  var api = {
    mode: mode,
    getPricing: getPricing, getTutors: getTutors,
    loadState: loadState, saveState: saveState,
    addApplication: addApplication, addSession: addSession, addIntake: addIntake,
    addConsultation: addConsultation, applyPaymentEvent: applyPaymentEvent, cancelSession: cancelSession,
    recordConsent: recordConsent, queueEmail: queueEmail, features: features, trackEvent: trackEvent,
    resetDemo: resetDemo, nextId: nextId,
    blankCredentials: blankCredentials, localPricing: localPricing,
    /* exposed for tests */
    pricingRowToLocal: pricingRowToLocal, pricingLocalToRow: pricingLocalToRow,
    credentialsFromTutorRow: credentialsFromTutorRow, credentialsToTutorRow: credentialsToTutorRow,
    tutorRowToLocal: tutorRowToLocal, tutorLocalToRow: tutorLocalToRow,
    sessionRowToLocal: sessionRowToLocal, sessionLocalToRow: sessionLocalToRow,
    applicationRowToLocal: applicationRowToLocal, applicationLocalToRow: applicationLocalToRow
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.ElevateData = api;
})(typeof window !== 'undefined' ? window : globalThis);

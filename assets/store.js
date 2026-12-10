/*
 * Elevate Learning — DEMO data layer (browser only).
 * Persists to localStorage so the MVP is fully demonstrable with no backend.
 * All seed data is SYNTHETIC. No real people, no real children.
 * Production replaces this layer with Supabase (see supabase/schema.sql)
 * behind the same shapes used here.
 */
(function () {
  'use strict';
  var KEY = 'elevate-learning-demo-v1';
  var Core = window.ElevateCore;

  function blankCredentials(state) {
    var c = {};
    Core.CREDENTIAL_STEPS.forEach(function (s) { c[s] = state; });
    return c;
  }

  function seed() {
    return {
      /* Demo sign-in identities (role switcher on dashboard pages). */
      currentRole: 'visitor',
      currentParentId: 'parent-demo',
      currentTutorId: 'tutor-alvarez',

      parents: [
        { id: 'parent-demo', name: 'Demo Parent (Patel)', email: 'demo.parent@example.com',
          students: [{ firstName: 'Ari', level: 'elementary' }, { firstName: 'Mina', level: 'middle' }] }
      ],

      /* Approved tutors visible on Find a Tutor. All fictional. */
      tutors: [
        { id: 'tutor-alvarez', name: 'Ms. Alvarez (Demo)', experienceType: 'current-teacher', yearsExperience: 9,
          subjects: ['Math', 'Science'], levels: ['elementary', 'middle'],
          bio: 'Demo profile. Fourth- and fifth-grade teacher who makes math feel like a puzzle worth solving. Bilingual English/Spanish.',
          availability: ['Mon 4:00 PM', 'Mon 5:30 PM', 'Wed 4:00 PM', 'Sat 10:00 AM'],
          credentials: blankCredentials('verified') },
        { id: 'tutor-okafor', name: 'Mr. Okafor (Demo)', experienceType: 'retired-teacher', yearsExperience: 24,
          subjects: ['Math', 'Physics'], levels: ['high', 'advanced'],
          bio: 'Demo profile. Retired high-school physics and calculus teacher. Patient, structured, AP experienced.',
          availability: ['Tue 5:00 PM', 'Thu 5:00 PM', 'Sat 1:00 PM'],
          credentials: blankCredentials('verified') },
        { id: 'tutor-nguyen', name: 'Ms. Nguyen (Demo)', experienceType: 'education-student', yearsExperience: 2,
          subjects: ['English / Reading', 'Writing'], levels: ['elementary', 'middle', 'high'],
          bio: 'Demo profile. Education student and former writing-center tutor. Focus on reading confidence and essay structure.',
          availability: ['Tue 4:30 PM', 'Fri 4:30 PM', 'Sun 2:00 PM'],
          credentials: blankCredentials('verified') }
      ],

      /* Tutor applications awaiting / having passed admin screening. */
      applications: [
        { id: 'app-1001', status: 'submitted', submittedAt: '2026-12-08',
          fullName: 'Jordan Lee (Demo Applicant)', email: 'demo.applicant1@example.com',
          experienceType: 'former-teacher', yearsExperience: 6,
          subjects: ['Math'], levels: ['middle', 'high'],
          bio: 'Demo application. Former middle-school math teacher, now tutoring full time in the Houston area.',
          credentials: { certification: 'in-progress', identity: 'verified', backgroundCheck: 'not-started', agreement: 'not-started', w9: 'not-started' } },
        { id: 'app-1002', status: 'under-review', submittedAt: '2026-12-07',
          fullName: 'Sam Rivera (Demo Applicant)', email: 'demo.applicant2@example.com',
          experienceType: 'stem-student', yearsExperience: 1,
          subjects: ['Science', 'Math'], levels: ['high'],
          bio: 'Demo application. Senior STEM student with two summers of STEM camp instruction experience.',
          credentials: { certification: 'not-started', identity: 'in-progress', backgroundCheck: 'not-started', agreement: 'not-started', w9: 'not-started' } }
      ],

      sessions: [
        { id: 'sess-2001', parentId: 'parent-demo', tutorId: 'tutor-alvarez', studentFirstName: 'Ari',
          level: 'elementary', subject: 'Math', dateTime: '2026-12-05T16:00', status: 'completed',
          priceParent: 40, rateTutor: 22, paymentStatus: 'paid',
          meetLink: null, summary: 'Worked on two-digit multiplication strategies. Ari is confident with arrays; next session: word problems.' },
        { id: 'sess-2002', parentId: 'parent-demo', tutorId: 'tutor-alvarez', studentFirstName: 'Mina',
          level: 'middle', subject: 'Science', dateTime: '2026-12-12T16:00', status: 'confirmed',
          priceParent: 45, rateTutor: 25, paymentStatus: 'unpaid',
          meetLink: 'GOOGLE-MEET-LINK-PLACEHOLDER', summary: null },
        { id: 'sess-2003', parentId: 'parent-demo', tutorId: 'tutor-okafor', studentFirstName: 'Mina',
          level: 'middle', subject: 'Math', dateTime: '2026-12-14T17:00', status: 'requested',
          priceParent: 45, rateTutor: 25, paymentStatus: 'unpaid',
          meetLink: null, summary: null }
      ],

      intakes: [],

      /* V2: versioned consent evidence (policy version + timestamp). */
      consents: [],

      /* V2: demo email outbox — confirmations are recorded, never sent. */
      outbox: [],

      /* V2: free consultation / contact requests (demo only). */
      consultations: []
    };
  }

  /* Backfill collections/fields added in V2 so older saved demo states
   * keep working after the upgrade. */
  function normalize(s) {
    if (!s.consents) s.consents = [];
    if (!s.outbox) s.outbox = [];
    if (!s.consultations) s.consultations = [];
    (s.sessions || []).forEach(function (sess) {
      if (sess.paymentStatus == null) sess.paymentStatus = sess.status === 'completed' ? 'paid' : 'unpaid';
      if (sess.priceParent == null || sess.rateTutor == null) {
        try {
          var pr = Core.priceFor(sess.level);
          if (sess.priceParent == null) sess.priceParent = pr.parent;
          if (sess.rateTutor == null) sess.rateTutor = pr.tutor;
        } catch (e) { /* unknown level: leave unset */ }
      }
    });
    return s;
  }

  var memoryFallback = null;
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) return normalize(JSON.parse(raw));
    } catch (e) { if (memoryFallback) return normalize(memoryFallback); }
    var s = seed();
    save(s);
    return s;
  }
  function save(state) {
    memoryFallback = state;
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* in-memory only */ }
  }
  function reset() {
    try { localStorage.removeItem(KEY); } catch (e) {}
    memoryFallback = null;
    return load();
  }
  function nextId(prefix, list) {
    return prefix + '-' + Date.now().toString(36) + '-' + (list.length + 1);
  }

  window.ElevateStore = {
    load: load, save: save, reset: reset, nextId: nextId, blankCredentials: blankCredentials, normalize: normalize
  };
})();

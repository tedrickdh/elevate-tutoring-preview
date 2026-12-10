/*
 * Elevate Learning — runtime configuration.
 *
 * TO GO LIVE-DYNAMIC: create a free Supabase project, run supabase/schema.sql
 * in its SQL editor, then paste the project's URL and ANON (public) key below.
 * With both values present, the site reads/writes Supabase automatically.
 * With them empty (the default), the site runs on the built-in localStorage
 * demo store — no backend needed.
 *
 * SECURITY: the anon key is designed to be public — Row Level Security in
 * supabase/schema.sql is what protects the data. NEVER put a service-role
 * key here or anywhere else in this front-end.
 */
window.ElevateConfig = {
  SUPABASE_URL: '',
  SUPABASE_ANON_KEY: '',

  /* V2 P2 feature flags — DISABLED by default. Referral workflow and
   * privacy-conscious analytics hooks exist in the code but stay off
   * until the owner turns them on here. */
  FEATURES: {
    referrals: false,
    analytics: false
  }
};

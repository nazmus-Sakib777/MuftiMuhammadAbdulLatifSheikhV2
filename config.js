// ============================================================
//  config.js  — only file you edit after creating the Supabase project
//  Project Settings -> API  (copy "Project URL" and the "anon"/"publishable" key)
//  NEVER paste the "service_role" / "secret" key here.
// ============================================================
window.APP_CONFIG = {
  SUPABASE_URL: 'https://xpcplfoxpqayjygeshaq.supabase.co/rest/v1/',       // e.g. https://abcdxyz.supabase.co
  SUPABASE_ANON_KEY: 'sb_publishable_SSYMXr8a4ybzJx6hVE5WGw_1lzhbzhI',     // anon / publishable key (safe to be public; RLS protects data)
  PROTECT_SOURCE: true                               // blocks right-click/F12 (deterrent only). Set false while debugging.
};

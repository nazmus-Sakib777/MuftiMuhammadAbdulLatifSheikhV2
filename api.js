/* ============================================================
   api.js — Supabase data layer (replaces the old localStorage db.js)
   Public pages call SiteDB.init() then SiteDB.get() (in-memory cache).
   All real security is enforced by Postgres Row Level Security (see supabase-schema.sql).
   ============================================================ */
(function (global) {
  'use strict';
  var cfg = global.APP_CONFIG || {};
  // Keep only https://xxxx.supabase.co — even if the pasted URL has /rest/v1, a trailing slash or spaces.
  function cleanUrl(u) { try { return new URL(String(u).trim()).origin; } catch (e) { return ''; } }
  var baseUrl = cleanUrl(cfg.SUPABASE_URL);
  var apiKey = String(cfg.SUPABASE_ANON_KEY || '').trim();
  var configured = !!(baseUrl && apiKey) && String(cfg.SUPABASE_URL).indexOf('PASTE') === -1 && apiKey.indexOf('PASTE') === -1;
  var sb = (configured && global.supabase) ? global.supabase.createClient(baseUrl, apiKey) : null;

  var ROLE_LABELS = { super_admin: 'সুপার অ্যাডমিন', admin: 'অ্যাডমিন', mufti: 'মুফতি', editor: 'এডিটর', none: 'নিষ্ক্রিয়' };
  var COLS = {
    fatwas:   ['question', 'category', 'answer', 'evidence', 'status'],
    articles: ['title', 'category', 'excerpt', 'content', 'pdf_url', 'file_name', 'status'],
    books:    ['title_bn', 'title_ar', 'edition', 'pages', 'year', 'description', 'toc', 'pdf_url', 'file_name', 'read_url', 'thumb_url', 'cover_color', 'status'],
    videos:   ['title', 'yt_url', 'thumb_url', 'type', 'duration', 'category', 'status'],
    questions:['name', 'email', 'mobile', 'category', 'subject', 'detail', 'status', 'answer'],
    messages: ['name', 'email', 'subject', 'message']
  };

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function safeUrl(u) { u = String(u == null ? '' : u).trim(); return /^https?:\/\//i.test(u) ? u : ''; }
  // YouTube helpers (shared by the public pages and the admin panel)
  function ytId(u) {
    var m = String(u == null ? '' : u).match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/))([\w-]{6,})/i);
    return m ? m[1] : '';
  }
  // uploaded thumbnail first, otherwise YouTube's own thumbnail, otherwise '' (page shows a plain placeholder)
  function videoThumb(v) {
    var t = safeUrl(v && v.thumb_url); if (t) return t;
    var id = ytId(v && v.yt_url);
    return id ? 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg' : '';
  }
  function bnDigits(s) { return String(s == null ? '' : s).replace(/\d/g, function (d) { return '০১২৩৪৫৬৭৮৯'.charAt(d); }); }
  function fmtDate(iso) {
    if (!iso) return '';
    try { return new Date(iso).toLocaleDateString('bn-BD', { day: 'numeric', month: 'short', year: 'numeric' }); }
    catch (e) { return String(iso).slice(0, 10); }
  }
  function banner(msg) {
    if (!document.body) return;
    var d = document.createElement('div');
    d.setAttribute('role', 'alert');
    d.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:99999;background:#7f1d1d;color:#fff;padding:.6rem 1rem;font:14px/1.5 sans-serif;text-align:center';
    d.textContent = msg;
    document.body.appendChild(d);
  }
  function emptyCache() {
    return { scholar: {}, education: [], career: [], stats: {}, site: {}, categories: [],
             fatwas: [], questions: [], articles: [], books: [], videos: [], messages: [], users: [] };
  }
  function fromRow(col, r) {
    var o = Object.assign({}, r, { date: fmtDate(r.created_at) });
    if (col === 'books') { o.desc = r.description || ''; o.toc = r.toc || []; }
    return o;
  }
  function toRow(col, rec) {
    var src = Object.assign({}, rec);
    if (col === 'books' && src.desc !== undefined) src.description = src.desc;
    var row = {};
    COLS[col].forEach(function (k) { if (src[k] !== undefined) row[k] = src[k]; });
    return row;
  }
  function need() { if (!sb) throw new Error('Supabase কনফিগার করা হয়নি (config.js)'); return sb; }
  function check(res) { if (res && res.error) throw res.error; return res; }

  var cache = emptyCache();

  var SiteDB = {
    configured: configured,
    ROLE_LABELS: ROLE_LABELS,
    esc: esc,
    safeUrl: safeUrl,
    get: function () { return cache; },

    init: async function (opts) {
      opts = opts || {};
      if (!sb) { banner('Supabase কনফিগার করা হয়নি — config.js ফাইলে URL ও key বসান।'); return false; }
      try {
        var q = function (t) { return sb.from(t).select('*').order('created_at', { ascending: false }); };
        var r = await Promise.all([sb.from('site_content').select('key,value'), q('fatwas'), q('articles'), q('books'), q('videos')]);
        r.forEach(check);
        var next = emptyCache();
        (r[0].data || []).forEach(function (row) { next[row.key] = row.value; });
        next.fatwas = (r[1].data || []).map(function (x) { return fromRow('fatwas', x); });
        next.articles = (r[2].data || []).map(function (x) { return fromRow('articles', x); });
        next.books = (r[3].data || []).map(function (x) { return fromRow('books', x); });
        next.videos = (r[4].data || []).map(function (x) { return fromRow('videos', x); });
        if (opts.admin) {
          var a = await Promise.all([q('questions'), q('messages'), sb.from('profiles').select('*').order('created_at', { ascending: true })]);
          next.questions = (a[0].data || []).map(function (x) { return fromRow('questions', x); });
          next.messages = (a[1].data || []).map(function (x) { return fromRow('messages', x); });
          next.users = (a[2].data || []).map(function (p) {
            return { id: p.id, name: p.name || '', email: p.email, role: p.role, role_label: ROLE_LABELS[p.role] || p.role, status: p.status, joined: fmtDate(p.created_at) };
          });
        }
        cache = next;
        return true;
      } catch (e) {
        console.error(e);
        var m = String((e && e.message) || ''), c = String((e && (e.code || e.status)) || ''), h = '';
        if (c === '42501' || /permission denied/i.test(m)) h = 'টেবিলের অনুমতি (GRANT) নেই — fix-grants.sql চালান।';
        else if (c === 'PGRST125') h = 'config.js-এর SUPABASE_URL-এ শুধু https://xxxx.supabase.co থাকবে (শেষে /rest/v1 নয়)।';
        else if (c === 'PGRST205' || c === '42P01' || /does not exist|schema cache/i.test(m)) h = 'টেবিল পাওয়া যায়নি — supabase-schema.sql রান করা হয়েছে কিনা দেখুন।';
        else if (/invalid api key|jwt/i.test(m) || c === '401') h = 'API key ভুল — config.js পরীক্ষা করুন।';
        else if (/failed to fetch|network/i.test(m)) h = 'Supabase URL ভুল, প্রজেক্ট pause, অথবা ইন্টারনেট সমস্যা।';
        banner('ডেটা লোড করা যায়নি। ' + h + ' [' + (c ? c + ': ' : '') + m.slice(0, 140) + ']');
        return false;
      }
    },

    // ---- writes (RLS decides who may do what) ----
    save: async function (col, rec) {
      var c = need(), row = toRow(col, rec);
      if (rec.id) check(await c.from(col).update(row).eq('id', rec.id));
      else check(await c.from(col).insert(row));
    },
    remove: async function (col, id) { check(await need().from(col).delete().eq('id', id)); },
    setContent: async function (key, value) {
      check(await need().from('site_content').upsert({ key: key, value: value, updated_at: new Date().toISOString() }));
    },
    submitQuestion: async function (q) {
      var row = toRow('questions', q); row.status = 'new';
      check(await need().from('questions').insert(row));
    },
    submitMessage: async function (m) { check(await need().from('messages').insert(toRow('messages', m))); },
    incrementView: function (col, id) {
      try {
        var k = 'v_' + col + '_' + id;
        if (global.sessionStorage.getItem(k)) return;
        global.sessionStorage.setItem(k, '1');
        var it = (cache[col] || []).find(function (x) { return x.id === id; });
        if (it) it.views = (it.views || 0) + 1;
        if (sb) sb.rpc('increment_views', { tbl: col, rid: id }).then(function () {}, function () {});
      } catch (e) {}
    },
    uploadFile: async function (file, folder) {
      var c = need();
      var safe = file.name.replace(/[^\w.\-]+/g, '_').slice(-80);
      var path = folder + '/' + Date.now() + '-' + safe;
      check(await c.storage.from('media').upload(path, file, { contentType: file.type, upsert: false }));
      return { url: c.storage.from('media').getPublicUrl(path).data.publicUrl, name: file.name };
    },
    setUserAccess: async function (id, role, status) {
      check(await need().from('profiles').update({ role: role, status: status }).eq('id', id));
    },

    // ---- auth ----
    getSession: async function () {
      if (!sb) return null;
      var s = (await sb.auth.getSession()).data;
      s = s && s.session; if (!s) return null;
      var p = await sb.from('profiles').select('*').eq('id', s.user.id).maybeSingle();
      p = p && p.data;
      if (!p || p.status !== 'active' || p.role === 'none') return null;
      return { id: p.id, email: p.email, name: p.name || p.email, role: p.role, roleLabel: ROLE_LABELS[p.role] || p.role };
    },
    login: async function (email, password) {
      var c = need();
      var res = await c.auth.signInWithPassword({ email: email, password: password });
      if (res.error) return { ok: false, reason: 'invalid' };
      var s = await this.getSession();
      if (!s) { await c.auth.signOut(); return { ok: false, reason: 'inactive' }; }
      return { ok: true, session: s };
    },
    logout: async function () { if (sb) await sb.auth.signOut(); },
    changePassword: async function (pw) { check(await need().auth.updateUser({ password: pw })); }
  };

  global.SiteDB = SiteDB;
  global.esc = esc;
  global.safeUrl = safeUrl;
  global.ytId = ytId;
  global.videoThumb = videoThumb;
  global.bnDigits = bnDigits;

  // Developer-credit e-mail is assembled here, so it is not sitting in the page source for spam bots to harvest.
  function fillCredit() {
    var els = document.querySelectorAll('.dev-mail');
    for (var i = 0; i < els.length; i++) {
      var el = els[i], addr = (el.getAttribute('data-u') || '') + '@' + (el.getAttribute('data-d') || '');
      var a = document.createElement('a'); a.href = 'mailto:' + addr; a.textContent = addr;
      el.textContent = ''; el.appendChild(a);
    }
  }
  if (global.document) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fillCredit); else fillCredit();
  }

  // Deterrent only — real protection is Row Level Security on the server.
  if (cfg.PROTECT_SOURCE && global.document) {
    document.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    document.addEventListener('keydown', function (e) {
      var k = e.key;
      if (k === 'F12' || (e.ctrlKey && e.shiftKey && 'IJC'.indexOf(k) > -1) || (e.ctrlKey && k === 'U')) e.preventDefault();
    });
  }
})(window);
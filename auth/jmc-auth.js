/* ============================================================
   JMC Operations Hub — Pintu log masuk (Firebase Auth)
   Dimuatkan dalam <head> setiap modul:  <script src="../../auth/jmc-auth.js"></script>

   Apa yang fail ini buat:
   1. Sorok halaman sehingga pengguna disahkan (Firebase Auth + profil Firestore users/{uid}).
   2. Hantar ke login.html jika belum log masuk; papar mesej jika akaun belum diluluskan / tiada akses.
   3. Selitkan ID token secara automatik (parameter ?idToken=) pada setiap panggilan ke
      Apps Script (fetch & XMLHttpRequest), supaya modul sedia ada tidak perlu diubah.
   4. Halakan URL CSV "Publish to web" ke JMC Core (jika dikonfigurasi dalam csvRoutes).

   Nota keselamatan: pintu ini cuma lapisan paparan. Data dilindungi oleh
   Firestore Rules dan jmcRequireUser_() dalam setiap Apps Script.
   ============================================================ */
(function () {
  'use strict';
  if (window.JMC) return;

  var SCRIPT = document.currentScript;
  var BASE = new URL('../', SCRIPT ? SCRIPT.src : location.href); // root repo
  var IN_FRAME = (function () { try { return window.top !== window; } catch (e) { return true; } })();

  /* ---------- 1. Kunci paparan ---------- */
  var css = document.createElement('style');
  css.textContent =
    'html.jmc-lock body{visibility:hidden!important}' +
    '#jmc-gate{position:fixed;inset:0;z-index:2147483646;display:grid;place-items:center;background:#0A2540;' +
    'font:14px/1.5 Inter,system-ui,-apple-system,"Segoe UI",sans-serif;color:#E2E8F0;padding:24px;visibility:visible}' +
    '#jmc-gate .bx{max-width:380px;text-align:center}' +
    '#jmc-gate h2{font-size:18px;color:#fff;margin:14px 0 6px;font-weight:700}' +
    '#jmc-gate p{margin:0 0 16px;color:#CBD5E1}' +
    '#jmc-gate button{font:600 13px Inter,system-ui,sans-serif;border:0;border-radius:9px;padding:9px 16px;margin:4px;cursor:pointer}' +
    '#jmc-gate .p{background:#FACC15;color:#0A2540}#jmc-gate .s{background:rgba(255,255,255,.1);color:#fff}' +
    '#jmc-gate .sp{width:28px;height:28px;border:3px solid rgba(255,255,255,.2);border-top-color:#FACC15;border-radius:50%;' +
    'margin:0 auto;animation:jmcspin .8s linear infinite}@keyframes jmcspin{to{transform:rotate(360deg)}}';
  document.head.appendChild(css);
  document.documentElement.classList.add('jmc-lock');

  function gate(kind, title, msg, buttons) {
    var g = document.getElementById('jmc-gate');
    if (!g) { g = document.createElement('div'); g.id = 'jmc-gate'; g.setAttribute('role', 'alert'); document.documentElement.appendChild(g); }
    if (kind === 'off') { g.remove(); return; }
    var bx = document.createElement('div'); bx.className = 'bx';
    if (kind === 'wait') { bx.innerHTML = '<div class="sp"></div>'; }
    var h = document.createElement('h2'); h.textContent = title || ''; bx.appendChild(h);
    var p = document.createElement('p'); p.textContent = msg || ''; bx.appendChild(p);
    (buttons || []).forEach(function (b) {
      var el = document.createElement('button'); el.type = 'button'; el.className = b.primary ? 'p' : 's';
      el.textContent = b.label; el.onclick = b.onClick; bx.appendChild(el);
    });
    g.replaceChildren(bx);
  }
  // Dalam iframe hub, hub sendiri sudah tunjuk loading — tak perlu spinner berganda.
  if (!IN_FRAME) gate('wait', 'Menyemak log masuk…', '');

  function unlock() { gate('off'); document.documentElement.classList.remove('jmc-lock'); }

  /* ---------- 2. Keadaan & API awam ---------- */
  var state = { user: null, profile: null };
  var resolveReady, rejectReady, settled = false;
  var ready = new Promise(function (res, rej) { resolveReady = res; rejectReady = rej; });
  ready.catch(function () { /* ditangani oleh gate() */ });
  var CFG = null;
  var beforeSignOut = [];

  var JMC = window.JMC = {
    base: BASE.href,
    ready: ready,
    get user() { return state.user; },
    get profile() { return state.profile; },
    get config() { return CFG; },
    token: function () { return ready.then(function (s) { return s.user.getIdToken(); }); },
    isAdmin: function () { return !!(state.profile && state.profile.role === 'admin'); },
    canOpen: canOpen,
    onBeforeSignOut: function (fn) { beforeSignOut.push(fn); },
    signOut: function () {
      return Promise.all(beforeSignOut.map(function (fn) { return Promise.resolve().then(fn).catch(function () {}); }))
        .then(function () { return JMC.fb.auth.signOut(JMC.auth); })
        .then(goLogin);
    }
  };

  function relPath(loc) {
    var p = decodeURIComponent(new URL(loc, location.href).pathname);
    var b = decodeURIComponent(BASE.pathname);
    return p.indexOf(b) === 0 ? p.slice(b.length) : p;
  }
  // Laluan modul (contoh 'HOD Akaun/') → boleh dibuka oleh profil semasa?
  function canOpen(path, profile) {
    profile = profile || state.profile;
    if (!profile) return false;
    if (profile.role === 'admin') return true;
    var rules = (CFG && CFG.moduleAccess) || {};
    for (var prefix in rules) {
      if (path.indexOf(prefix) === 0) {
        var r = rules[prefix];
        var okDept = !r.depts || r.depts.indexOf(profile.dept) !== -1;
        var okRole = !r.roles || r.roles.indexOf(profile.role) !== -1;
        return okDept && okRole;
      }
    }
    return true;
  }

  function goLogin() {
    var target = IN_FRAME ? safeTop() : location;
    var next = target.pathname + target.search + target.hash;
    var url = BASE.href + 'login.html?next=' + encodeURIComponent(next);
    if (IN_FRAME) {
      gate('msg', 'Sesi tamat', 'Sila log masuk semula.', [{ label: 'Log masuk', primary: true, onClick: function () { try { window.top.location.href = url; } catch (e) { window.open(url, '_top'); } } }]);
    } else {
      location.replace(url);
    }
  }
  function safeTop() { try { return window.top.location; } catch (e) { return location; } }

  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = src; s.onload = res;
      s.onerror = function () { rej(new Error('Gagal muat ' + src)); };
      document.head.appendChild(s);
    });
  }

  /* ---------- 3. Mulakan Firebase ---------- */
  function init() {
    var cfgReady = window.JMC_CONFIG ? Promise.resolve() : loadScript(BASE.href + 'auth/firebase-config.js');
    return cfgReady.then(function () {
      CFG = window.JMC_CONFIG;
      var G = 'https://www.gstatic.com/firebasejs/' + CFG.sdkVersion + '/';
      return Promise.all([import(G + 'firebase-app.js'), import(G + 'firebase-auth.js'), import(G + 'firebase-firestore.js')]);
    }).then(function (m) {
      var app = m[0], auth = m[1], fs = m[2];
      var fapp = app.getApps().length ? app.getApp() : app.initializeApp(CFG.firebase);
      JMC.fb = { app: app, auth: auth, fs: fs };
      JMC.app = fapp;
      JMC.auth = auth.getAuth(fapp);
      JMC.db = fs.getFirestore(fapp);
      auth.onAuthStateChanged(JMC.auth, onUser);
    });
  }

  function profileCacheKey(uid) { return 'jmc_profile_' + uid; }

  function loadProfile(user) {
    var fs = JMC.fb.fs;
    var ref = fs.doc(JMC.db, 'users', user.uid);
    return fs.getDoc(ref).then(function (snap) {
      if (snap.exists()) return snap.data();
      // Log masuk kali pertama: cipta profil "pending". Admin luluskan dalam panel Pengguna.
      var p = { name: user.displayName || String(user.email || '').split('@')[0], email: user.email, role: 'pending', dept: '', active: false, createdAt: fs.serverTimestamp() };
      return fs.setDoc(ref, p).then(function () { return p; });
    }).then(function (p) {
      try { localStorage.setItem(profileCacheKey(user.uid), JSON.stringify({ name: p.name, email: p.email, role: p.role, dept: p.dept, active: p.active })); } catch (e) {}
      return p;
    }, function (err) {
      // Offline: guna profil terakhir yang diketahui (hanya untuk paparan; server tetap semak semula).
      try { var c = JSON.parse(localStorage.getItem(profileCacheKey(user.uid)) || 'null'); if (c) return c; } catch (e) {}
      throw err;
    });
  }

  function onUser(user) {
    if (!user) {
      state.user = state.profile = null;
      if (settled) { location.reload(); return; } // log keluar dari tab lain
      settled = true; rejectReady(new Error('not-signed-in'));
      goLogin();
      return;
    }
    if (settled && state.user && state.user.uid === user.uid) return; // token refresh
    loadProfile(user).then(function (profile) {
      if (!profile.active || profile.role === 'pending') {
        settled = true; rejectReady(new Error('pending'));
        gate('msg', 'Akaun menunggu kelulusan', 'Akaun ' + (user.email || '') + ' sudah didaftarkan. Admin perlu aktifkan dan tetapkan jabatan anda sebelum boleh guna sistem.',
          [{ label: 'Semak semula', primary: true, onClick: function () { location.reload(); } },
           { label: 'Log keluar', onClick: function () { JMC.fb.auth.signOut(JMC.auth).then(goLogin); } }]);
        return;
      }
      if (!canOpen(relPath(location.href), profile)) {
        settled = true; rejectReady(new Error('forbidden'));
        gate('msg', 'Tiada akses', 'Modul ini terhad kepada jabatan tertentu. Hubungi admin jika anda perlukan akses.',
          IN_FRAME ? [] : [{ label: 'Ke Dashboard Utama', primary: true, onClick: function () { location.href = BASE.href; } }]);
        return;
      }
      state.user = user; state.profile = profile;
      settled = true; resolveReady(state);
      unlock();
    }).catch(function (err) {
      console.error('[JMC] profil gagal dimuat', err);
      gate('msg', 'Tak dapat sambung ke server', 'Semak sambungan internet dan cuba lagi.', [{ label: 'Cuba lagi', primary: true, onClick: function () { location.reload(); } }]);
    });
  }

  init().catch(function (err) {
    console.error('[JMC] Firebase gagal dimuat', err);
    gate('msg', 'Tak dapat muat sistem log masuk', 'Semak sambungan internet dan cuba lagi.', [{ label: 'Cuba lagi', primary: true, onClick: function () { location.reload(); } }]);
  });

  /* ---------- 4. Selit token pada panggilan Apps Script / CSV ---------- */
  function isGAS(u) { return u.hostname === 'script.google.com' && u.pathname.indexOf('/macros/') === 0; }
  function pubCsvKey(u) {
    if (u.hostname !== 'docs.google.com') return null;
    var m = u.pathname.match(/^\/spreadsheets\/d\/e\/([^/]+)\/pub/);
    return m ? m[1] + ':' + (u.searchParams.get('gid') || '0') : null;
  }
  function mayNeed(url) {
    try { var u = new URL(url, location.href); return isGAS(u) || !!pubCsvKey(u); } catch (e) { return false; }
  }
  // Pulangkan URL baharu, atau null jika tiada perubahan.
  function rewrite(url) {
    var u = new URL(url, location.href);
    if (isGAS(u)) {
      return JMC.token().then(function (t) { u.searchParams.set('idToken', t); return u.toString(); });
    }
    var key = pubCsvKey(u);
    if (key) {
      return ready.then(function () {
        var alias = CFG.csvRoutes && CFG.csvRoutes[key];
        if (!alias) return null;
        return JMC.token().then(function (t) {
          var c = new URL(CFG.coreUrl);
          c.searchParams.set('action', 'csv'); c.searchParams.set('src', alias); c.searchParams.set('idToken', t);
          return c.toString();
        });
      });
    }
    return Promise.resolve(null);
  }

  var _fetch = window.fetch;
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input instanceof URL ? input.href : (input && input.url));
    if (!url || !mayNeed(url)) return _fetch.apply(this, arguments);
    var self = this;
    return rewrite(url).then(function (nu) {
      if (!nu) return _fetch.call(self, input, init);
      if (typeof Request !== 'undefined' && input instanceof Request) return _fetch.call(self, new Request(nu, input), init);
      return _fetch.call(self, nu, init);
    });
  };

  // PapaParse (download:true) guna XMLHttpRequest — tangguhkan open() sehingga token sedia.
  var XP = XMLHttpRequest.prototype, xOpen = XP.open, xSend = XP.send, xHdr = XP.setRequestHeader;
  XP.open = function (method, url, async) {
    if (async !== false && url && mayNeed(String(url))) {
      this._jmc = { method: method, url: String(url), headers: [], opened: false };
      return;
    }
    this._jmc = null;
    return xOpen.apply(this, arguments);
  };
  XP.setRequestHeader = function (k, v) {
    if (this._jmc && !this._jmc.opened) { this._jmc.headers.push([k, v]); return; }
    return xHdr.call(this, k, v);
  };
  XP.send = function (body) {
    var j = this._jmc, x = this;
    if (!j || j.opened) return xSend.call(this, body);
    rewrite(j.url).catch(function () { return null; }).then(function (nu) {
      j.opened = true;
      xOpen.call(x, j.method, nu || j.url, true);
      j.headers.forEach(function (h) { xHdr.call(x, h[0], h[1]); });
      xSend.call(x, body);
    });
  };
})();

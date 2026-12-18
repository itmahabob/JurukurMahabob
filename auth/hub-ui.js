/* ============================================================
   JMC Operations Hub — UI pengguna & notifikasi (hub sahaja)
   Dimuatkan di hujung index.html selepas auth/jmc-auth.js.
   - Cip pengguna + menu (log keluar, aktifkan notifikasi telefon)
   - Loceng notifikasi (Firestore users/{uid}/inbox, masa nyata)
   - Push FCM (Android/desktop terus; iPhone perlu Add to Home Screen)
   - Panel admin: urus pengguna, cipta akaun, hantar notifikasi
   ============================================================ */
(function () {
  'use strict';
  var JMC = window.JMC;
  if (!JMC || window.top !== window) return;

  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var q = function (s, el) { return (el || document).querySelector(s); };
  var LS_TOKEN = 'jmc_fcm_token';
  var IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var STANDALONE = !!(navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches));

  /* ---------- Gaya ---------- */
  var css = document.createElement('style');
  css.textContent = [
    '.jmc-ib{flex:none;min-width:36px;position:relative;border:1px solid var(--line);background:var(--surface);color:var(--ink);width:36px;height:36px;border-radius:9px;display:grid;place-items:center;cursor:pointer}',
    '.jmc-ib:hover{border-color:var(--ind-600);color:var(--ind-600)}',
    '.jmc-ib .bdg{position:absolute;top:-5px;right:-5px;min-width:17px;height:17px;padding:0 4px;border-radius:9px;background:#DC2626;color:#fff;font-size:10.5px;font-weight:700;display:none;place-items:center;line-height:1}',
    '.jmc-ib .bdg.on{display:grid}',
    '.jmc-av{flex:none;min-width:36px;padding:0;aspect-ratio:1/1;border:0;cursor:pointer;width:36px;height:36px;border-radius:50%;background:var(--ind-950,#0A2540);color:var(--yel,#FACC15);font:700 12.5px Inter,system-ui,sans-serif;letter-spacing:.3px}',
    '.jmc-pop{position:fixed;z-index:1000;top:calc(var(--top,60px) + 6px);right:12px;width:min(360px,calc(100vw - 24px));max-height:min(70vh,560px);display:none;flex-direction:column;background:var(--surface,#fff);border:1px solid var(--line);border-radius:14px;box-shadow:0 18px 40px rgba(15,23,42,.18);overflow:hidden}',
    '.jmc-pop.on{display:flex}',
    '.jmc-pop .ph{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 14px;border-bottom:1px solid var(--line);font-weight:700;font-size:13.5px}',
    '.jmc-pop .ph button{all:unset;cursor:pointer;font-size:12px;font-weight:600;color:var(--ind-600)}',
    '.jmc-pop .pb{overflow:auto}',
    '.jmc-n{all:unset;box-sizing:border-box;display:block;width:100%;cursor:pointer;padding:11px 14px;border-bottom:1px solid var(--line)}',
    '.jmc-n:hover{background:var(--bg,#F1F5F9)}',
    '.jmc-n b{display:block;font-size:13px;font-weight:650;color:var(--ink)}',
    '.jmc-n p{font-size:12.5px;color:var(--ink2,#334155);margin:2px 0 4px;white-space:pre-line}',
    '.jmc-n small{font-size:11px;color:var(--muted)}',
    '.jmc-n.unread{background:#EFF6FF}.jmc-n.unread b::before{content:"";display:inline-block;width:7px;height:7px;border-radius:50%;background:#1D4ED8;margin-right:6px;vertical-align:middle}',
    '.jmc-empty{padding:28px 14px;text-align:center;color:var(--muted);font-size:12.5px}',
    '.jmc-me{padding:14px;border-bottom:1px solid var(--line)}.jmc-me b{display:block;font-size:14px}.jmc-me span{display:block;font-size:12px;color:var(--muted)}',
    '.jmc-mi{all:unset;box-sizing:border-box;display:flex;gap:10px;align-items:center;width:100%;cursor:pointer;padding:11px 14px;font-size:13px;color:var(--ink)}',
    '.jmc-mi:hover{background:var(--bg,#F1F5F9)}.jmc-mi i{width:16px;text-align:center;color:var(--muted)}',
    '.jmc-mi small{margin-left:auto;font-size:11px;color:var(--muted)}',
    '.jmc-hint{margin:0 14px 12px;padding:10px 12px;border-radius:10px;background:#FEFCE8;border:1px solid #FDE68A;font-size:12px;color:#713F12;line-height:1.5}',
    '.jmc-md{position:fixed;inset:0;z-index:1001;background:rgba(15,23,42,.45);display:none;place-items:center;padding:16px}',
    '.jmc-md.on{display:grid}',
    '.jmc-md .box{width:min(860px,100%);max-height:calc(100vh - 32px);display:flex;flex-direction:column;background:var(--surface,#fff);border-radius:16px;overflow:hidden}',
    '.jmc-md .mh{display:flex;align-items:center;gap:10px;padding:14px 18px;border-bottom:1px solid var(--line)}',
    '.jmc-md .mh h3{font-size:16px;flex:1}',
    '.jmc-md .tabs{display:flex;gap:4px;padding:10px 18px 0}',
    '.jmc-md .tab{all:unset;cursor:pointer;padding:7px 12px;border-radius:8px 8px 0 0;font-size:13px;font-weight:600;color:var(--muted)}',
    '.jmc-md .tab.on{background:var(--bg,#F1F5F9);color:var(--ink)}',
    '.jmc-md .mb{overflow:auto;padding:16px 18px;background:var(--bg,#F1F5F9)}',
    '.jmc-tbl{width:100%;border-collapse:collapse;background:var(--surface,#fff);border-radius:12px;overflow:hidden;font-size:12.5px}',
    '.jmc-tbl th{text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);padding:9px 10px;border-bottom:1px solid var(--line)}',
    '.jmc-tbl td{padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:middle}',
    '.jmc-tbl td small{display:block;color:var(--muted)}',
    '.jmc-md select,.jmc-md input,.jmc-md textarea{font:inherit;font-size:12.5px;padding:7px 9px;border:1px solid var(--line);border-radius:8px;background:#fff;color:var(--ink);max-width:100%}',
    '.jmc-md textarea{width:100%;min-height:80px;resize:vertical}',
    '.jmc-form{display:grid;gap:12px;background:var(--surface,#fff);padding:16px;border-radius:12px;max-width:560px}',
    '.jmc-form label{display:block;font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);margin-bottom:5px}',
    '.jmc-form input,.jmc-form select{width:100%}',
    '.jmc-row{display:grid;grid-template-columns:1fr 1fr;gap:10px}',
    '.jmc-tag{display:inline-block;font-size:10.5px;font-weight:700;padding:2px 7px;border-radius:10px;background:#FEF3C7;color:#92400E}',
    '.jmc-note{font-size:12px;color:var(--muted);margin-top:10px}',
    '@media (max-width:700px){.top .clock{display:none}.jmc-tbl thead{display:none}.jmc-tbl tr{display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:10px;border-bottom:1px solid var(--line)}.jmc-tbl td{border:0;padding:0}.jmc-tbl td:first-child{grid-column:1/-1}.jmc-row{grid-template-columns:1fr}}'
  ].join('\n');
  document.head.appendChild(css);

  JMC.ready.then(start, function () { /* gate sudah papar mesej */ });

  function start(s) {
    var CFG = JMC.config, fs = JMC.fb.fs, db = JMC.db, user = s.user, me = s.profile;

    /* ---------- Sorok menu tanpa akses ---------- */
    Object.keys(CFG.navMap || {}).forEach(function (v) {
      if (!JMC.canOpen(CFG.navMap[v])) {
        var b = q('#nav button[data-v="' + v + '"]'); if (b) b.style.display = 'none';
      }
    });

    /* ---------- Topbar: loceng + avatar ---------- */
    var clock = q('#clock');
    var bell = document.createElement('button');
    bell.className = 'jmc-ib'; bell.type = 'button'; bell.title = 'Notifikasi'; bell.setAttribute('aria-label', 'Notifikasi');
    bell.innerHTML = '<i class="fa-solid fa-bell"></i><span class="bdg" id="jmcBdg"></span>';
    var av = document.createElement('button');
    av.className = 'jmc-av'; av.type = 'button'; av.title = me.name || user.email; av.setAttribute('aria-label', 'Menu pengguna');
    av.textContent = initials(me.name || user.email);
    clock.parentNode.insertBefore(bell, clock.nextSibling);
    bell.parentNode.insertBefore(av, bell.nextSibling);

    var popN = document.createElement('div'); popN.className = 'jmc-pop'; popN.setAttribute('role', 'dialog'); popN.setAttribute('aria-label', 'Notifikasi');
    popN.innerHTML = '<div class="ph"><span>Notifikasi</span><button type="button" id="jmcAllRead">Tandakan semua dibaca</button></div><div class="pb" id="jmcList"><div class="jmc-empty">Memuatkan…</div></div>';
    var popU = document.createElement('div'); popU.className = 'jmc-pop'; popU.setAttribute('role', 'menu');
    document.body.appendChild(popN); document.body.appendChild(popU);

    function toggle(pop, other) { other.classList.remove('on'); pop.classList.toggle('on'); }
    bell.onclick = function (e) { e.stopPropagation(); toggle(popN, popU); };
    av.onclick = function (e) { e.stopPropagation(); renderUserMenu(); toggle(popU, popN); };
    document.addEventListener('click', function (e) { if (!e.target.isConnected) return; if (!popN.contains(e.target)) popN.classList.remove('on'); if (!popU.contains(e.target)) popU.classList.remove('on'); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { popN.classList.remove('on'); popU.classList.remove('on'); } });

    /* ---------- Inbox masa nyata ---------- */
    var inboxCol = fs.collection(db, 'users', user.uid, 'inbox');
    var items = [];
    fs.onSnapshot(fs.query(inboxCol, fs.orderBy('createdAt', 'desc'), fs.limit(40)), function (snap) {
      items = snap.docs.map(function (d) { var x = d.data(); x.id = d.id; return x; });
      renderInbox();
    }, function (err) { console.warn('[JMC] inbox', err); q('#jmcList').innerHTML = '<div class="jmc-empty">Notifikasi tak dapat dimuat.</div>'; });

    function renderInbox() {
      var unread = items.filter(function (x) { return !x.read; }).length;
      var bdg = q('#jmcBdg'); bdg.textContent = unread > 99 ? '99+' : unread; bdg.classList.toggle('on', unread > 0);
      if ('setAppBadge' in navigator) { (unread ? navigator.setAppBadge(unread) : navigator.clearAppBadge()).catch(function () {}); }
      var list = q('#jmcList');
      if (!items.length) { list.innerHTML = '<div class="jmc-empty">Tiada notifikasi.</div>'; return; }
      list.innerHTML = items.map(function (x) {
        return '<button type="button" class="jmc-n' + (x.read ? '' : ' unread') + '" data-id="' + esc(x.id) + '"><b>' + esc(x.title) + '</b>' +
          (x.body ? '<p>' + esc(x.body) + '</p>' : '') + '<small>' + esc(when(x.createdAt)) + (x.from ? ' · ' + esc(x.from) : '') + '</small></button>';
      }).join('');
    }
    q('#jmcList').addEventListener('click', function (e) {
      var b = e.target.closest('.jmc-n'); if (!b) return;
      var x = items.find(function (i) { return i.id === b.dataset.id; }); if (!x) return;
      if (!x.read) fs.updateDoc(fs.doc(inboxCol, x.id), { read: true }).catch(function () {});
      popN.classList.remove('on');
      if (x.link) navigate(x.link);
    });
    q('#jmcAllRead').onclick = function () {
      var batch = fs.writeBatch(db), n = 0;
      items.forEach(function (x) { if (!x.read) { batch.update(fs.doc(inboxCol, x.id), { read: true }); n++; } });
      if (n) batch.commit().catch(function (e) { console.warn(e); });
    };

    // Klik notifikasi telefon ketika hub sudah terbuka → sw.js hantar mesej ini
    if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', function (e) {
      if (e.data && e.data.jmcNav) navigate(e.data.jmcNav);
    });
    var startNav = new URLSearchParams(location.search).get('nav');
    if (startNav) setTimeout(function () { navigate(startNav); }, 300);

    /* ---------- Menu pengguna ---------- */
    var push = { supported: null, state: 'unknown' };
    function renderUserMenu() {
      var dept = (CFG.depts || {})[me.dept] || '';
      var role = (CFG.roles || {})[me.role] || me.role;
      var h = '<div class="jmc-me"><b>' + esc(me.name) + '</b><span>' + esc(user.email) + '</span><span>' + esc(role) + (dept ? ' · ' + esc(dept) : '') + '</span></div>';
      h += pushMenuHtml();
      if (me.role === 'admin') h += '<button class="jmc-mi" data-a="users"><i class="fa-solid fa-users-gear"></i>Pengurusan pengguna</button>';
      if (me.role === 'admin' || me.role === 'hod') h += '<button class="jmc-mi" data-a="send"><i class="fa-solid fa-paper-plane"></i>Hantar notifikasi</button>';
      h += '<button class="jmc-mi" data-a="out"><i class="fa-solid fa-right-from-bracket"></i>Log keluar</button>';
      popU.innerHTML = h;
    }
    popU.addEventListener('click', function (e) {
      var b = e.target.closest('[data-a]'); if (!b) return;
      var a = b.dataset.a;
      if (a === 'push') enablePush();
      else if (a === 'users') { popU.classList.remove('on'); openAdmin('users'); }
      else if (a === 'send') { popU.classList.remove('on'); openAdmin('send'); }
      else if (a === 'out') { b.disabled = true; JMC.signOut(); }
    });

    function pushMenuHtml() {
      if (IS_IOS && !STANDALONE) {
        return '<div class="jmc-hint"><b>Nak terima notifikasi di iPhone?</b><br>Buka laman ini dalam Safari → tekan butang <b>Share</b> → <b>Add to Home Screen</b>. Kemudian buka JMC Hub dari ikon di skrin utama, log masuk, dan tekan "Aktifkan notifikasi" di menu ini. (Perlu iOS 16.4 ke atas.)</div>';
      }
      if (push.supported === false) return '<div class="jmc-mi" aria-disabled="true"><i class="fa-solid fa-bell-slash"></i>Notifikasi telefon tidak disokong browser ini</div>';
      if (push.state === 'on') return '<div class="jmc-mi" aria-disabled="true"><i class="fa-solid fa-bell" style="color:#0F7A43"></i>Notifikasi telefon aktif<small>peranti ini</small></div>';
      if (typeof Notification !== 'undefined' && Notification.permission === 'denied') {
        return '<div class="jmc-hint">Notifikasi disekat untuk laman ini. Benarkan semula dalam tetapan browser / telefon, kemudian muat semula.</div>';
      }
      return '<button class="jmc-mi" data-a="push"><i class="fa-solid fa-bell"></i>Aktifkan notifikasi telefon<small>peranti ini</small></button>';
    }

    /* ---------- Push (FCM) ---------- */
    var msgMod = null, messaging = null;
    function loadMessaging() {
      if (messaging) return Promise.resolve(messaging);
      return import('https://www.gstatic.com/firebasejs/' + CFG.sdkVersion + '/firebase-messaging.js').then(function (m) {
        msgMod = m;
        return m.isSupported();
      }).then(function (ok) {
        push.supported = !!ok && 'serviceWorker' in navigator;
        if (!push.supported) return null;
        messaging = msgMod.getMessaging(JMC.app);
        return messaging;
      });
    }
    function swReg() {
      return navigator.serviceWorker.getRegistration('./').then(function (r) {
        return r || navigator.serviceWorker.register('./sw.js', { scope: './' });
      }).then(function () { return navigator.serviceWorker.ready; });
    }
    function saveToken(token) {
      try { localStorage.setItem(LS_TOKEN, token); } catch (e) {}
      return fs.setDoc(fs.doc(db, 'users', user.uid, 'devices', token), {
        token: token,
        platform: IS_IOS ? 'ios' : (/Android/i.test(navigator.userAgent) ? 'android' : 'desktop'),
        standalone: STANDALONE,
        ua: navigator.userAgent.slice(0, 200),
        lastSeen: fs.serverTimestamp()
      }, { merge: true });
    }
    function enablePush() {
      if (!CFG.vapidKey || /^ISI_/.test(CFG.vapidKey)) { alert('VAPID key belum diisi dalam auth/firebase-config.js'); return; }
      loadMessaging().then(function (m) {
        if (!m) { renderUserMenu(); return; }
        // requestPermission mesti dari klik pengguna (wajib di iPhone)
        return Notification.requestPermission().then(function (perm) {
          if (perm !== 'granted') { renderUserMenu(); return; }
          return swReg().then(function (reg) {
            return msgMod.getToken(m, { vapidKey: CFG.vapidKey, serviceWorkerRegistration: reg });
          }).then(function (token) {
            if (!token) throw new Error('Token kosong');
            return saveToken(token).then(function () { push.state = 'on'; renderUserMenu(); hubToast('Notifikasi telefon diaktifkan untuk peranti ini'); });
          });
        });
      }).catch(function (e) { console.error('[JMC] push', e); hubToast('Gagal aktifkan notifikasi: ' + (e && e.message || e)); });
    }
    // Jika sudah dibenarkan sebelum ini, segarkan token secara senyap (token FCM boleh berubah)
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && !(IS_IOS && !STANDALONE)) {
      loadMessaging().then(function (m) {
        if (!m) return;
        return swReg().then(function (reg) { return msgMod.getToken(m, { vapidKey: CFG.vapidKey, serviceWorkerRegistration: reg }); })
          .then(function (token) {
            var old = null; try { old = localStorage.getItem(LS_TOKEN); } catch (e) {}
            if (old && old !== token) fs.deleteDoc(fs.doc(db, 'users', user.uid, 'devices', old)).catch(function () {});
            if (token) { push.state = 'on'; return saveToken(token); }
          });
      }).catch(function (e) { console.warn('[JMC] segar token', e); });
    } else {
      loadMessaging().catch(function () { push.supported = false; });
    }
    // Log keluar: buang token peranti ini supaya notifikasi orang lain tak masuk ke telefon kongsi
    JMC.onBeforeSignOut(function () {
      var t = null; try { t = localStorage.getItem(LS_TOKEN); localStorage.removeItem(LS_TOKEN); } catch (e) {}
      var jobs = [];
      if (t) jobs.push(fs.deleteDoc(fs.doc(db, 'users', user.uid, 'devices', t)));
      if (messaging && msgMod) jobs.push(msgMod.deleteToken(messaging));
      return Promise.all(jobs.map(function (p) { return p.catch(function () {}); }));
    });

    // Rekod "terakhir dilihat" sekali setiap sesi
    try {
      if (!sessionStorage.getItem('jmc_seen')) {
        sessionStorage.setItem('jmc_seen', '1');
        fs.updateDoc(fs.doc(db, 'users', user.uid), { lastSeen: fs.serverTimestamp() }).catch(function () {});
      }
    } catch (e) {}

    /* ---------- Panel admin ---------- */
    var md = null, users = [];
    function openAdmin(tab) {
      if (!md) {
        md = document.createElement('div'); md.className = 'jmc-md'; md.setAttribute('role', 'dialog'); md.setAttribute('aria-modal', 'true');
        md.innerHTML = '<div class="box"><div class="mh"><h3>Pengguna &amp; Notifikasi</h3><button class="btn" type="button" data-x>Tutup</button></div>' +
          '<div class="tabs">' + (me.role === 'admin' ? '<button class="tab" data-t="users">Pengguna</button><button class="tab" data-t="new">Tambah staf</button>' : '') +
          '<button class="tab" data-t="send">Hantar notifikasi</button></div><div class="mb" id="jmcMb"></div></div>';
        document.body.appendChild(md);
        md.addEventListener('click', function (e) {
          if (e.target === md || e.target.closest('[data-x]')) { md.classList.remove('on'); return; }
          var t = e.target.closest('[data-t]'); if (t) showTab(t.dataset.t);
        });
      }
      md.classList.add('on');
      showTab(tab);
    }
    function showTab(t) {
      md.querySelectorAll('.tab').forEach(function (b) { b.classList.toggle('on', b.dataset.t === t); });
      var mb = q('#jmcMb', md);
      if (t === 'users') renderUsers(mb);
      else if (t === 'new') renderNew(mb);
      else renderSend(mb);
    }
    function options(map, sel, blank) {
      return (blank ? '<option value="">' + esc(blank) + '</option>' : '') + Object.keys(map).map(function (k) {
        return '<option value="' + esc(k) + '"' + (k === sel ? ' selected' : '') + '>' + esc(map[k]) + '</option>';
      }).join('');
    }
    function loadUsers() {
      return fs.getDocs(fs.query(fs.collection(db, 'users'), fs.orderBy('name'))).then(function (snap) {
        users = snap.docs.map(function (d) { var x = d.data(); x.uid = d.id; return x; });
        return users;
      });
    }
    function renderUsers(mb) {
      mb.innerHTML = '<div class="jmc-empty">Memuatkan pengguna…</div>';
      loadUsers().then(function () {
        var pending = users.filter(function (u) { return u.role === 'pending' || !u.active; }).length;
        mb.innerHTML = (pending ? '<p class="jmc-note" style="margin:0 0 10px"><span class="jmc-tag">' + pending + ' menunggu</span> Tetapkan peranan &amp; jabatan, tandakan Aktif, kemudian Simpan.</p>' : '') +
          '<table class="jmc-tbl"><thead><tr><th>Nama / emel</th><th>Peranan</th><th>Jabatan</th><th>Aktif</th><th></th></tr></thead><tbody>' +
          users.map(function (u) {
            return '<tr data-uid="' + esc(u.uid) + '"><td><input data-f="name" value="' + esc(u.name) + '" maxlength="80"><small>' + esc(u.email) + (u.lastSeen ? ' · dilihat ' + esc(when(u.lastSeen)) : '') + '</small></td>' +
              '<td><select data-f="role">' + options(CFG.roles, u.role) + '</select></td>' +
              '<td><select data-f="dept">' + options(CFG.depts, u.dept, '—') + '</select></td>' +
              '<td><input type="checkbox" data-f="active"' + (u.active ? ' checked' : '') + ' aria-label="Aktif"></td>' +
              '<td><button class="btn p" type="button" data-save>Simpan</button></td></tr>';
          }).join('') + '</tbody></table>' +
          '<p class="jmc-note">Nyahaktif staf yang berhenti kerja: buang tanda Aktif. Untuk sekat log masuk sepenuhnya, "Disable account" juga di Firebase Console → Authentication.</p>';
        mb.querySelectorAll('[data-save]').forEach(function (b) {
          b.onclick = function () {
            var tr = b.closest('tr'), uid = tr.dataset.uid;
            var data = {
              name: q('[data-f=name]', tr).value.trim().slice(0, 80),
              role: q('[data-f=role]', tr).value,
              dept: q('[data-f=dept]', tr).value,
              active: q('[data-f=active]', tr).checked
            };
            if (uid === user.uid && (data.role !== 'admin' || !data.active) && !confirm('Anda akan buang akses admin anda sendiri. Teruskan?')) return;
            b.disabled = true;
            fs.updateDoc(fs.doc(db, 'users', uid), data).then(function () { b.textContent = 'Disimpan'; setTimeout(function () { b.textContent = 'Simpan'; b.disabled = false; }, 1500); })
              .catch(function (e) { b.disabled = false; alert('Gagal simpan: ' + e.message); });
          };
        });
      }).catch(function (e) { mb.innerHTML = '<div class="jmc-empty">Gagal muat pengguna: ' + esc(e.message) + '</div>'; });
    }

    function renderNew(mb) {
      mb.innerHTML = '<form class="jmc-form" id="jmcNew"><div><label>Nama penuh</label><input name="name" required maxlength="80"></div>' +
        '<div><label>Emel</label><input name="email" type="email" required maxlength="254"></div>' +
        '<div class="jmc-row"><div><label>Peranan</label><select name="role">' + options({ staff: CFG.roles.staff, hod: CFG.roles.hod, admin: CFG.roles.admin }, 'staff') + '</select></div>' +
        '<div><label>Jabatan</label><select name="dept">' + options(CFG.depts, '', '—') + '</select></div></div>' +
        '<button class="btn p" type="submit">Cipta akaun &amp; hantar emel set password</button>' +
        '<p class="jmc-note" style="margin:0">Staf akan terima emel daripada Firebase untuk tetapkan password sendiri. Admin tidak perlu tahu password staf.</p></form>';
      q('#jmcNew', mb).onsubmit = function (ev) {
        ev.preventDefault();
        var f = ev.target, btn = q('button[type=submit]', f);
        var data = { name: f.name.value.trim(), email: f.email.value.trim().toLowerCase(), role: f.role.value, dept: f.dept.value };
        if (!data.name || !data.email) return;
        btn.disabled = true; btn.textContent = 'Mencipta…';
        createStaff(data).then(function () {
          hubToast('Akaun ' + data.email + ' dicipta. Emel set password dihantar.');
          f.reset(); btn.disabled = false; btn.textContent = 'Cipta akaun & hantar emel set password';
        }).catch(function (e) {
          btn.disabled = false; btn.textContent = 'Cipta akaun & hantar emel set password';
          var m = e.code === 'auth/email-already-in-use' ? 'Emel ini sudah ada akaun. Luluskan dalam tab Pengguna.'
            : e.code === 'auth/operation-not-allowed' || e.code === 'auth/admin-restricted-operation' ? 'Pendaftaran dimatikan dalam Firebase. Cipta akaun di Firebase Console → Authentication → Add user.'
            : e.message;
          alert(m);
        });
      };
    }
    // Cipta akaun guna instance Firebase kedua (memori sahaja) supaya sesi admin tidak terganggu
    function createStaff(data) {
      var G = 'https://www.gstatic.com/firebasejs/' + CFG.sdkVersion + '/';
      var tmpPw = randomPassword();
      var A = JMC.fb.app, Au = JMC.fb.auth, app2;
      try { app2 = A.getApp('jmc-creator'); } catch (e) { app2 = A.initializeApp(CFG.firebase, 'jmc-creator'); }
      var auth2 = (function () { try { return Au.initializeAuth(app2, { persistence: Au.inMemoryPersistence }); } catch (e) { return Au.getAuth(app2); } })();
      return Au.createUserWithEmailAndPassword(auth2, data.email, tmpPw).then(function (cred) {
        var uid = cred.user.uid;
        return Au.signOut(auth2).then(function () {
          return fs.setDoc(fs.doc(db, 'users', uid), { name: data.name, email: data.email, role: data.role, dept: data.dept, active: true, createdAt: fs.serverTimestamp(), createdBy: user.uid });
        });
      }).then(function () { return Au.sendPasswordResetEmail(JMC.auth, data.email); });
    }
    function randomPassword() {
      var a = new Uint8Array(18); crypto.getRandomValues(a);
      return Array.from(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('') + 'Aa1!';
    }

    function renderSend(mb) {
      var isAdmin = me.role === 'admin';
      var navOpts = [].map.call(document.querySelectorAll('#nav button[data-v]'), function (b) {
        return b.style.display === 'none' ? '' : '<option value="' + esc(b.dataset.v) + '">' + esc(b.title || b.textContent.trim()) + '</option>';
      }).join('');
      mb.innerHTML = '<form class="jmc-form" id="jmcSend">' +
        '<div class="jmc-row"><div><label>Hantar kepada</label><select name="kind">' +
        (isAdmin ? '<option value="all">Semua staf</option><option value="dept">Jabatan</option><option value="role">Peranan</option><option value="user">Individu</option>'
                 : '<option value="dept">Jabatan saya</option>') +
        '</select></div><div><label>Pilihan</label><select name="val"></select></div></div>' +
        '<div><label>Tajuk</label><input name="title" required maxlength="80" placeholder="Contoh: Mesyuarat pagi esok 8.30"></div>' +
        '<div><label>Mesej</label><textarea name="body" maxlength="300"></textarea></div>' +
        '<div><label>Buka modul bila ditekan (pilihan)</label><select name="link"><option value="">—</option>' + navOpts + '</select></div>' +
        '<button class="btn p" type="submit">Hantar</button><p class="jmc-note" id="jmcSendRes" style="margin:0"></p></form>';
      var f = q('#jmcSend', mb);
      function fillVal() {
        var k = f.kind.value, v = f.val;
        v.disabled = k === 'all';
        if (k === 'all') v.innerHTML = '<option value="">—</option>';
        else if (k === 'dept') v.innerHTML = isAdmin ? options(CFG.depts, '') : options(pick(CFG.depts, [me.dept]), me.dept);
        else if (k === 'role') v.innerHTML = options(pick(CFG.roles, ['admin', 'hod', 'staff']), 'staff');
        else {
          v.innerHTML = '<option>Memuatkan…</option>';
          (users.length ? Promise.resolve(users) : loadUsers()).then(function () {
            var list = users.filter(function (u) { return u.active; });
            v.innerHTML = list.map(function (u) { return '<option value="' + esc(u.uid) + '">' + esc(u.name) + '</option>'; }).join('');
          });
        }
      }
      f.kind.onchange = fillVal; fillVal();
      f.onsubmit = function (ev) {
        ev.preventDefault();
        var res = q('#jmcSendRes', f), btn = q('button[type=submit]', f);
        if (!CFG.coreUrl || /^ISI_/.test(CFG.coreUrl)) { res.textContent = 'coreUrl belum diisi dalam auth/firebase-config.js'; return; }
        var to = { kind: f.kind.value, value: f.val.value };
        btn.disabled = true; res.textContent = 'Menghantar…';
        fetch(CFG.coreUrl, {
          method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action: 'notify', to: to, title: f.title.value.trim(), body: f.body.value.trim(), link: f.link.value })
        }).then(function (r) { return r.json(); }).then(function (j) {
          btn.disabled = false;
          if (!j.ok) throw new Error(j.error || 'Gagal');
          res.textContent = 'Dihantar kepada ' + j.recipients + ' orang (' + j.pushed + ' peranti menerima push).';
          f.title.value = ''; f.body.value = '';
        }).catch(function (e) { btn.disabled = false; res.textContent = 'Gagal: ' + e.message; });
      };
    }
    function pick(map, keys) { var o = {}; keys.forEach(function (k) { if (map[k]) o[k] = map[k]; }); return o; }
  }

  /* ---------- Helper ---------- */
  function navigate(link) {
    link = String(link || '');
    var btn = document.querySelector('#nav button[data-v="' + (window.CSS && CSS.escape ? CSS.escape(link) : link) + '"]');
    if (btn) {
      var grp = btn.closest('.ngrp'); if (grp) { var gh = grp.querySelector('.gh'); if (gh && gh.getAttribute('aria-expanded') !== 'true') gh.click(); }
      btn.click(); return;
    }
    try {
      var u = new URL(link, location.href);
      if (u.origin === location.origin) location.href = u.href; // hanya pautan dalaman
    } catch (e) {}
  }
  function initials(s) {
    var p = String(s || '?').replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean);
    return ((p[0] || '?')[0] + (p[1] ? p[1][0] : '')).toUpperCase();
  }
  function when(ts) {
    if (!ts) return 'baru sahaja';
    var d = ts.toDate ? ts.toDate() : new Date(ts);
    if (isNaN(d)) return '';
    var s = Math.round((Date.now() - d) / 1000);
    if (s < 60) return 'baru sahaja';
    if (s < 3600) return Math.floor(s / 60) + ' minit lalu';
    if (s < 86400) return Math.floor(s / 3600) + ' jam lalu';
    if (s < 7 * 86400) return Math.floor(s / 86400) + ' hari lalu';
    return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
  }
  function hubToast(m) {
    var t = document.getElementById('toast');
    if (!t) { alert(m); return; }
    t.textContent = m; t.classList.add('on'); clearTimeout(t._jmc); t._jmc = setTimeout(function () { t.classList.remove('on'); }, 3200);
  }
})();

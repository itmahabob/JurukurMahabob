/**
 * JMCCore.gs — Apps Script pusat untuk notifikasi & CSV terlindung
 * ------------------------------------------------------------------
 * Projek Apps Script BAHARU yang berdiri sendiri (script.google.com → New project).
 * Fail dalam projek ini: JMCCore.gs (fail ini), JMCAuth.gs (salinan sama), appsscript.json.
 *
 * Fungsi:
 *   POST action=notify   — hantar notifikasi (inbox dalam app + push ke telefon)
 *                          Dipanggil dari panel admin hub (ID token) atau skrip lain (JMC_CORE_SECRET).
 *   GET  action=csv      — ganti "Publish to web": pulangkan CSV sesuatu tab selepas semak login.
 *   runDailyReminders()  — trigger harian: tarikh tamat (kalibrasi, roadtax, ...) dalam Sheets.
 *   siteDailyReminder()  — trigger hari bekerja: peringatan hantar laporan harian.
 *
 * Script Properties (Project Settings → Script properties):
 *   SA_KEY            — kandungan penuh fail JSON service account Firebase (rahsia!)
 *   JMC_CORE_SECRET   — dijana oleh jmcInitSecret(); salin ke skrip lain yang guna jmcNotify_()
 *
 * Deploy → New deployment → Web app → Execute as: Me, Who has access: Anyone.
 * ("Anyone" diperlukan kerana staf tidak log masuk Google; setiap permintaan disemak oleh JMCAuth.)
 */

/* =================== KONFIGURASI =================== */

// Sumber CSV terlindung. Alias mesti sama dengan csvRoutes dalam auth/firebase-config.js.
// id: ID spreadsheet SEBENAR (dari URL .../spreadsheets/d/<ID>/edit), bukan ID "2PACX" yang di-publish.
// sheet: nama tab. depts (pilihan): hadkan kepada jabatan tertentu (admin sentiasa boleh).
var CSV_SOURCES = {
  // inventori: { id: 'ISI_SPREADSHEET_ID', sheet: 'Inventori' },
  // qc:        { id: 'ISI_SPREADSHEET_ID', sheet: 'QC', depts: ['pelan'] },
};

// Peringatan tarikh tamat. Satu notifikasi ringkasan setiap peringatan (bukan satu bagi setiap baris).
// days: hantar bila baki hari tepat sama dengan nilai ini. overdueOnMonday: senarai yang sudah lewat setiap Isnin.
var REMINDERS = [
  // { name: 'Kalibrasi alat', id: 'ISI_SPREADSHEET_ID', sheet: 'Inventori', dateCol: 'Tarikh Kalibrasi Seterusnya',
  //   labelCol: 'Nama Alat', days: [30, 14, 7, 1, 0], overdueOnMonday: true, to: { kind: 'dept', value: 'ops' }, link: 'app:inventory' },
  // { name: 'Roadtax kenderaan', id: 'ISI_SPREADSHEET_ID', sheet: 'Kenderaan', dateCol: 'Roadtax Tamat',
  //   labelCol: 'No Plat', days: [30, 7, 1], overdueOnMonday: true, to: { kind: 'dept', value: 'site' }, link: 'app:site-kenderaan' },
];

// Peringatan laporan harian (hari bekerja). Set enabled:false untuk matikan.
var SITE_REMINDER = { enabled: true, to: { kind: 'dept', value: 'site' }, title: 'Laporan harian', body: 'Jangan lupa hantar laporan harian tapak hari ini.', link: 'app:site' };

var TZ = 'Asia/Kuala_Lumpur';

/* =================== WEB APP =================== */

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.action === 'csv') {
    var src = CSV_SOURCES[p.src];
    var who = jmcRequireUser_(e, src && src.depts ? { depts: src.depts } : null);
    if (who.denied) return who.denied;
    if (!who.user) return json_({ ok: false, error: 'unauthorized' }); // CSV sentiasa wajib login, walau MODE 'warn'
    if (!src) return json_({ ok: false, error: 'unknown-source' });
    return ContentService.createTextOutput(sheetCsv_(src)).setMimeType(ContentService.MimeType.CSV);
  }
  return json_({ ok: true, service: 'JMC Core' });
}

function doPost(e) {
  var body = {};
  try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { return json_({ ok: false, error: 'bad-json' }); }

  if (body.action !== 'notify') return json_({ ok: false, error: 'unknown-action' });

  var from = 'Sistem', sender = null;
  var secret = PropertiesService.getScriptProperties().getProperty('JMC_CORE_SECRET');
  if (body.secret) {
    if (!secret || !safeEq_(body.secret, secret)) return json_({ ok: false, error: 'unauthorized' });
    from = String(body.from || 'Sistem').slice(0, 60);
  } else {
    var who = jmcRequireUser_(e, { roles: ['admin', 'hod'] });
    if (who.denied) return who.denied;
    if (!who.user) return json_({ ok: false, error: 'unauthorized' }); // hantar notifikasi sentiasa wajib login
    sender = who.user; from = sender.name || sender.email;
    // HOD hanya boleh hantar kepada jabatan sendiri
    if (sender.role !== 'admin' && !(body.to && body.to.kind === 'dept' && body.to.value === sender.dept)) {
      return json_({ ok: false, error: 'HOD hanya boleh hantar kepada jabatan sendiri' });
    }
  }

  var title = String(body.title || '').trim().slice(0, 80);
  if (!title) return json_({ ok: false, error: 'Tajuk wajib diisi' });
  var link = String(body.link || '').slice(0, 200);
  if (link && !/^[a-z]+(:[a-z0-9-]+)?$/i.test(link)) link = ''; // hanya kunci menu hub, contoh "app:site"

  try {
    var r = notify_(body.to || {}, { title: title, body: String(body.body || '').slice(0, 300), link: link, from: from });
    return json_({ ok: true, recipients: r.recipients, pushed: r.pushed, failed: r.failed });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: String(err.message || err) });
  }
}

/* =================== NOTIFIKASI =================== */

/**
 * Hantar ke inbox Firestore + push FCM.
 * @param {{kind:string, value:*}} to  all | dept | role | user (uid) | users ([uid]) | email
 */
function notify_(to, msg) {
  var users = listUsers_().filter(function (u) { return u.active && u.role !== 'pending'; });
  var kind = to.kind || 'all', val = to.value;
  var targets = users.filter(function (u) {
    if (kind === 'all') return true;
    if (kind === 'dept') return u.dept === val;
    if (kind === 'role') return u.role === val;
    if (kind === 'user') return u.uid === val;
    if (kind === 'users') return (val || []).indexOf(u.uid) !== -1;
    if (kind === 'email') return String(u.email).toLowerCase() === String(val || '').toLowerCase();
    return false;
  });
  if (!targets.length) return { recipients: 0, pushed: 0, failed: 0 };

  var now = new Date().toISOString();
  var id = Utilities.getUuid().replace(/-/g, '').slice(0, 20);

  // 1) Inbox — satu permintaan commit untuk semua penerima
  var writes = targets.map(function (u) {
    return { update: { name: docName_('users/' + u.uid + '/inbox/' + id), fields: {
      title: { stringValue: msg.title }, body: { stringValue: msg.body || '' }, link: { stringValue: msg.link || '' },
      from: { stringValue: msg.from || '' }, read: { booleanValue: false }, createdAt: { timestampValue: now } } } };
  });
  fsApi_('post', ':commit', { writes: writes });

  // 2) Push — semua peranti penerima
  var uidSet = {}; targets.forEach(function (u) { uidSet[u.uid] = true; });
  var devices = listDevices_().filter(function (d) { return uidSet[d.uid]; });
  if (!devices.length) return { recipients: targets.length, pushed: 0, failed: 0 };

  var tok = saToken_();
  var reqs = devices.map(function (d) {
    return {
      url: 'https://fcm.googleapis.com/v1/projects/' + projectId_() + '/messages:send',
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { Authorization: 'Bearer ' + tok },
      payload: JSON.stringify({ message: {
        token: d.token,
        data: { title: msg.title, body: msg.body || '', link: msg.link || '', id: id },
        webpush: { headers: { Urgency: 'high', TTL: '86400' } }
      } })
    };
  });
  var pushed = 0, failed = 0, stale = [];
  UrlFetchApp.fetchAll(reqs).forEach(function (res, i) {
    var code = res.getResponseCode();
    if (code === 200) { pushed++; return; }
    failed++;
    var txt = res.getContentText();
    // Token mati (app dibuang / permission ditarik) → padam supaya tak cuba lagi
    if (code === 404 || /UNREGISTERED|registration token is not a valid/i.test(txt)) stale.push(devices[i]);
    else console.warn('FCM ' + code + ': ' + txt.slice(0, 300));
  });
  stale.forEach(function (d) { fsApi_('delete', '/' + d.path.split('/').map(encodeURIComponent).join('/')); });
  return { recipients: targets.length, pushed: pushed, failed: failed };
}

function listUsers_() {
  var out = [], pageToken = '';
  do {
    var r = fsApi_('get', '/users?pageSize=300' + (pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : ''));
    (r.documents || []).forEach(function (d) {
      var f = d.fields || {}, s = function (k) { return f[k] && f[k].stringValue || ''; };
      out.push({ uid: d.name.split('/').pop(), email: s('email'), name: s('name'), role: s('role'), dept: s('dept'), active: !!(f.active && f.active.booleanValue) });
    });
    pageToken = r.nextPageToken || '';
  } while (pageToken);
  return out;
}

// Semua token peranti (collection group "devices") dalam satu query
function listDevices_() {
  var rows = fsApi_('post', ':runQuery', { structuredQuery: { from: [{ collectionId: 'devices', allDescendants: true }] } });
  var prefix = 'projects/' + projectId_() + '/databases/(default)/documents/';
  return (rows || []).filter(function (r) { return r.document; }).map(function (r) {
    var path = r.document.name.slice(prefix.length); // users/{uid}/devices/{token}
    var parts = path.split('/');
    var f = r.document.fields || {};
    return { uid: parts[1], token: (f.token && f.token.stringValue) || parts[3], path: path };
  });
}

/* =================== CSV TERLINDUNG =================== */

function sheetCsv_(src) {
  var ss = SpreadsheetApp.openById(src.id);
  var sh = src.sheet ? ss.getSheetByName(src.sheet) : ss.getSheets()[0];
  if (!sh) throw new Error('Tab tidak dijumpai: ' + src.sheet);
  var vals = sh.getDataRange().getDisplayValues();
  return vals.map(function (row) {
    return row.map(function (c) { c = String(c); return /[",\r\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(',');
  }).join('\r\n');
}

/* =================== PERINGATAN BERJADUAL =================== */

function runDailyReminders() {
  var today = startOfDay_(new Date());
  var isMonday = Utilities.formatDate(new Date(), TZ, 'u') === '1';
  REMINDERS.forEach(function (rm) {
    try {
      var sh = SpreadsheetApp.openById(rm.id).getSheetByName(rm.sheet);
      if (!sh) throw new Error('Tab tiada: ' + rm.sheet);
      var vals = sh.getDataRange().getValues();
      var head = vals.shift().map(function (h) { return String(h).trim().toLowerCase(); });
      var di = head.indexOf(rm.dateCol.toLowerCase()), li = head.indexOf(rm.labelCol.toLowerCase());
      if (di < 0 || li < 0) throw new Error('Lajur tidak dijumpai: ' + rm.dateCol + ' / ' + rm.labelCol);
      var due = [], late = [];
      vals.forEach(function (row) {
        var d = parseDate_(row[di]); if (!d || !row[li]) return;
        var left = Math.round((startOfDay_(d) - today) / 864e5);
        if (rm.days.indexOf(left) !== -1) due.push({ label: row[li], left: left, d: d });
        else if (left < 0 && rm.overdueOnMonday && isMonday) late.push({ label: row[li], left: left, d: d });
      });
      var items = due.concat(late);
      if (!items.length) return;
      var lines = items.slice(0, 8).map(function (x) {
        var when = x.left === 0 ? 'hari ini' : x.left < 0 ? 'lewat ' + (-x.left) + ' hari' : x.left + ' hari lagi';
        return '• ' + x.label + ' — ' + when + ' (' + Utilities.formatDate(x.d, TZ, 'dd/MM/yyyy') + ')';
      });
      if (items.length > 8) lines.push('…dan ' + (items.length - 8) + ' lagi');
      notify_(rm.to, { title: rm.name + ': ' + items.length + ' perlu tindakan', body: lines.join('\n'), link: rm.link || '', from: 'Peringatan automatik' });
    } catch (err) {
      console.error('[Peringatan ' + rm.name + '] ' + err);
    }
  });
}

function siteDailyReminder() {
  if (!SITE_REMINDER.enabled) return;
  var dow = Number(Utilities.formatDate(new Date(), TZ, 'u')); // 1=Isnin … 7=Ahad
  if (dow > 5) return;
  notify_(SITE_REMINDER.to, { title: SITE_REMINDER.title, body: SITE_REMINDER.body, link: SITE_REMINDER.link, from: 'Peringatan automatik' });
}

/* =================== SETUP (jalankan sekali dari editor) =================== */

/** Jana JMC_CORE_SECRET. Salin nilai dari log ke Script Properties skrip lain yang guna jmcNotify_(). */
function jmcInitSecret() {
  var s = Utilities.getUuid() + Utilities.getUuid();
  PropertiesService.getScriptProperties().setProperty('JMC_CORE_SECRET', s);
  console.log('JMC_CORE_SECRET = ' + s);
}

/** Cipta trigger: peringatan tarikh 8 pagi setiap hari, laporan harian 5 petang hari bekerja. */
function jmcSetupTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (['runDailyReminders', 'siteDailyReminder'].indexOf(t.getHandlerFunction()) !== -1) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('runDailyReminders').timeBased().everyDays(1).atHour(8).inTimezone(TZ).create();
  ScriptApp.newTrigger('siteDailyReminder').timeBased().everyDays(1).atHour(17).inTimezone(TZ).create();
  console.log('Trigger dicipta.');
}

/** Uji: hantar notifikasi kepada satu emel staf. Tukar emel dan jalankan. */
function jmcTestNotify() {
  var r = notify_({ kind: 'email', value: 'ISI_EMEL_ANDA@contoh.com' }, { title: 'Ujian notifikasi JMC', body: 'Jika anda nampak ini, push berfungsi.', link: 'home', from: 'Ujian' });
  console.log(JSON.stringify(r));
}

/* =================== HELPER =================== */

function projectId_() { return JMC_AUTH.PROJECT_ID; }
function docName_(path) { return 'projects/' + projectId_() + '/databases/(default)/documents/' + path; }

function fsApi_(method, path, payload) {
  var url = 'https://firestore.googleapis.com/v1/projects/' + projectId_() + '/databases/(default)/documents' + path;
  var opt = { method: method, muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + saToken_() } };
  if (payload) { opt.contentType = 'application/json'; opt.payload = JSON.stringify(payload); }
  var res = UrlFetchApp.fetch(url, opt);
  var code = res.getResponseCode();
  if (code >= 300 && !(method === 'delete' && code === 404)) throw new Error('Firestore ' + code + ': ' + res.getContentText().slice(0, 300));
  var txt = res.getContentText();
  return txt ? JSON.parse(txt) : {};
}

// Access token OAuth dari service account (JWT ditandatangani di sini, tiada pustaka luar)
function saToken_() {
  var cache = CacheService.getScriptCache();
  var hit = cache.get('jmc_sa_token');
  if (hit) return hit;
  var raw = PropertiesService.getScriptProperties().getProperty('SA_KEY');
  if (!raw) throw new Error('SA_KEY belum diset dalam Script Properties');
  var sa = JSON.parse(raw);
  var now = Math.floor(Date.now() / 1000);
  var b64 = function (o) { return Utilities.base64EncodeWebSafe(Utilities.newBlob(JSON.stringify(o)).getBytes()).replace(/=+$/, ''); };
  var unsigned = b64({ alg: 'RS256', typ: 'JWT' }) + '.' + b64({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600
  });
  var sig = Utilities.base64EncodeWebSafe(Utilities.computeRsaSha256Signature(unsigned, sa.private_key)).replace(/=+$/, '');
  var res = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
    method: 'post', muteHttpExceptions: true,
    payload: { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: unsigned + '.' + sig }
  });
  if (res.getResponseCode() !== 200) throw new Error('Token service account gagal: ' + res.getContentText().slice(0, 200));
  var tok = JSON.parse(res.getContentText()).access_token;
  cache.put('jmc_sa_token', tok, 3000);
  return tok;
}

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function safeEq_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  var r = 0; for (var i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

function startOfDay_(d) {
  var s = Utilities.formatDate(d, TZ, 'yyyy-MM-dd').split('-');
  return new Date(Number(s[0]), Number(s[1]) - 1, Number(s[2]));
}

// Terima objek Date dari Sheets, atau teks DD/MM/YYYY / YYYY-MM-DD
function parseDate_(v) {
  if (v instanceof Date && !isNaN(v)) return v;
  var s = String(v || '').trim(), m;
  if ((m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/))) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return null;
}

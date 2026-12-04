/**
 * JMCAuth.gs — semakan log masuk Firebase untuk Apps Script SEDIA ADA
 * ------------------------------------------------------------------
 * Tampal fail ini (File → + → Script, namakan "JMCAuth") ke dalam SETIAP projek
 * Apps Script yang dipanggil oleh dashboard (Laporan Harian, Laporan Kenderaan,
 * Status Site, Status Pelan, Checklist Plan, Inventori, HOD Akaun, ...).
 *
 * Kemudian tambah 2 baris di permulaan doGet DAN doPost:
 *
 *   function doPost(e) {
 *     var who = jmcRequireUser_(e);            // atau jmcRequireUser_(e, { depts: ['site'] })
 *     if (who.denied) return who.denied;
 *     // ... kod asal; who.user = { uid, email, name, role, dept }
 *   }
 *
 * Dashboard menghantar ID token Firebase sebagai parameter ?idToken=... secara automatik
 * (auth/jmc-auth.js). Token disahkan dengan membaca profil users/{uid} di Firestore
 * MENGGUNAKAN token itu sendiri — Firestore menolak token palsu/tamat tempoh, dan
 * Rules hanya benarkan pengguna baca profil sendiri. Tiada kunci rahsia diperlukan di sini.
 *
 * MODE:
 *   'warn'    — masa peralihan: permintaan tanpa login masih diterima, cuma dilog.
 *               Semak Executions → log "[JMCAuth] DITERIMA TANPA LOGIN" sehingga tiada lagi.
 *   'enforce' — tolak semua permintaan tanpa login yang sah. Tukar ke ini selepas
 *               semua staf sudah guna versi dashboard yang baharu.
 */
var JMC_AUTH = {
  PROJECT_ID: 'ISI_PROJECT_ID',
  MODE: 'warn',
  // Untuk jmcNotify_() — URL /exec JMC Core. Rahsia disimpan dalam Script Properties: JMC_CORE_SECRET
  CORE_URL: 'ISI_URL_JMC_CORE_EXEC'
};

/**
 * @param {Object} e   event doGet/doPost
 * @param {Object=} opts { depts: ['site'], roles: ['admin','hod'] } — admin sentiasa dibenarkan
 * @return {{user: ?Object, denied: ?GoogleAppsScript.Content.TextOutput}}
 */
function jmcRequireUser_(e, opts) {
  opts = opts || {};
  var token = (e && e.parameter && e.parameter.idToken) || '';
  var user = null, reason = '';
  try {
    user = jmcVerifyToken_(token);
    if (user.role !== 'admin') {
      if (opts.depts && opts.depts.indexOf(user.dept) === -1) { reason = 'forbidden'; user = null; }
      else if (opts.roles && opts.roles.indexOf(user.role) === -1) { reason = 'forbidden'; user = null; }
    }
  } catch (err) {
    reason = err.message || String(err);
  }
  if (user) return { user: user, denied: null };

  if (JMC_AUTH.MODE !== 'enforce' && reason !== 'forbidden') {
    console.warn('[JMCAuth] DITERIMA TANPA LOGIN (' + reason + ')');
    return { user: null, denied: null };
  }
  var msg = reason === 'forbidden' ? 'Anda tiada akses kepada data ini.'
    : reason === 'inactive' ? 'Akaun anda belum diaktifkan oleh admin.'
    : 'Sesi log masuk tidak sah atau tamat. Sila muat semula dan log masuk.';
  // Pelbagai nama medan supaya modul lama (success/status/ok/mesej) semua faham ia gagal
  var body = { ok: false, success: false, status: 'error', error: reason === 'forbidden' ? 'forbidden' : 'unauthorized', message: msg, mesej: msg };
  return { user: null, denied: ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON) };
}

function jmcVerifyToken_(token) {
  if (!token) throw new Error('no-token');
  var parts = String(token).split('.');
  if (parts.length !== 3) throw new Error('bad-token');
  var payload;
  try {
    var seg = parts[1] + '==='.slice((parts[1].length + 3) % 4);
    payload = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(seg)).getDataAsString());
  } catch (err) { throw new Error('bad-token'); }
  // Semakan awal (murah). Pengesahan tandatangan sebenar dibuat oleh Firestore di bawah.
  if (payload.aud !== JMC_AUTH.PROJECT_ID) throw new Error('wrong-project');
  var now = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp < now) throw new Error('expired');
  var uid = payload.user_id || payload.sub;
  if (!uid || !/^[A-Za-z0-9]{1,128}$/.test(uid)) throw new Error('bad-token');

  var cache = CacheService.getScriptCache();
  var key = 'jmcu_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token));
  var hit = cache.get(key);
  if (hit) return JSON.parse(hit);

  var res = UrlFetchApp.fetch(
    'https://firestore.googleapis.com/v1/projects/' + JMC_AUTH.PROJECT_ID + '/databases/(default)/documents/users/' + uid,
    { headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true });
  var code = res.getResponseCode();
  if (code === 401 || code === 403) throw new Error('invalid-token');
  if (code === 404) throw new Error('no-profile');
  if (code !== 200) throw new Error('verify-failed-' + code);

  var f = JSON.parse(res.getContentText()).fields || {};
  var s = function (k) { return f[k] && f[k].stringValue || ''; };
  var user = { uid: uid, email: s('email'), name: s('name'), role: s('role'), dept: s('dept'), active: !!(f.active && f.active.booleanValue) };
  if (!user.active || user.role === 'pending') throw new Error('inactive');

  // Cache sehingga 5 minit (atau sehingga token hampir tamat)
  var ttl = Math.min(300, payload.exp - now - 30);
  if (ttl > 0) cache.put(key, JSON.stringify(user), ttl);
  return user;
}

/**
 * Hantar notifikasi dari skrip ini melalui JMC Core (contoh: bila laporan baharu masuk).
 *   jmcNotify_({ kind: 'dept', value: 'site' }, 'Laporan harian baharu', 'Ali hantar laporan MCP 012/26', 'app:site');
 * Sasaran: {kind:'all'} | {kind:'dept',value:'site'} | {kind:'role',value:'hod'} | {kind:'user',value:uid} | {kind:'email',value:'a@b.com'}
 * Gagal secara senyap (notifikasi tak patut menggagalkan simpanan data).
 */
function jmcNotify_(to, title, body, link) {
  try {
    var secret = PropertiesService.getScriptProperties().getProperty('JMC_CORE_SECRET');
    if (!secret || /^ISI_/.test(JMC_AUTH.CORE_URL)) { console.warn('[JMCAuth] jmcNotify_: CORE_URL / JMC_CORE_SECRET belum diset'); return; }
    UrlFetchApp.fetch(JMC_AUTH.CORE_URL, {
      method: 'post', contentType: 'text/plain;charset=utf-8', muteHttpExceptions: true,
      payload: JSON.stringify({ action: 'notify', secret: secret, to: to, title: title, body: body || '', link: link || '', from: 'Sistem' })
    });
  } catch (err) {
    console.warn('[JMCAuth] jmcNotify_ gagal: ' + err);
  }
}

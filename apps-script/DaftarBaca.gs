/**
 * DaftarBaca.gs — bagi modul lain membaca senarai fail dari Daftar File
 * ------------------------------------------------------------------
 * Tampal fail ini (File → + → Script, namakan "DaftarBaca") ke dalam projek Apps Script
 * Status Pelan dan Laporan Harian Office. Kemudian:
 *
 *   1. Script Properties → DAFTAR_SHEET_ID = ID Google Sheet Daftar File (.../spreadsheets/d/<ID>/edit).
 *      Akaun yang deploy skrip ini mesti ada akses kepada Sheet itu.
 *   2. Jalankan ujiDaftarBaca sekali dan benarkan akses.
 *   3. Tambah satu baris dalam Code.gs:
 *        Status Pelan, dalam return getDashboardData():     daftar: daftarAktif_(),
 *        Laporan Office, dalam const out getSenarai():      daftar: daftarAktif_(),
 *   4. Manage deployments → Edit → New version (URL /exec kekal).
 *
 * Baca sahaja. Nama client (Tetuan) sengaja tidak dipulangkan.
 * Kalau Daftar File tidak dapat dibaca, modul asal terus berfungsi seperti biasa tanpa senarai ini.
 */
function daftarAktif_() {
  try {
    var cache = CacheService.getScriptCache(), ada = cache.get('daftar_aktif');
    if (ada) return JSON.parse(ada);
    var out = daftarBaca_(), s = JSON.stringify(out);
    if (s.length < 90000) cache.put('daftar_aktif', s, 120);
    return out;
  } catch (err) {
    console.warn('[DaftarBaca] ' + err);
    return [];
  }
}

function daftarBaca_() {
  var id = PropertiesService.getScriptProperties().getProperty('DAFTAR_SHEET_ID');
  if (!id) return [];
  var sh = SpreadsheetApp.openById(id.trim()).getSheetByName('DAFTAR');
  if (!sh) throw new Error('Tab DAFTAR tiada.');
  var v = sh.getDataRange().getValues(), h = v[0].map(String);
  var no = h.indexOf('No_Fail'), bidang = h.indexOf('Bidang'), perkara = h.indexOf('Perkara'), status = h.indexOf('Status'), deadline = h.indexOf('Deadline'), jenis = h.indexOf('Jenis_Kerja');
  if (Math.min(no, bidang, perkara, status, deadline) < 0) throw new Error('Header DAFTAR tidak lengkap.');
  return v.slice(1).filter(function (r) { return String(r[no]).trim() && String(r[status]).trim() === 'Aktif'; }).map(function (r) {
    return { no: String(r[no]).trim(), bidang: String(r[bidang]).trim(), perkara: String(r[perkara]).trim(), jenis: jenis < 0 ? '' : String(r[jenis]).trim(),
      deadline: r[deadline] instanceof Date ? Utilities.formatDate(r[deadline], 'Asia/Kuala_Lumpur', 'yyyy-MM-dd') : '' };
  });
}

function ujiDaftarBaca() {
  var senarai = daftarBaca_();
  console.log(senarai.length + ' fail aktif dibaca dari Daftar File.');
}

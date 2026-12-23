/**
 * DaftarQc.gs — bagi Kualiti Pelan (QC) membaca fail aktif dari Daftar File
 * ------------------------------------------------------------------
 * Tampal fail ini (File → + → Script, namakan "DaftarQc") ke dalam projek Apps Script DATA QC. Kemudian:
 *
 *   1. Script Properties → DAFTAR_SHEET_ID = ID Google Sheet Daftar File.
 *      Akaun yang deploy skrip ini mesti ada akses kepada Sheet itu.
 *   2. Jalankan ujiDaftarQc sekali.
 *   3. Dalam doPost() Code.gs: tambah 'getDaftarQc' pada senarai method yang dibenarkan, dan
 *        case 'getDaftarQc': data = getDaftarQc_(); break;
 *   4. Manage deployments → Edit → New version (URL /exec kekal).
 *
 * Baca sahaja. Nama client (Tetuan) dipulangkan di sini, jadi panggil HANYA selepas requireQcPortalUser_.
 * No. Fail ditukar ke format Sheet QC: MCP0622026 → 062/2026. Bidang UMAP → tab UTILITI.
 */
function getDaftarQc_() {
  var id = PropertiesService.getScriptProperties().getProperty('DAFTAR_SHEET_ID');
  if (!id) throw new Error('DAFTAR_SHEET_ID belum diisi dalam Script Properties.');
  var sh = SpreadsheetApp.openById(id.trim()).getSheetByName('DAFTAR');
  if (!sh) throw new Error('Tab DAFTAR tiada.');
  var v = sh.getDataRange().getValues(), h = v[0].map(String), k = {};
  ['No_Fail', 'Bidang', 'Tarikh', 'Perkara', 'Tetuan', 'Status'].forEach(function (n) {
    k[n] = h.indexOf(n);
    if (k[n] < 0) throw new Error('Header DAFTAR tidak lengkap: ' + n);
  });
  var out = [];
  v.slice(1).forEach(function (r) {
    var no = qcNoFail_(r[k.No_Fail]), bidang = String(r[k.Bidang]).trim();
    if (bidang === 'UMAP') bidang = 'UTILITI';
    if (!no || String(r[k.Status]).trim() !== 'Aktif' || !Object.prototype.hasOwnProperty.call(QC_TABS, bidang)) return;
    out.push({ no: no, bidang: bidang, perkara: String(r[k.Perkara]).trim(), tetuan: String(r[k.Tetuan]).trim(),
      tarikh: r[k.Tarikh] instanceof Date ? Utilities.formatDate(r[k.Tarikh], 'Asia/Kuala_Lumpur', 'yyyy-MM-dd') : '' });
  });
  return out;
}

function qcNoFail_(no) {
  var m = /^MCP(\d{3,})(\d{4})$/.exec(String(no).trim().toUpperCase());
  return m ? m[1] + '/' + m[2] : '';
}

function ujiDaftarQc() {
  if (qcNoFail_('MCP0622026') !== '062/2026' || qcNoFail_('MCP10222026') !== '1022/2026') throw new Error('Format nombor salah.');
  console.log(getDaftarQc_().length + ' fail aktif dibaca dari Daftar File.');
}

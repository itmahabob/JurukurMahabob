/**
 * DaftarFile.gs — Apps Script bagi modul "Daftar File/"
 * ------------------------------------------------------------------
 * SETUP (sekali sahaja):
 *   1. Cipta Google Sheet baru, contoh "JMC Daftar File". Extensions → Apps Script.
 *   2. Tampal fail ini sebagai Code.gs. Tambah satu lagi fail "JMCAuth" (salinan apps-script/JMCAuth.gs)
 *      dan isi PROJECT_ID di dalamnya, sama seperti auth/firebase-config.js.
 *   3. Jalankan fungsi sediakanDaftar. Tab DAFTAR dan SIRI akan dicipta.
 *   4. Dalam tab SIRI, isi kolum No_Terakhir: nombor terakhir yang SUDAH digunakan pada tahun mula
 *      (contoh 61). Isi 0 kalau belum ada. Selagi kosong, bidang itu belum boleh didaftarkan.
 *   5. (Pilihan) Script Properties → EMEL_PENDAFTAR: emel yang boleh mendaftar selain Admin, HOD dan
 *      Pengurus Operasi. Asingkan dengan koma.
 *   6. Deploy → New deployment → Web app → Execute as: Me, Who has access: Anyone.
 *      Salin URL /exec ke API_URL dalam "Daftar File/index.html".
 *
 * No. Fail: MCP + nombor (sekurang-kurangnya 3 digit) + tahun. Contoh MCP0622026, MCP10002027.
 * Setiap permintaan WAJIB login, walaupun MODE dalam JMCAuth ialah 'warn'.
 */
var DF_TZ = 'Asia/Kuala_Lumpur';
var DF_TAB = 'DAFTAR';
var DF_TAB_SIRI = 'SIRI';
var DF_TAB_PADAM = 'DAFTAR_PADAM';   // dicipta sendiri bila fail pertama dipadam
var DF_HDR = ['No_Fail', 'Bidang', 'Tarikh', 'Perkara', 'Tetuan', 'Status', 'Brief_Dihantar', 'Lokasi', 'Jenis_Kerja',
  'Surveyor', 'Kuantiti', 'Unit', 'Tarikh_Mula', 'Deadline', 'Skop', 'Catatan', 'Didaftar_Oleh', 'Dikemaskini', 'Req_ID'];
var DF_HDR_SIRI = ['Bidang', 'Dari', 'Hingga', 'Tahun_Mula_Sistem', 'No_Terakhir'];
var DF_SIRI = [['ENGINEERING', 1, 999], ['TITLE', 1000, 1999], ['UMAP', 2000, 2999], ['BIM', 3000, 3999], ['FOC & AMAL', 4000, 9999]];
var DF_STATUS = ['Aktif', 'Selesai', 'Batal'];
var DF_TARIKH = { Tarikh: 1, Tarikh_Mula: 1, Deadline: 1 };
var DF_MASA = { Brief_Dihantar: 1, Dikemaskini: 1 };

function doGet() { return dfJson_({ ok: true, data: 'API Daftar File aktif' }); }

function doPost(e) {
  try {
    var who = jmcRequireUser_(e);
    if (who.denied) return who.denied;
    if (!who.user) return dfJson_({ ok: false, error: 'unauthorized', message: 'Sila log masuk semula.' });
    var req = JSON.parse((e.postData && e.postData.contents) || '{}');
    var p = req.data || {};
    if (req.fn === 'senarai') return dfJson_({ ok: true, data: dfSenarai_(who.user) });
    var tulis = { daftar: dfDaftar_, kemaskini: dfKemaskini_, simpanBrief: dfSimpanBrief_, padam: dfPadam_ };
    if (!Object.prototype.hasOwnProperty.call(tulis, req.fn)) throw new Error('Fungsi tidak dibenarkan.');
    if (!dfBolehTulis_(who.user)) throw new Error('Akaun anda boleh lihat sahaja. Minta admin untuk akses mendaftar.');
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(20000)) throw new Error('Sistem sibuk, cuba lagi sebentar.');
    try {
      var hasil = tulis[req.fn](p, who.user);
      SpreadsheetApp.flush();
      return dfJson_({ ok: true, data: hasil });
    } finally { lock.releaseLock(); }
  } catch (err) {
    return dfJson_({ ok: false, error: String((err && err.message) || err) });
  }
}

function dfJson_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function dfBolehTulis_(u) {
  if (u.role === 'admin' || u.role === 'hod' || u.dept === 'ops') return true;
  var emel = String(PropertiesService.getScriptProperties().getProperty('EMEL_PENDAFTAR') || '').toLowerCase().split(/[\s,;]+/);
  return !!u.email && emel.indexOf(String(u.email).toLowerCase()) >= 0;
}

/* ---------- Setup ---------- */
function sediakanDaftar() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone(DF_TZ);
  var sh = ss.getSheetByName(DF_TAB) || ss.insertSheet(DF_TAB);
  if (!sh.getLastRow()) {
    sh.getRange(1, 1, 1, DF_HDR.length).setValues([DF_HDR]).setFontWeight('bold');
    sh.setFrozenRows(1);
    DF_HDR.forEach(function (h, i) {
      sh.getRange(2, i + 1, sh.getMaxRows() - 1, 1).setNumberFormat(DF_TARIKH[h] ? 'dd/mm/yyyy' : DF_MASA[h] ? 'dd/mm/yyyy hh:mm' : h === 'Kuantiti' ? '0.###' : '@');
    });
  }
  var sr = ss.getSheetByName(DF_TAB_SIRI) || ss.insertSheet(DF_TAB_SIRI);
  if (!sr.getLastRow()) {
    var tahun = Number(Utilities.formatDate(new Date(), DF_TZ, 'yyyy'));
    sr.getRange(1, 1, 1, DF_HDR_SIRI.length).setValues([DF_HDR_SIRI]).setFontWeight('bold');
    sr.getRange(2, 1, DF_SIRI.length, 4).setValues(DF_SIRI.map(function (s) { return s.concat(tahun); }));
    sr.setFrozenRows(1);
  }
}

/* ---------- Baca ---------- */
function dfSheet_(nama) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nama);
  if (!sh) throw new Error('Tab ' + nama + ' tiada. Jalankan sediakanDaftar dalam Apps Script.');
  return sh;
}

/** { sh, idx, rows } — kolum dicari ikut nama header, jadi susunan boleh diubah dalam Sheet. */
function dfBaca_() {
  var sh = dfSheet_(DF_TAB), v = sh.getDataRange().getValues(), idx = {};
  DF_HDR.forEach(function (h) {
    idx[h] = v[0].map(String).indexOf(h);
    if (idx[h] < 0) throw new Error('Kolum ' + h + ' tiada dalam tab ' + DF_TAB + '.');
  });
  return { sh: sh, idx: idx, rows: v.slice(1) };
}

function dfSiri_() {
  var v = dfSheet_(DF_TAB_SIRI).getDataRange().getValues().slice(1);
  return v.filter(function (r) { return String(r[0]).trim(); }).map(function (r) {
    return { bidang: String(r[0]).trim(), dari: Number(r[1]), hingga: Number(r[2]), tahunMula: Number(r[3]), akhir: r[4] === '' ? null : Number(r[4]) };
  });
}

function dfPecah_(no) {
  var m = String(no).trim().toUpperCase().match(/^MCP(\d{3,4})(20\d{2})$/);
  return m ? { n: Number(m[1]), tahun: Number(m[2]) } : null;
}

function dfRekod_(r, idx) {
  var o = {};
  DF_HDR.forEach(function (h) {
    if (h === 'Req_ID') return;
    var v = r[idx[h]];
    o[h] = v instanceof Date ? Utilities.formatDate(v, DF_TZ, DF_MASA[h] ? "yyyy-MM-dd'T'HH:mm" : 'yyyy-MM-dd') : String(v == null ? '' : v);
  });
  return o;
}

/** Nombor seterusnya bagi satu bidang dan tahun. { no } atau { sebab }. */
function dfSeterusnya_(s, tahun, rows, idx) {
  if (tahun < s.tahunMula) return { sebab: 'Tahun ' + tahun + ' sebelum sistem bermula.' };
  var max = s.dari - 1;
  if (tahun === s.tahunMula) {
    if (s.akhir === null || isNaN(s.akhir)) return { sebab: 'Isi No_Terakhir untuk ' + s.bidang + ' dalam tab SIRI dahulu.' };
    max = Math.max(max, s.akhir);
  }
  rows.forEach(function (r) {
    var p = dfPecah_(r[idx.No_Fail]);
    if (p && p.tahun === tahun && p.n >= s.dari && p.n <= s.hingga) max = Math.max(max, p.n);
  });
  if (max + 1 > s.hingga) return { sebab: 'Siri ' + s.bidang + ' tahun ' + tahun + ' sudah penuh.' };
  return { no: 'MCP' + ('00' + (max + 1)).slice(-Math.max(3, String(max + 1).length)) + tahun };
}

function dfSenarai_(user) {
  var d = dfBaca_(), tahun = Number(Utilities.formatDate(new Date(), DF_TZ, 'yyyy'));
  return {
    bolehTulis: dfBolehTulis_(user),
    fail: d.rows.filter(function (r) { return String(r[d.idx.No_Fail]).trim(); }).map(function (r) { return dfRekod_(r, d.idx); }),
    siri: dfSiri_().map(function (s) {
      var x = dfSeterusnya_(s, tahun, d.rows, d.idx);
      return { bidang: s.bidang, dari: s.dari, hingga: s.hingga, no: x.no || '', sebab: x.sebab || '' };
    })
  };
}

/* ---------- Tulis ---------- */
function dfTeks_(v, max) {
  var s = String(v == null ? '' : v).trim().slice(0, max);
  return /^[=+\-@]/.test(s) ? "'" + s : s;   // elak formula injection
}
function dfWajib_(v, max, label) { var s = dfTeks_(v, max); if (!s) throw new Error(label + ' wajib diisi.'); return s; }
function dfTarikh_(v, label) {
  var s = String(v || ''), m = s.match(/^(20\d{2})-(\d{2})-(\d{2})$/);
  var d = m && Utilities.parseDate(s, DF_TZ, 'yyyy-MM-dd');
  if (!d || Utilities.formatDate(d, DF_TZ, 'yyyy-MM-dd') !== s) throw new Error(label + ' tidak sah.');
  return d;
}

function dfTulis_(d, baris, ubah) {
  ubah.Dikemaskini = new Date();
  Object.keys(ubah).forEach(function (h) {
    d.sh.getRange(baris, d.idx[h] + 1).setValue(ubah[h]);
    if (d.rows[baris - 2]) d.rows[baris - 2][d.idx[h]] = typeof ubah[h] === 'string' ? ubah[h].replace(/^'/, '') : ubah[h];
  });
}

function dfCari_(d, no) {
  no = String(no || '').trim().toUpperCase();
  for (var i = 0; i < d.rows.length; i++) if (no && String(d.rows[i][d.idx.No_Fail]).trim().toUpperCase() === no) return i + 2;
  throw new Error('Fail ' + no + ' tidak dijumpai. Muat semula senarai.');
}

/** p = { bidang, tarikh, perkara, tetuan, req_id } */
function dfDaftar_(p, user) {
  var req = String(p.req_id || '');
  if (!/^[A-Za-z0-9-]{8,60}$/.test(req)) throw new Error('Data tidak sah.');
  var d = dfBaca_();
  // Browser hantar semula permintaan yang sama: pulangkan rekod asal, jangan ambil nombor baru
  for (var i = 0; i < d.rows.length; i++) if (String(d.rows[i][d.idx.Req_ID]) === req) return dfRekod_(d.rows[i], d.idx);

  var siri = dfSiri_().filter(function (s) { return s.bidang === p.bidang; })[0];
  if (!siri) throw new Error('Pilih bidang.');
  var perkara = dfWajib_(p.perkara, 500, 'Perkara'), tetuan = dfWajib_(p.tetuan, 300, 'Tetuan');
  var tarikh = dfTarikh_(p.tarikh, 'Tarikh'), kini = Utilities.formatDate(new Date(), DF_TZ, 'yyyy-MM-dd');
  if (p.tarikh > kini) throw new Error('Tarikh daftar tidak boleh selepas hari ini.');
  var x = dfSeterusnya_(siri, Number(p.tarikh.slice(0, 4)), d.rows, d.idx);
  if (!x.no) throw new Error(x.sebab);

  var o = { No_Fail: x.no, Bidang: siri.bidang, Tarikh: tarikh, Perkara: perkara, Tetuan: tetuan, Status: 'Aktif',
    Didaftar_Oleh: dfTeks_(user.name || user.email, 100), Dikemaskini: new Date(), Req_ID: req };
  var row = d.sh.getRange(1, 1, 1, d.sh.getLastColumn()).getValues()[0].map(function (h) { return o[h] === undefined ? '' : o[h]; });
  d.sh.appendRow(row);
  return dfRekod_(row.map(function (v) { return typeof v === 'string' ? v.replace(/^'/, '') : v; }), d.idx);
}

/** p = { no, perkara, tetuan, status }. No. Fail dan bidang sengaja tidak boleh diubah. */
function dfKemaskini_(p) {
  var d = dfBaca_(), b = dfCari_(d, p.no);
  if (DF_STATUS.indexOf(p.status) < 0) throw new Error('Status tidak sah.');
  dfTulis_(d, b, { Perkara: dfWajib_(p.perkara, 500, 'Perkara'), Tetuan: dfWajib_(p.tetuan, 300, 'Tetuan'), Status: p.status });
  return dfRekod_(d.rows[b - 2], d.idx);
}

/**
 * p = { no, perkara }. Baris dipindahkan ke tab DAFTAR_PADAM, jadi boleh dipulangkan dengan menyalinnya semula ke DAFTAR.
 * Perkara disemak supaya skrin lama tidak memadam fail lain yang sudah mengambil nombor yang sama.
 * Data dalam modul lain (Status Pelan, Kualiti Pelan, Client Brief) tidak disentuh.
 */
function dfPadam_(p, user) {
  var d = dfBaca_(), b = dfCari_(d, p.no), r = d.rows[b - 2];
  if (String(r[d.idx.Perkara]) !== String(p.perkara)) throw new Error('Maklumat fail ini sudah berubah. Muat semula sebelum memadam.');
  var ss = SpreadsheetApp.getActiveSpreadsheet(), arkib = ss.getSheetByName(DF_TAB_PADAM);
  if (!arkib) {
    arkib = ss.insertSheet(DF_TAB_PADAM);
    var hdr = DF_HDR.concat(['Dipadam_Oleh', 'Dipadam_Pada']);
    arkib.getRange(1, 1, 1, hdr.length).setValues([hdr]).setFontWeight('bold');
    arkib.setFrozenRows(1);
  }
  var o = { Dipadam_Oleh: dfTeks_(user.name || user.email, 100), Dipadam_Pada: new Date() };
  DF_HDR.forEach(function (h) { var v = r[d.idx[h]]; o[h] = typeof v === 'string' ? dfTeks_(v, 5000) : v; });
  arkib.appendRow(arkib.getRange(1, 1, 1, arkib.getLastColumn()).getValues()[0].map(function (h) { return o[h] === undefined ? '' : o[h]; }));
  SpreadsheetApp.flush();   // salinan mesti selamat dahulu sebelum baris asal dibuang
  d.sh.deleteRow(b);
  return { no: String(r[d.idx.No_Fail]).trim() };
}

/** Dipanggil selepas Digital Client Brief berjaya dihantar. */
function dfSimpanBrief_(p) {
  var d = dfBaca_(), b = dfCari_(d, p.no), mula = dfTarikh_(p.mula, 'Tarikh mula'), siap = dfTarikh_(p.siap, 'Deadline');
  var q = String(p.kuantiti == null ? '' : p.kuantiti).trim();
  if (q && !isFinite(Number(q))) throw new Error('Kuantiti tidak sah.');
  dfTulis_(d, b, { Brief_Dihantar: new Date(), Lokasi: dfTeks_(p.lokasi, 500), Jenis_Kerja: dfTeks_(p.jenis, 100), Surveyor: dfTeks_(p.surveyor, 200),
    Kuantiti: q ? Number(q) : '', Unit: q ? dfTeks_(p.unit, 30) : '', Tarikh_Mula: mula, Deadline: siap, Skop: dfTeks_(p.skop, 2000), Catatan: dfTeks_(p.catatan, 2000) });
  return dfRekod_(d.rows[b - 2], d.idx);
}

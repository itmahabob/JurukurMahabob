# Arahan untuk Google AI Studio: sambung DCB dengan Daftar File

Tampal semua teks di bawah garisan ke dalam chat AI Studio projek DCB, kemudian publish semula pada alamat yang sama.

---

Sambungkan app ini dengan portal "Daftar File" syarikat. Portal membuka app ini di dalam iframe. Jangan ubah reka bentuk, medan, penjanaan PDF/Word/ZIP, simpanan draf atau penghantaran data lain yang sedia ada. Tambah perkara berikut sahaja.

1. Cipta fail `src/jmcSync` dengan kod ini. Tambah jenis TypeScript jika perlu, tetapi jangan ubah logik, nama mesej atau senarai PORTAL.

```js
const PORTAL = ['https://itmahabob.github.io', 'http://localhost:8793'];
let portal = '';
const menunggu = new Map();

/** Panggil sekali semasa app dimuat. onIsi menerima maklumat fail daripada Daftar File. */
export function mulaSync(onIsi) {
  if (window.parent === window) return () => {};
  const dengar = (e) => {
    if (e.source !== window.parent || !PORTAL.includes(e.origin) || !e.data) return;
    const m = e.data;
    if (m.type === 'jmc-dcb-isi') { portal = e.origin; onIsi(m); }
    if (m.type === 'jmc-dcb-terima' && menunggu.has(m.id)) {
      menunggu.get(m.id)({ ok: !!m.ok, mesej: String(m.mesej || '') });
      menunggu.delete(m.id);
    }
  };
  window.addEventListener('message', dengar);
  PORTAL.forEach((asal) => window.parent.postMessage({ type: 'jmc-dcb-sedia' }, asal));
  return () => window.removeEventListener('message', dengar);
}

export const bersambung = () => portal !== '';

/** Panggil selepas SUBMIT berjaya. catatan = teks catatan yang sama dengan Google Sheet. */
export function hantarKeDaftarFile(d, catatan) {
  if (!portal) return Promise.resolve({ ok: false, mesej: 'Tidak dibuka dari Daftar File' });
  const id = Date.now() + '-' + Math.random().toString(36).slice(2);
  const data = {
    projectNo: d.projectNo, client: d.client, projectTitle: d.projectTitle, surveyor: d.surveyor,
    startDate: d.startDate, endDate: d.endDate, purpose: d.purpose, notes: d.requirementsNotes, catatan,
    sites: d.sites.map((s) => ({ name: s.name, district: s.district, state: s.state, scope: s.scope,
      tasks: (s.tasks || []).map((k) => ({ name: k.name, quantity: k.quantity, unit: k.unit })) })),
  };
  return new Promise((selesai) => {
    menunggu.set(id, selesai);
    setTimeout(() => {
      if (menunggu.delete(id)) selesai({ ok: false, mesej: 'Tiada jawapan daripada Daftar File' });
    }, 60000);
    window.parent.postMessage({ type: 'jmc-dcb-siap', id, data }, portal);
  });
}
```

2. Semasa app dimuat, selepas draf tersimpan selesai dibaca, panggil `mulaSync(onIsi)` sekali dalam useEffect dan pulangkan fungsi cleanup.

3. `onIsi(m)` membawa `projectNo`, `client`, `projectTitle`, `surveyor`, `startDate` dan `endDate`:
   - Jika draf semasa mempunyai `projectNo` yang sama, kekalkan draf itu dan kemas kini `client` serta `projectTitle` sahaja.
   - Jika draf semasa kosong, isi semua medan yang ada nilai.
   - Jika draf semasa milik No. Fail lain dan sudah berisi, tanya pengguna dahulu sebelum menggantikannya dengan borang baharu. Jika pengguna membatalkan, jangan ubah draf itu.

4. Apabila `bersambung()` benar:
   - Medan No. Fail, Nama Klien dan Tajuk Projek menjadi baca sahaja.
   - Tarikh Mula dan Tarikh Tamat menjadi wajib sebelum SUBMIT.
   - Sembunyikan butang "Isi Contoh Projek" dan "Mula Client Brief Baharu".

5. Selepas SUBMIT berjaya menghantar data ke Google Sheet, panggil `hantarKeDaftarFile(data, catatan)` jika `bersambung()` benar. Muat turun Word/PDF/ZIP tidak memanggilnya.
   - Jika `ok`: paparkan "Disimpan dalam Google Sheet dan Daftar File".
   - Jika tidak: paparkan "Sudah masuk Google Sheet, tetapi belum masuk Daftar File: " diikuti `mesej`, dan sediakan butang "Cuba lagi" yang memanggil `hantarKeDaftarFile` sahaja.
   - Hantar `noFile` ke Google Sheet dalam format "MCP 065/26". `projectNo` untuk Daftar File kekal `MCP0652026`.
   - Jangan kosongkan borang atau draf selepas SUBMIT apabila `bersambung()` benar.

6. Jika app dibuka terus tanpa portal, semuanya mesti berfungsi seperti sekarang.

7. Pastikan pelayan tidak menghantar header `X-Frame-Options` atau CSP `frame-ancestors` yang menghalang `https://itmahabob.github.io`.

Selepas siap, beritahu saya: adakah app ini (termasuk kod server) sedang menghantar data ke Google Sheet? Jika ya, nyatakan bila ia dihantar dan nama lajurnya. Jangan paparkan kunci atau URL rahsia.

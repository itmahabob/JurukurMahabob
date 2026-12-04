# Setup Log Masuk & Notifikasi (Firebase)

Panduan ini menambah **log masuk staf** dan **notifikasi** (loceng dalam app + push ke telefon) pada JMC Operations Hub, tanpa mengubah struktur modul. Semua modul kekal di GitHub Pages, dan data kekal dalam Google Sheets + Apps Script.

Anggaran masa setup: 2–3 jam untuk admin, termasuk ujian.

---

## Gambaran ringkas

```
Telefon / PC staf
  │  login.html ──► Firebase Auth (emel + password)
  │
  ├─ Setiap modul memuatkan auth/jmc-auth.js
  │     • sorok halaman sehingga pengguna disahkan
  │     • selit ?idToken=... pada SEMUA panggilan ke Apps Script (automatik)
  │
  ├─ Apps Script sedia ada + JMCAuth.gs ──► sahkan token melalui Firestore users/{uid}
  │
  └─ Hub (index.html) + auth/hub-ui.js
        • loceng notifikasi  ◄── Firestore users/{uid}/inbox (masa nyata)
        • push telefon       ◄── FCM ◄── JMC Core (Apps Script baharu)
        • panel admin: urus pengguna, tambah staf, hantar notifikasi
```

**Kos:** RM0. Firebase Auth dan Firestore (plan Spark) cukup untuk ±40 staf. FCM percuma. Push dihantar oleh Apps Script, jadi **tidak perlu Cloud Functions / plan Blaze / kad kredit**.

---

## Fail baharu & yang diubah

| Fail | Apa |
|---|---|
| `auth/firebase-config.js` | **Satu-satunya fail yang perlu diisi** (config Firebase, VAPID key, URL JMC Core, akses modul) |
| `auth/jmc-auth.js` | Pintu log masuk, dimuatkan oleh hub + 12 modul |
| `auth/hub-ui.js` | Loceng, menu pengguna, push, panel admin (hub sahaja) |
| `login.html` | Halaman log masuk + lupa password |
| `sw.js` | Ditambah pengendali push & klik notifikasi (VERSION → `jmc-v3`) |
| `firebase/firestore.rules` | Peraturan keselamatan Firestore |
| `apps-script/JMCAuth.gs` | Tampal dalam setiap Apps Script sedia ada |
| `apps-script/JMCCore.gs` + `appsscript.json` | Apps Script pusat baharu (notifikasi, CSV terlindung, peringatan berjadual) |
| `index.html` + 12 modul | Ditambah **satu baris** `<script src=".../auth/jmc-auth.js">` dalam `<head>` |

`Digital Client Brief/` dan `offline.html` **tidak** dikunci kerana ia untuk klien / paparan offline.

---

## Langkah 1 — Cipta projek Firebase (15 minit)

1. Pergi ke <https://console.firebase.google.com> → **Add project** → nama `jmc-hub` (Google Analytics boleh dimatikan).
2. **Build → Authentication → Get started → Sign-in method → Email/Password → Enable**. (Biarkan "Email link" ditutup.)
3. **Authentication → Settings → Authorized domains → Add domain** → `itmahabob.github.io`
4. **Build → Firestore Database → Create database** → lokasi **`asia-southeast1` (Singapore)** → *Start in production mode*.
5. **Firestore → Rules** → padam semua, tampal isi `firebase/firestore.rules` → **Publish**.
6. **Project settings (⚙️) → General → Your apps → Web (</>)** → daftar app `JMC Hub` (tak perlu Hosting). Salin objek `firebaseConfig` ke `auth/firebase-config.js`.
7. **Project settings → Cloud Messaging → Web configuration → Web Push certificates → Generate key pair**. Salin *public key* ke `vapidKey` dalam `auth/firebase-config.js`.

## Langkah 2 — Admin pertama (5 minit)

1. Push perubahan ke GitHub (lihat Langkah 6), kemudian buka hub dan **log masuk** dengan emel anda. Jika anda belum ada akaun, cipta dulu di **Authentication → Users → Add user**.
2. Anda akan nampak "Akaun menunggu kelulusan". Ini memang dijangka.
3. Di **Firestore → Data → users → (dokumen anda)**, tukar `role` kepada `admin` dan `active` kepada `true`.
4. Muat semula hub. Avatar anda di topbar sekarang ada menu **Pengurusan pengguna**.

## Langkah 3 — Daftar staf (±40 orang)

Pilih salah satu:

- **Panel admin → Tambah staf** (paling mudah): isi nama, emel, peranan dan jabatan. Staf terima emel daripada Firebase untuk tetapkan password sendiri, jadi admin tak perlu tahu password sesiapa.
- **Staf log masuk sendiri** selepas akaun dicipta di Firebase Console. Mereka akan muncul dalam tab *Pengguna* sebagai "Menunggu kelulusan". Tetapkan peranan dan jabatan, tandakan **Aktif**, kemudian tekan **Simpan**.

Peranan: **Admin** (semua akses, urus pengguna) · **HOD** (boleh hantar notifikasi kepada jabatan sendiri) · **Staf**.

> Tip: emel reset password Firebase kadang-kadang masuk ke folder spam. Pesan kepada staf supaya semak spam. Tajuk dan bahasa emel boleh diubah di **Authentication → Templates**.

## Langkah 4 — Lindungi Apps Script sedia ada (paling penting)

Login di browser **sahaja tidak cukup**. URL `/exec` ada dalam repo public, jadi sesiapa yang tahu URL itu masih boleh panggil Apps Script terus. Untuk setiap projek Apps Script (Laporan Harian, Laporan Kenderaan, Status Site, Status Pelan, Checklist Plan, Inventori, HOD Akaun, Client Brief*):

1. Buka projek → **+ → Script** → namakan `JMCAuth` → tampal isi `apps-script/JMCAuth.gs`. Isi `PROJECT_ID`.
2. Tambah 2 baris di **permulaan** `doGet` dan `doPost`:

   ```js
   function doPost(e) {
     var who = jmcRequireUser_(e);          // contoh hadkan jabatan: jmcRequireUser_(e, { depts: ['akaun'] })
     if (who.denied) return who.denied;
     // ... kod asal
   }
   ```
3. **Deploy → Manage deployments → Edit (✏️) → Version: New version → Deploy**. URL kekal sama.

Mula dengan `MODE: 'warn'`. Biarkan 1–2 minggu dan semak **Executions** untuk log `DITERIMA TANPA LOGIN`. Bila log itu sudah tiada (semua staf guna versi baharu), tukar kepada `MODE: 'enforce'` dan deploy versi baharu.

\* **Client Brief** digunakan oleh klien yang tiada akaun, jadi **jangan** tambah `jmcRequireUser_` padanya.

## Langkah 5 — JMC Core: notifikasi & CSV terlindung (30 minit)

1. Firebase **Project settings → Service accounts → Generate new private key**. Fail JSON akan dimuat turun.
   **Ini rahsia.** Jangan masukkan dalam repo atau hantar melalui WhatsApp.
2. <https://script.google.com> → **New project** → namakan `JMC Core`.
   - Tampal `JMCCore.gs`, tambah fail `JMCAuth` (isi `PROJECT_ID`).
   - **Project Settings → Show "appsscript.json"** → ganti dengan `apps-script/appsscript.json`.
   - **Project Settings → Script properties → Add**: `SA_KEY` = seluruh kandungan fail JSON tadi.
3. Jalankan `jmcInitSecret` sekali (Run). Salin `JMC_CORE_SECRET` dari log. Nilai ini diperlukan oleh skrip lain yang guna `jmcNotify_()`.
4. **Deploy → New deployment → Web app** → Execute as **Me**, Who has access **Anyone** → salin URL `/exec` ke `coreUrl` dalam `auth/firebase-config.js` dan `CORE_URL` dalam setiap `JMCAuth.gs`.
5. Uji: tukar emel dalam `jmcTestNotify` kepada emel anda, kemudian Run. Loceng di hub sepatutnya berbunyi.
6. Jalankan `jmcSetupTriggers` sekali. Ini cipta trigger peringatan tarikh tamat setiap hari jam 8 pagi, dan peringatan laporan harian jam 5 petang (Isnin–Jumaat).
7. Isi `REMINDERS` dalam `JMCCore.gs` ikut nama tab dan lajur sebenar dalam Sheet anda (contoh kalibrasi alat dan roadtax ada dalam komen).

### Tutup CSV yang di-"Publish to web"

Untuk setiap Sheet yang di-publish:
1. Tambah alias dalam `CSV_SOURCES` (JMCCore.gs). Guna ID spreadsheet sebenar dari URL `/spreadsheets/d/<ID>/edit`, dan nama tab.
2. Tambah laluan dalam `csvRoutes` (firebase-config.js): `'<ID 2PACX dari URL pub lama>:<gid>': '<alias>'`.
3. Push, uji modul berkaitan, kemudian di Google Sheets: **File → Share → Publish to web → Stop publishing**.

Modul tidak perlu diubah sebab `jmc-auth.js` halakan URL lama ke JMC Core secara automatik.

### Hantar notifikasi bila sesuatu berlaku (pilihan)

Dalam Apps Script modul (contoh Laporan Harian), selepas rekod berjaya disimpan:

```js
jmcNotify_({ kind: 'dept', value: 'site' }, 'Laporan harian baharu', who.user ? who.user.name + ' hantar laporan' : 'Laporan baharu', 'app:site');
```

Untuk guna `jmcNotify_`, set Script property `JMC_CORE_SECRET` dalam projek itu dengan nilai yang sama seperti dalam JMC Core.

## Langkah 6 — Push ke GitHub

Salin semua fail ke repo dan push. GitHub Pages akan kemas kini dalam 1–2 minit. `sw.js` versi baharu (`jmc-v3`) akan buang cache lama secara automatik.

---

## Notifikasi di telefon staf

| Peranti | Cara aktifkan |
|---|---|
| **Android** (Chrome) | Log masuk → tekan avatar → **Aktifkan notifikasi telefon** → Allow. Disyorkan juga "Install app" dari menu Chrome. |
| **iPhone** (iOS 16.4+) | Buka dalam **Safari** → Share → **Add to Home Screen** → buka JMC Hub dari ikon → **log masuk semula** (storan app home screen berasingan dari Safari) → avatar → **Aktifkan notifikasi telefon** → Allow. |
| **PC** (Chrome/Edge) | Sama seperti Android. |

Notifikasi tetap muncul dalam **loceng di hub** walaupun push tidak diaktifkan. Jadi staf yang tak install PWA masih nampak semua notifikasi bila buka hub.

Bila staf log keluar, token push peranti itu dibuang. Jadi telefon yang dikongsi tidak akan terima notifikasi orang lain.

---

## Had & risiko yang perlu tahu

- **Pintu di browser cuma lapisan paparan.** Fail HTML masih boleh dibaca dari repo public. Yang betul-betul melindungi data ialah Langkah 4 (JMCAuth dalam Apps Script) dan menutup CSV publish. Data modul localStorage (Fail Tracking, Sebut Harga, Perancangan, BIM) memang hanya wujud dalam browser pengguna sendiri.
- **Staf berhenti kerja:** buang tanda **Aktif** dalam panel (akses Apps Script disekat dalam ≤5 minit). Untuk sekat log masuk serta-merta, **Disable** juga di Firebase Console → Authentication.
- **HOD Akaun** masih ada log masuk Apps Script sendiri, jadi staf akaun log masuk dua kali buat masa ini. Langkah seterusnya: gantikan log masuk tersebut dengan `jmcRequireUser_(e, { depts: ['akaun'] })`.
- **HOD BIM** masih ada butang "Log Masuk sebagai Zaim (HOD)". Itu cuma pilihan nama dalam modul, bukan keselamatan.
- **iPhone:** push hanya berfungsi selepas Add to Home Screen, dan iOS kadang-kadang menarik balik langganan push. Jika staf iPhone tak terima push, minta mereka tekan "Aktifkan notifikasi" semula.
- **Kuota Firestore percuma:** 50,000 bacaan/hari. Anggaran penggunaan 40 staf ialah beberapa ribu sehari, jauh di bawah had.
- **Fail JSON service account** memberi akses penuh kepada projek Firebase. Simpan hanya dalam Script Properties JMC Core. Jika terdedah: Google Cloud Console → IAM → Service accounts → padam key tersebut, kemudian jana yang baharu.

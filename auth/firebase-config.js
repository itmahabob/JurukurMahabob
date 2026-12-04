/* ============================================================
   JMC Operations Hub — Konfigurasi Firebase & akses
   Satu-satunya fail yang perlu diisi selepas setup Firebase.
   Nilai firebaseConfig memang selamat didedahkan (ia bukan rahsia);
   keselamatan sebenar datang dari Firestore Rules + semakan token di Apps Script.
   ============================================================ */
window.JMC_CONFIG = {
  firebase: {
    apiKey: 'AIzaSyCMjcAG3ela4m3qi-PScm6RenOB_T8sjdU',
    authDomain: 'jmc-hub-f4f60.firebaseapp.com',
    projectId: 'jmc-hub-f4f60',
    storageBucket: 'jmc-hub-f4f60.firebasestorage.app',
    messagingSenderId: '471737966600',
    appId: '1:471737966600:web:1d683e97cb4b43d3cdf1bd'
  },

  // Firebase Console → Project settings → Cloud Messaging → Web Push certificates → Key pair
  vapidKey: 'BNwERIEuwghDzHypIIxznlZ4wqp3l1-_l1EucZexO6yzssUcxDBzP5tzpdJid3r-7U-o_CF-Q0umfkjAxC7ADFk',

  // URL /exec bagi Apps Script pusat (apps-script/JMCCore.gs)
  coreUrl: 'https://script.google.com/macros/s/AKfycbwzamd5O8QEZl9mN8pzrN3P1uQXGWj2ogXO9QVh4C1K59dBnnW5hfFPuJi_JSsv5bj_/exec',

  sdkVersion: '13.4.0',

  // Jabatan & peranan. Kunci (kiri) disimpan dalam Firestore, label (kanan) untuk paparan.
  depts: { site: 'HOD Site', pelan: 'HOD Pelan', bim: 'HOD BIM', hr: 'HOD HR', akaun: 'HOD Akaun', ops: 'Pengurus Operasi' },
  roles: { admin: 'Admin', hod: 'HOD', staff: 'Staf', pending: 'Menunggu kelulusan' },

  /* Akses modul (paparan sahaja). Laluan relatif dari root repo.
     Modul yang tiada dalam senarai ini terbuka kepada semua pengguna aktif.
     Admin sentiasa boleh buka semua. Kawalan sebenar tetap di Apps Script (jmcRequireUser_). */
  moduleAccess: {
    'HOD Akaun/': { depts: ['akaun'] }
  },
  // Butang menu hub yang disorok ikut akses yang sama (data-v → laluan modul)
  navMap: {
    'app:akaun': 'HOD Akaun/'
  },

  /* CSV yang dulu "Publish to web". Selepas unpublish, permintaan ke URL lama
     dihalakan ke JMC Core (?action=csv&src=ALIAS) yang semak login dulu.
     Kunci: "<ID 2PACX dalam URL pub>:<gid>". Nilai: alias dalam JMCCore.gs → CSV_SOURCES.
     Biarkan kosong sehingga JMC Core siap; URL lama terus digunakan seperti biasa. */
  csvRoutes: {
    // '2PACX-1vTo5oCD7Wd6vTJNFs1WZti8ZKgkHjp869JylM1NbJwFll8rQ6VoHtgkNSoFHnAjON77i9xZC4QwnA91:0': 'inventori'
  }
};

// Service worker: simpan berkas aplikasi supaya bisa dibuka tanpa internet.
// Ambil dari simpanan dulu, supaya sinyal lemah tidak membuat kasir menunggu.
// Naikkan VERSI setiap kali berkas aplikasi berubah.
const VERSI = 'laci-warung-v2';
const BERKAS = [
  './', 'index.html', 'css/style.css', 'manifest.webmanifest',
  'js/app.js', 'js/core.js', 'js/ctx.js', 'js/db.js', 'js/repo.js', 'js/sample.js', 'js/schema.js', 'js/tanggal.js', 'js/teks.js', 'js/uang.js', 'js/ui.js',
  'js/view-catatan.js', 'js/view-data.js', 'js/view-jual.js', 'js/view-laci.js', 'js/view-lain.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSI)
      .then((c) => c.addAll(BERKAS.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('laci-warung-') && k !== VERSI).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(VERSI)
      .then((c) => c.match(req, { ignoreSearch: true })
        .then((hit) => hit || fetch(req).catch(() => (req.mode === 'navigate' ? c.match('index.html') : Response.error()))))
  );
});

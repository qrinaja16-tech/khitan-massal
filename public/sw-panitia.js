const CACHE_NAME = "adverta-panitia-pwa-v1";
const PRECACHE_ASSETS = [
  "/manifest-panitia.json",
  "/brand/panitia-icon-192.png",
  "/brand/panitia-icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

// Network-first khusus rute /panitia (tidak menyimpan halaman sensitif secara paksa,
// hanya menyediakan tampilan offline yang ramah bila koneksi WiFi/seluler terputus)
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate" && url.pathname.startsWith("/panitia")) {
    event.respondWith(
      fetch(request).catch(
        () =>
          new Response(
            `<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>Offline — Panitia Al Fatih</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0F172A;color:#F8FAFC;font-family:system-ui,sans-serif;padding:24px;text-align:center}.card{max-width:340px;background:#1E293B;border:1px solid #334155;border-radius:20px;padding:24px}button{margin-top:16px;background:#059669;color:#fff;border:0;padding:10px 18px;border-radius:12px;font-weight:700;cursor:pointer}</style></head><body><div class="card"><h2>Koneksi Terputus</h2><p style="font-size:13px;color:#CBD5E1;line-height:1.5">Aplikasi Panitia membutuhkan internet untuk mengunggah foto ke antrean. Periksa WiFi atau paket data Anda lalu muat ulang.</p><button onclick="location.reload()">Coba Lagi</button></div></body></html>`,
            {
              status: 503,
              headers: { "Content-Type": "text/html; charset=utf-8" },
            }
          )
      )
    );
  }
});

// Offline cache: the app works without signal once opened once (GPS needs no internet).
const CACHE = "fuji-compass-v4";
const FILES = ["./", "index.html", "style.css", "app.js", "fuji-math.js", "magnetic.js", "wmm2025.js", "visibility.js", "weather.js", "test-cities.js",
  "manifest.webmanifest", "icons/icon.svg", "icons/icon-180.png", "icons/icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});

// Network first, cache as fallback, so updates show up when online.
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  // Only cache the app's own files; weather replies go straight to the network.
  if (new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request)),
  );
});

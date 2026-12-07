const cacheName = "january-shell-v5";
const shell = ["index.html", "app.js", "journey.js", "export.generated.js", "app.css", "winter-hero.jpg", "manifest.webmanifest", "icon-192.png", "icon-512.png"]
  .map(file => new URL(file, self.registration.scope).href);

self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell)));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith("january-shell-") && key !== cacheName)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  url.search = "";
  if (!shell.includes(url.href)) return;
  event.respondWith(fetch(event.request).catch(async () => (await caches.match(url.href)) || Response.error()));
});

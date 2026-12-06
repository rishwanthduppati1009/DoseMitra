const C = "dosemitra-v1", SHELL = ["./", "index.html", "manifest.webmanifest", "icon-192.png", "icon-512.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(C).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url); if (e.request.method !== "GET" || u.origin !== location.origin || u.pathname.includes("/api/")) return;
  e.respondWith(fetch(e.request).then(r => { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request).then(m => m || caches.match("index.html"))));
});
self.addEventListener("push", e => {
  let d = {}; try { d = e.data.json(); } catch (x) { d = { title: "💊 DoseMitra", body: "Time for your medicine." }; }
  e.waitUntil(self.registration.showNotification(d.title || "💊 DoseMitra", { body: d.body, tag: d.key, renotify: true, requireInteraction: true, vibrate: [300, 150, 300, 150, 300], icon: "icon-192.png", badge: "icon-192.png", data: { key: d.key },
    actions: [{ action: "taken", title: "✓ Taken" }, { action: "snooze", title: "Snooze 5 min" }] }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close(); const key = e.notification.data && e.notification.data.key;
  if (e.action === "taken" || e.action === "snooze") {
    e.waitUntil(self.registration.pushManager.getSubscription().then(s => s && fetch("api/action", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: s.endpoint, key, action: e.action }) })).catch(() => {}));
    return;
  }
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(cs => cs.length ? cs[0].focus() : self.clients.openWindow("./")));
});

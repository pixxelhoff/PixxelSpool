// PixxelSpool service worker: push notifications only (no offline cache).
// #195: addresses are relative to where PixxelSpool lives (its scope): in Home Assistant's sidebar that is
// /api/hassio_ingress/<token>/, so "/" would be Home Assistant's own start page. There a tap opens the app's page, and
// what to show stands behind it ("#queue"): PixxelSpool in the frame reads it from the address around it (openSlotHash).
const PANEL = "";   // the server puts the path of the app's page in Home Assistant here (sidebar only)
const BASE = self.registration.scope;
const ICON = new URL("static/icon-180.png", BASE).href;
const target = (u) => { const p = String(u || "/").replace(/^\//, ""); return PANEL ? new URL(PANEL + p.replace(/^[^#]*/, ""), self.location.origin).href : new URL(p, BASE).href; };

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "PixxelSpool", {
    body: d.body || "", tag: d.tag || undefined, icon: ICON, badge: ICON,
    data: { url: d.url || "/" },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = target(e.notification.data?.url);
  e.waitUntil((async () => {
    // a window with PixxelSpool (in Home Assistant the frame it runs in) comes to the front and is told what to open.
    // Home Assistant on another page cannot be moved from here (it belongs to its own service worker): a new window
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const own = all.filter((x) => x.url.split(/[?#]/)[0] === BASE), c = own.find((x) => x.focused) || own.find((x) => x.visibilityState === "visible") || own[0];
    if (!c) return self.clients.openWindow(url);
    c.postMessage({ open: new URL(url).hash });
    try { await c.focus(); } catch (_) { await self.clients.openWindow(url); }
  })());
});

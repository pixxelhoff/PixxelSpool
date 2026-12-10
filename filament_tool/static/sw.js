// PixxelSpool service worker: push notifications only (no offline cache).
// #195: addresses are relative to where PixxelSpool lives (its scope): in Home Assistant's sidebar that is
// /api/hassio_ingress/<token>/, so "/" would be Home Assistant's own start page. There a tap opens the app's page.
const PANEL = "";   // the server puts the path of the app's page in Home Assistant here (sidebar only)
const BASE = self.registration.scope;
const ICON = new URL("static/icon-180.png", BASE).href;
const target = (u) => PANEL ? new URL(PANEL, self.location.origin).href : new URL(String(u || "/").replace(/^\//, ""), BASE).href;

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
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) {
      // PixxelSpool's own window; in Home Assistant one of HA's windows (not the frame PixxelSpool runs in)
      if (PANEL ? c.frameType === "top-level" && new URL(c.url).origin === self.location.origin : c.url.startsWith(BASE)) {
        await c.focus(); if (!c.url.startsWith(url)) c.navigate(url).catch(() => {}); return;
      }
    }
    await self.clients.openWindow(url);
  })());
});

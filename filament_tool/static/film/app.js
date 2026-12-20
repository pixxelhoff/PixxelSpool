// PixxelSpool itself, as it looks in the films: the header with its pages, on the left the reader and the printer (or the spool that was just scanned),
// on the right the storage as a grid of colors or the statistics. 760 × 500 units; the slots are put on the stage by the film, so they can fly.
(() => {
const { node, dot } = Film;
const ic = (d, w = 1.8) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
Film.ic = { reader: ic(`<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="5.2"/><circle cx="12" cy="12" r="2"/>`), bell: ic(`<path d="M6 9a6 6 0 0 1 12 0c0 5 2 6.5 2 6.5H4S6 14 6 9z"/><path d="M10 19a2 2 0 0 0 4 0"/>`),
  back: ic(`<path d="M5 9h10a4.5 4.5 0 0 1 0 9H9"/><path d="M8.5 5.5 5 9l3.5 3.5"/>`), truck: ic(`<path d="M3 6.5h10.5v10H3zM13.5 10h4l3 3v3.5h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>`), drop: ic(`<path d="M12 4c3.4 4.3 5.6 7.2 5.6 10.4a5.6 5.6 0 0 1-11.2 0C6.4 11.2 8.6 8.3 12 4z"/>`) };
const tabs = (on) => `<nav>${[L("Storage"), L("Jobs"), L("Shopping"), L("Colors"), L("Statistics")].map((s, k) => `<span class="${k === on ? "on" : ""}">${esc(s)}</span>`).join("")}</nav>`;
const head = (on) => `<header>${Film.logo}<b class="f-w">${Film.word}</b>${tabs(on)}<i class="f-bell">${Film.ic.bell}</i></header>`;
const printer = (colors) => `<section class="fa-pr"><div class="f-t"><i class="f-pic"></i><div><b>${esc(L("Printer"))}</b><span class="f-st">${esc(L("Ready"))}</span></div></div><div class="f-two"><div><span>${esc(L("Progress"))}</span><b class="f-pc">–</b><u><i></i></u></div><div><span>${esc(L("Ends"))}</span><b class="f-en">–</b></div></div><p>${colors.map(dot).join("")}</p></section>`;
// the left side when nothing lies on the reader
const idle = (colors) => `<section class="fa-rd">${Film.ic.reader}<span>${esc(L("Place a spool on the reader"))}</span></section>${printer(colors)}`;
Film.fact = (k, v, cls = "", more = "") => `<div class="${cls}"><span>${esc(k)}</span><b>${v}</b>${more}</div>`;
Film.bar = (w = 0, cls = "") => `<u class="${cls}"><i style="width:${w}%"></i></u>`;
// the panel of a spool, as it opens when the reader sees it
Film.panel = (sp, chip, facts, btn) => `<div class="fa-sp"><i style="background:${sp[0]}"></i><div><b>${esc(sp[3])}<br>${esc(sp[1])}</b><span>${esc(sp[2])}</span></div></div>${chip ? `<em class="f-chip">${esc(chip)}</em>` : ""}${btn ? `<div class="f-btn">${esc(btn)}</div>` : ""}<div class="f-two">${facts}</div>`;
const W = 760, H = 500;
Film.app = (root, x, y, { colors = [], title = "", rows = 4, next = "" } = {}) => {
  const n = node(root, `<div class="fa" style="width:${W}px;height:${H}px">${head(0)}<aside><div class="f-a f-idle">${idle(colors)}</div></aside><main><div class="f-m f-sto"><p class="f-today"><b>${esc(L("Today"))}</b><span class="f-tip"></span></p><h4>${esc(title)}</h4>${Array.from({ length: rows }, (_, l) => `<i class="f-rn" style="top:${176 + l * 78}px">${l + 1}</i>`).join("")}<h4 class="f-nx">${esc(next)}</h4></div></main></div>`).set({ x: x + W / 2, y: y + H / 2 });
  const aside = n.$("aside"), main = n.$("main"), panels = [], pages = [n.$(".f-m.f-sto")], nav = [...n.e.querySelectorAll("nav span")], idl = n.$(".f-a.f-idle"); let was = -1;
  const vis = (e, o, dx = 0) => { const a = o.toFixed(2); if (e.dataset.o !== a) { e.dataset.o = a; e.style.opacity = a; e.style.visibility = o > 0 ? "" : "hidden"; } e.style.transform = dx ? `translateX(${dx.toFixed(1)}px)` : ""; };
  return { n, x, y, w: W, h: H, at: (l, p) => ({ x: x + 311 + p * 51, y: y + 176 + l * 78 }),
    // one more content for the left side or the right one; the usual one steps aside before it comes
    panel(html, cls = "") { const e = document.createElement("div"); e.className = "f-a " + cls; e.innerHTML = html; aside.append(e); panels.push(e); return e; }, page(html, cls = "") { const e = document.createElement("div"); e.className = "f-m " + cls; e.innerHTML = html; main.append(e); pages.push(e); return e; },
    side(list) { let s = 0; panels.forEach((e, k) => { const o = list[k] || 0; s = Math.max(s, o); vis(e, Math.max(0, 2 * o - 1), (1 - o) * -26); }); vis(idl, Math.max(0, 1 - 2 * s)); }, tab(k, o) { const on = o > .5 ? k : 0; vis(pages[0], Math.max(0, 1 - 2 * o)); if (pages[1]) vis(pages[1], Math.max(0, 2 * o - 1)); if (on !== was) { was = on; nav.forEach((e, i) => e.classList.toggle("on", i === on)); } },
    today(s) { const c = n.$(".f-tip"); if (c.dataset.s !== s) { c.dataset.s = s; c.innerHTML = s; } n.$(".f-today").style.opacity = s ? 1 : 0; } };
};
// the narrow one, as on a phone or a small tablet
Film.small = (grid, SP, cols) => `${Film.brand}<section class="fa-rd">${Film.ic.reader}<span>${esc(L("Place a spool on the reader"))}</span></section><div class="f-g" style="grid-template-columns:repeat(${cols},1fr)">${grid.map((i) => `<i style="background:${SP[i][0]}"></i>`).join("")}</div>`;
Film.tablet = (root, x, y) => { const b = 17, n = node(root, `<div class="pf-tablet" style="width:${W + 2 * b}px;height:${H + 2 * b}px"></div>`).set({ x: x + W / 2, y: y + H / 2 }); return n; };
})();

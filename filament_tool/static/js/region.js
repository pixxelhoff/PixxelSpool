// Country, shop, units; letters and counts of the storages
// ------------------------------------------------------------ country, Bambu Lab store and units
// the country suggests store, currency, date, time, decimal mark, paper and °C/°F; each can be changed on its own.
// The weight stays g/kg everywhere unless chosen (Bambu sells "1 kg" in the US too, slicers count in grams)
const EURO_C = "AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK".split(" ");
const EU_STORE = [...EURO_C, ..."CZ DK HU PL RO SE CH LI NO IS".split(" ")];
const COUNTRY_CUR = { GB: "£", US: "$", CA: "CA$", AU: "AU$", NZ: "NZ$", JP: "¥", KR: "₩", MX: "MX$", CH: "CHF", LI: "CHF", SE: "kr", NO: "kr", DK: "kr", IS: "kr",
  PL: "zł", CZ: "Kč", HU: "Ft", RO: "lei", BR: "R$", IN: "₹", CN: "¥", TR: "₺", ZA: "R", IL: "₪", UA: "₴" };
const COUNTRIES = [...EU_STORE, ..."GB US CA AU NZ JP KR MX SG HK TW TH MY PH ID VN IN CN AE SA IL TR ZA BR AR CL CO UA".split(" ")];
const COUNTRY_TOP = "DE AT CH US GB FR ES IT NL CA AU".split(" ");
const STORE_NAMES = () => ({ us: L("United States"), ca: L("Canada"), eu: L("Europe"), uk: L("United Kingdom"), au: L("Australia"),
  jp: L("Japan"), kr: L("Korea"), asia: L("Asia"), mx: L("Mexico") });
const inList = (list, c) => list.split(" ").includes(c);
function countryDefaults(c) {
  return {
    store: EU_STORE.includes(c) ? "eu" : { US: "us", CA: "ca", GB: "uk", AU: "au", NZ: "au", JP: "jp", KR: "kr", MX: "mx" }[c] || "asia",
    currency: EURO_C.includes(c) ? "€" : COUNTRY_CUR[c] || "$",
    date_fmt: inList("US PH", c) ? "mdy/" : inList("DE AT CH LI CZ SK PL NO DK FI TR HR SI EE LV RO BG IS UA", c) ? "dmy." : inList("JP KR CN TW SE LT HU CA", c) ? "ymd-" : c === "NL" ? "dmy-" : "dmy/",
    time_fmt: inList("US CA AU NZ GB IN PH MX", c) ? "12" : "24",
    decimal: inList("US CA GB IE AU NZ JP KR CN TW HK SG MY TH PH IN MX IL CH LI", c) ? "." : ",",
    paper: inList("US CA MX PH CL CO", c) ? "letter" : "a4",
    temp_unit: c === "US" ? "f" : "c" };
}
const cName = (c) => { try { return new Intl.DisplayNames([LANG], { type: "region" }).of(c) || c; } catch (e) { return c; } };
// a first guess: Home Assistant's country (if connected), the browser's region, the currency, the language
function countryGuess(ha) {
  if (ha?.country && COUNTRIES.includes(ha.country)) return ha.country;
  const r = ((navigator.languages || [])[0] || navigator.language || "").split("-")[1]?.toUpperCase();
  if (r && COUNTRIES.includes(r)) return r;
  return { "£": "GB", CHF: "CH", $: "US" }[SET().currency] || { de: "DE", es: "ES", fr: "FR", nl: "NL" }[LANG] || "GB";
}
async function regionHint() { try { return await api("api/ha/region"); } catch (e) { return {}; } }
// the values a country suggests, Home Assistant's currency and °C/°F on top (its unit system is what the user set there)
function regionFor(c, ha) {
  const d = countryDefaults(c);
  if (ha?.country === c) { if (ha.currency) d.currency = { EUR: "€", USD: "$", GBP: "£", CHF: "CHF" }[ha.currency] || COUNTRY_CUR[c] || ha.currency; if (ha.temp) d.temp_unit = ha.temp; }
  return d;
}
function regionHtml(part) {
  const s = SET(), c = s.country || "", names = STORE_NAMES();
  const now = regNow(), seg = (k, items) => `<div class="seg on-always" role="group">${items.map(([v, t]) => `<button type="button" data-rk="${k}" data-rv="${esc(v)}" class="${String(now[k]) === v ? "on" : ""}">${t}</button>`).join("")}</div>`;
  const byName = (l) => l.map((k) => [k, cName(k)]).sort((a, b) => a[1].localeCompare(b[1], LOCALE));
  const copt = ([k, n]) => `<option value="${k}"${k === c ? " selected" : ""}>${esc(n)}</option>`;
  const dsamp = (f) => ({ "dmy.": "31.12.2026", "dmy/": "31/12/2026", "dmy-": "31-12-2026", "mdy/": "12/31/2026", "ymd-": "2026-12-31" }[f]);
  const top = `<div class="optrow"><span>${L("Country")}</span><select data-rsel="country" aria-label="${esc(L("Country"))}">${c ? "" : `<option value="" selected>–</option>`}
      <optgroup label="${esc(L("Frequent"))}">${byName(COUNTRY_TOP).map(copt).join("")}</optgroup>
      <optgroup label="${esc(L("All countries"))}">${byName(COUNTRIES.filter((k) => !COUNTRY_TOP.includes(k))).map(copt).join("")}</optgroup></select></div>
    <div class="optrow"><span>${L("Currency")}<small class="ohint regcurh">${esc(regCurHint())}</small></span><div class="regcur">${curPick(CUR())}</div></div>
    <div class="optrow"><span>${L("Bambu Lab store")}<small class="ohint">${L("Shop links and the QR codes on color labels lead there.")}</small></span><select data-rsel="store" aria-label="${esc(L("Bambu Lab store"))}">${STORES.map((k) =>
      `<option value="${k}"${k === STORE() ? " selected" : ""}>${esc(names[k])}</option>`).join("")}</select></div>`;
  const card = (h) => part ? `<div class="optcard">${h}</div>` : h;
  const units = `<h4 class="reghead">${L("Units")}</h4>
    ${card(`<div class="optrow"><span>${L("Weight")}</span>${seg("weight_unit", [["g", "g / kg"], ["oz", "oz / lb"]])}</div>
    <div class="optrow"><span>${L("Temperature")}</span>${seg("temp_unit", [["c", "°C"], ["f", "°F"]])}</div>
    <div class="optrow"><span>${L("Label paper")}</span>${seg("paper", [["a4", "A4"], ["letter", "US Letter"]])}</div>`)}
    <h4 class="reghead">${L("Date and numbers")}</h4>
    ${card(`<div class="optrow"><span>${L("Date format")}</span><select data-rsel="date_fmt" aria-label="${esc(L("Date format"))}">${["dmy.", "dmy/", "dmy-", "mdy/", "ymd-"].map((f) =>
      `<option value="${f}"${f === DATE_FMT() ? " selected" : ""}>${dsamp(f)}</option>`).join("")}</select></div>
    <div class="optrow"><span>${L("Time")}</span>${seg("time_fmt", [["24", "24 h"], ["12", "12 h"]])}</div>
    <div class="optrow"><span>${L("Decimal mark")}</span>${seg("decimal", [[",", "12.345,67"], [".", "12,345.67"]])}</div>`)}`;
  return part === "top" ? top : part === "units" ? units : top + units;
}
const regCurHint = () => euroOnly() ? L("Catalog prices are only there for the EU store in euro: your own prices count.") : L("Catalog prices are those of the EU store.");
// what is chosen now, by setting
const regNow = () => ({ country: SET().country || "", store: STORE(), weight_unit: WUNIT(), temp_unit: TUNIT(), paper: SET().paper === "letter" ? "letter" : "a4",
  date_fmt: DATE_FMT(), time_fmt: HOUR12() ? "12" : "24", decimal: DEC() });
// draws the form into box and saves each change at once; after() redraws what shows units (Options: the whole app).
// The form is built once, then only its values change: built again the glass switches lost their glide half-way
// part: "top" (country, currency, store) or "units"; without it the whole form (assistant)
function drawRegion(box, after, part = "") {
  if (!box) return;
  box._after = after;
  if (box._lang === LANG && box.firstElementChild) return syncRegion(box);
  box._lang = LANG; box.innerHTML = regionHtml(part);
  const save = async (patch) => {
    try { overview.settings = await api("api/settings", { method: "PUT", body: patch }); if ("currency" in patch) await refresh(); }
    catch (e) { toast(tr(e.message)); }
    syncRegion(box); box._after?.();
  };
  if (part !== "units") box.querySelector('[data-rsel="country"]').onchange = async (e) => { const c = e.target.value; save({ country: c, ...regionFor(c, await regionHint()) }); };
  box.querySelectorAll('[data-rsel]:not([data-rsel="country"])').forEach((x) => (x.onchange = () => save({ [x.dataset.rsel]: x.value })));
  box.querySelectorAll("[data-rk]").forEach((b) => (b.onclick = () => {
    b.parentElement.querySelectorAll("[data-rk]").forEach((x) => x.classList.toggle("on", x === b));      // at once, not only when it is saved
    save({ [b.dataset.rk]: b.dataset.rv });
  }));
  if (part !== "units") curBind(box.querySelector(".regcur"), (c) => c && c !== CUR() && save({ currency: c }));
}
// the saved values into the form; what another setting changed (a new country) glides over too
function syncRegion(box) {
  const now = regNow(), glide = (b) => { const g = b.parentElement; if (b.classList.contains("on")) return; g.querySelectorAll(":scope > button").forEach((x) => x.classList.toggle("on", x === b)); placeSegKnob(g, b, true); };
  box.querySelectorAll("[data-rk]").forEach((b) => { if (String(now[b.dataset.rk]) === b.dataset.rv) glide(b); });
  box.querySelectorAll("[data-rsel]").forEach((x) => { if (x !== document.activeElement || x.value !== now[x.dataset.rsel]) x.value = now[x.dataset.rsel]; });
  if (!box.querySelector(".regcur")) return;
  const cur = CUR(), inp = box.querySelector(".curother"), known = CURS.includes(cur);
  if (inp !== document.activeElement) {
    glide([...box.querySelectorAll("[data-cur]")].find((b) => b.dataset.cur === (known ? cur : "")));
    inp.classList.toggle("off", known); inp.value = known ? "" : cur;
  }
  const h = box.querySelector(".regcurh"), t = regCurHint(); if (h.textContent !== t) h.textContent = t;
}
// change the letters of the slot codes (spools and history move along; printed labels keep the old codes).
// Asks first only when existing codes change: reserves with a new prefix, back rows with a new letter
async function setLetters(n, asked = false) {
  const o = LET();
  if (n.res === o.res && n.back === o.back && n.front === o.front) return true;
  const moves = !!SET().setup_done && ((n.res !== o.res && (SET().reserves || []).length > 0) || (n.back !== o.back && CABS().some((c) => c.depth === 2)));
  if (moves && !asked && !await ask(L("All slot codes get the new letters, e.g. {0}. Spools and history move along, a backup is made first. Labels you have printed still show the old codes: print them again afterwards.", letSample(n)),
    { title: L("Change slot codes?"), ok: L("Change") })) return false;
  try {
    const r = await api("api/slot_letters", { method: "POST", body: { letters: { res: n.res, back: n.back, front: n.front } } });
    await refresh(); drawCabEditor(); drawResEditor();
    toast(moves ? L("Slot codes changed ({0})", r.renamed) : L("Saved")); return true;
  } catch (e) { toast(tr(e.message)); return false; }
}
// Options › Order and slot codes: how spools in the AMS are handled and how colors are sorted
function drawStoreOpts() {
  const box = $("#storeopts"); if (!box || box.contains(document.activeElement)) return;
  const s = SET();
  box.innerHTML = `<div class="celist"><label class="tgl cerow"><span class="cerowt"><span>${withI(L("Spools in the AMS give their slot free"), ihelp(L("Example: 20 slots, 24 spools. While 4 spools are in the AMS, 4 others use their slots. When a spool comes out of the AMS, PixxelSpool suggests a free slot, or the reserve."), "amsfree"))}</span><small>${esc(L("Why? If you have fewer slots than spools: while a spool is in the AMS, another one can use its slot. When it comes out, PixxelSpool suggests a free slot (if all are taken, the reserve). Without it each spool keeps its slot."))}</small></span>
      <input type="checkbox" role="switch" id="amsfrees" ${s.ams_frees ? "checked" : ""}><span class="tglui" aria-hidden="true"></span></label></div>`;
  $("#amsfrees").onchange = async (e) => {
    await saveSettings({ ams_frees: e.target.checked });
    const n = overview.settings?.slots_freed;        // counts at once for the spools that are in the AMS already
    if (n) toast(n === 1 ? L("Saved. 1 slot is free now.") : L("Saved. {0} slots are free now.", n));
  };
  box.firstElementChild.insertAdjacentHTML("beforeend", `<label class="cerow letrow"><span class="cerowt">${L("Colors within a line")}<small>${L("For new spools and when tidying up. By color: white, then yellow, orange, red … blue, green, then grey to black. By number: as the Bambu number on the label.")}</small></span>
      <select id="colororder"><option value="hue"${s.color_order !== "number" ? " selected" : ""}>${L("By color")}</option><option value="number"${s.color_order === "number" ? " selected" : ""}>${L("By Bambu number")}</option></select></label>`);
  $("#colororder").onchange = (e) => saveSettings({ color_order: e.target.value });
  drawConts();
}
// A–E: cans, dry boxes and vacuum bags. Saved right away (no "Apply" like the storages: they change no slot).
let contsDraft = null;
function drawConts() {
  const box = $("#contsbox");
  // not while someone types; a button keeps the focus after a click (Chrome), there it has to be drawn again
  if (!box || (box.contains(document.activeElement) && document.activeElement.matches("input:not([type=checkbox]), select"))) return;
  const list = contsDraft || CONTS(), plan = insights?.containers || {};
  const used = Object.fromEntries((plan.list || []).map((c) => [c.id, c.used]));
  const name = (sp) => `${esc(sp.line)} ${esc(cname(sp))}${sp.slot_id ? ` <span class="sub">${esc(sp.slot_id)}</span>` : ""}`;
  box.innerHTML = `<p class="sub">${withI(esc(L("Do you use cans, dry boxes or vacuum bags? Then PixxelSpool knows which spools stay dry and which should go in.")), ihelp(L("An opened spool takes up moisture from the air and has to be dried at some point. In a closed can or box that takes longer. With desiccant (e.g. silica gel) or in a vacuum bag it stays dry. Enter here what you have, then PixxelSpool tells you which opened spools should go in first."), "cans"))}</p>
    ${list.map((c, i) => `<div class="cabedit contedit" data-ci="${i}">
      <div class="cehead"><span class="cetitle"><b>${contIco(c)}${esc(contName(c))}</b><span class="sub">${c.name ? esc(contKind(c.kind)) + " · " : ""}${esc(c.count > 1 ? L("{0} × {1} spools", c.count, c.per) : Lp(c.per, "{0} spool", "{0} spools"))}${used[c.id] != null ? " · " + esc(L("{0} of {1} used", used[c.id], c.count * c.per)) : ""}</span></span>${ceDel(`data-cdel="${i}"`)}</div>
      <div class="cegrid">
        <label>${L("Kind")}${ceSeg("kind", c.kind, [["can", L("Can")], ["box", L("Dry box")], ["vacuum", L("Vacuum bag")]])}</label>
        <label>${L("Name")}<input data-cf="name" value="${esc(c.name || "")}" maxlength="24" placeholder="${esc(contKind(c.kind))}"></label>
        <label>${L("How many")}${ceStep('data-cf="count"', c.count || 1, 1, 99)}</label>
        <label>${L("Spools in each")}${ceStep('data-cf="per"', c.per || 1, 1, 20)}</label>
      </div>
      ${c.kind === "vacuum" ? "" : `<div class="celist">${ceRow('data-cf="desiccant"', c.desiccant, L("With desiccant"), L("Silica gel or the like: drying never becomes due. Without it, it takes twice as long."))}</div>
      ${c.desiccant ? `<div class="cegrid"><label>${L("Remind me to check the desiccant")}<select data-cf="check_weeks">${[0, 2, 4, 8, 12].map((w) => `<option value="${w}"${+c.check_weeks === w ? " selected" : ""}>${w ? esc(Lp(w, "every {0} week", "every {0} weeks")) : esc(L("never"))}</option>`).join("")}</select></label>
        ${c.id ? `<label>${L("Last checked")}<span class="contchk">${c.checked_at ? esc(fmtDay(parseDay(c.checked_at))) : "–"} <button type="button" class="small" data-cchk="${esc(c.id)}">${L("Checked today")}</button></span></label>` : ""}</div>` : ""}`}
    </div>`).join("")}
    <div class="actions contadd">${[["can", L("Add a can")], ["box", L("Add a dry box")], ["vacuum", L("Add a vacuum bag")]].map(([k, t]) =>
      `<button type="button" data-cadd="${k}">${contIco({ kind: k })}${esc(t)}</button>`).join("")}</div>
    ${list.length ? "" : `<p class="sub">${esc(L("You can add several, of different kinds."))}</p>`}
    ${(plan.put || []).length ? `<div class="contplan"><b>${L("Should go in first")}</b><span class="sub">${esc(L("Opened spools that suffer most from moisture and are rarely used. If one is already in there, tap “Lies inside”."))}</span>
      ${plan.put.map((sp) => `<div class="controw"><span>${name(sp)}</span><button type="button" class="small" data-cput="${sp.id}">${L("Lies inside")}</button></div>`).join("")}${plan.put.length > 1 ? `<div class="actions"><button type="button" class="small" id="contall">${L("All lie inside")}</button></div>` : ""}</div>` : ""}
    ${(plan.swap || []).length ? `<div class="contplan"><b>${L("Better swap")}</b><span class="sub">${esc(L("All full: the first one needs it more than the second one inside."))}</span>
      ${plan.swap.map((w) => `<div class="controw"><span>${name(w.in)} ⇄ ${name(w.out)}</span><button type="button" class="small" data-cswap="${w.in.id}:${w.out.id}">${L("Swap")}</button></div>`).join("")}</div>` : ""}`;
  ceSteppers(box);
  const save = async (d) => {
    contsDraft = d;
    try { overview.settings = await api("api/settings", { method: "PUT", body: { containers: d } }); contsDraft = null; insights = await api("api/insights").catch(() => insights); }
    catch (e) { toast(e.message); }
    drawConts();
  };
  const cur = () => JSON.parse(JSON.stringify(contsDraft || CONTS()));
  box.querySelectorAll("[data-ci] [data-seg]").forEach((b) => (b.onclick = () => {
    const d = cur(), i = +b.closest("[data-ci]").dataset.ci; d[i][b.dataset.seg] = b.dataset.v; save(d);
  }));
  box.querySelectorAll("[data-cf]").forEach((el) => (el.onchange = () => {
    const d = cur(), i = +el.closest("[data-ci]").dataset.ci, f = el.dataset.cf;
    d[i][f] = el.type === "checkbox" ? el.checked : f === "name" ? el.value : +el.value; save(d);
  }));
  box.querySelectorAll("[data-cdel]").forEach((b) => (b.onclick = async () => {
    const i = +b.dataset.cdel, c = cur()[i], n = used[c.id] || 0;
    if (n && !(await askConfirm(Lp(n, "Delete “{1}”? {0} spool lies inside.", "Delete “{1}”? {0} spools lie inside.", contName(c)), { ok: L("Delete") }))) return;
    save(cur().filter((x, k) => c.id ? x.id !== c.id : k !== i));
  }));
  box.querySelectorAll("[data-cadd]").forEach((b) => (b.onclick = () =>
    save([...cur(), { kind: b.dataset.cadd, name: "", count: 1, per: 1, desiccant: b.dataset.cadd !== "vacuum", check_weeks: 0 }])));
  box.querySelectorAll("[data-cchk]").forEach((b) => (b.onclick = async () => {
    await api(`api/containers/${b.dataset.cchk}/checked`, { method: "POST" }).catch((e) => toast(e.message));
    overview.settings = await api("api/settings"); drawConts(); toast(L("Saved"));
  }));
  // note that these spools lie in a can or box, filling one after the other
  const putIn = async (ids) => {
    const room = (plan.list || []).filter((c) => c.kind !== "vacuum").map((c) => ({ id: c.id, n: c.capacity - c.used }));
    box.querySelectorAll("[data-cput], #contall").forEach((b) => (b.disabled = true));
    try {
      for (const id of ids) {
        const c = room.find((x) => x.n > 0); if (!c) break;
        await api(`api/spools/${id}/container`, { method: "POST", body: { container: c.id } }); c.n--;
      }
      toast(L("Saved"));
    } catch (e) { toast(tr(e.message)); }
    insights = await api("api/insights").catch(() => insights); drawConts();
  };
  box.querySelectorAll("[data-cput]").forEach((b) => (b.onclick = () => putIn([+b.dataset.cput])));
  $("#contall")?.addEventListener("click", () => putIn(plan.put.map((sp) => sp.id)));
  box.querySelectorAll("[data-cswap]").forEach((b) => (b.onclick = async () => {
    const [a, o] = b.dataset.cswap.split(":"), cid = (await api(`api/spools/${o}`)).container;
    await api(`api/spools/${o}/container`, { method: "POST", body: { container: "" } });
    await api(`api/spools/${a}/container`, { method: "POST", body: { container: cid } });
    insights = await api("api/insights"); drawConts(); toast(L("Saved"));
  }));
}
// the letters in the slot codes under Set up storage: one row per letter that is in use, with an example of this storage
function drawLetEdit() {
  const box = $("#letedit"); if (!box || box.contains(document.activeElement)) return;
  const l = LET(), cabs = cabDraft || CABS(), codes = cabs.map((c) => String(c.code || "").toUpperCase());
  const deep = cabs.find((c) => c.depth === 2 && +c.rows > 0 && +c.per_row > 0), res = (resDraft || SET().reserves || [])[0];
  const off = (k, v) => (k === "res" && codes.includes(v)) || (k === "back" && v === l.front) || (k === "front" && v === l.back);
  const row = (k, label, eg) => `<label class="cerow letrow"><span class="cerowt"><span>${label}</span><small>${esc(L("e.g. {0}", eg).replaceAll("-", "\u2011"))}</small></span><select data-let="${k}">${LET_CHOICES[k].map((v) =>
    `<option value="${esc(v)}"${v === l[k] ? " selected" : ""}${v !== l[k] && off(k, v) ? " disabled" : ""}>${esc(v)}</option>`).join("")}</select></label>`;
  box.hidden = !deep && !res; if (box.hidden) { box.innerHTML = ""; return; }
  box.innerHTML = `<h4>${L("Letters in slot codes")}</h4><div class="celist">${res ? row("res", L("Reserve"), `${l.res}-${res.code || "S"}1`) : ""}${
    deep ? row("back", L("Back row"), cabCode(deep, 1, SLOT_BACK + 1)) + row("front", L("Front row"), rowLab(deep, 1) + l.front) : ""}</div>`;
  box.querySelectorAll("[data-let]").forEach((s) => (s.onchange = async () => {
    const k = s.dataset.let;
    if (!await setLetters({ ...LET(), [k]: s.value })) s.value = LET()[k];
    s.blur(); drawLetEdit();
  }));
}
const CABS = () => SET().cabinets || [];
const cabOf = (key) => CABS().find((c) => c.key === key);
// #174: reserves without storage unit have names of their own too
const resOf = (key) => (SET().reserves || []).find((r) => r.key === key);
const cabName = (key) => cabOf(key)?.name ?? resOf(key)?.name ?? key;
const cabTitle = (key) => { const c = cabOf(key); return c ? c.name + (c.label ? " · " + c.label : "") : resOf(key)?.name ?? key; };
function rowLab(c, r) {
  if (c?.numbering !== "alpha") return String(r);
  let s = ""; for (let n = r; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s;
}
let panel = null;      // { kind, ... } what the side panel shows
let pick = null;       // { label, onPick(slotId) } while the user picks a slot
// #128/#131: one place per color in the storage. The storage slot that already holds sp's color (not counting the
// spools in the target slot), or null
// a storage with "several spools of one color" takes every spool of a color
const multiSlot = (sl) => !!sl && sl.kind === "cabinet" && CABS().some((c) => c.key === sl.cabinet && c.multi);
// slots kept for a color or a line (slot.lock from the overview)
const LOCK_ICO = `<svg class="lockico" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V8a5 5 0 0 1 10 0v2h.5A2.5 2.5 0 0 1 20 12.5v6a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 18.5v-6A2.5 2.5 0 0 1 6.5 10zm2 0h6V8a3 3 0 0 0-6 0z"/></svg>`;
// locked for a whole line: the same lock, hollow (filled = for exactly one color)
const LOCK_LINE_ICO = `<svg class="lockico line" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" aria-hidden="true"><path d="M8 11V8a4 4 0 0 1 8 0v3"/><rect x="5" y="11" width="14" height="10" rx="2.2"/></svg>`;
const lockIco = (k) => k && !k.product ? LOCK_LINE_ICO : LOCK_ICO;
const slotById = (id) => overview?.slots.find((x) => x.id === id);
const lockName = (k) => k.product ? `${k.product.line} ${cname(k.product)}` : k.line || "";
const lockFits = (k, sp) => !k || (k.product ? k.product.id === sp.product_id : k.line_id === sp.line_id);
// a spool goes onto a slot kept for something else: "unlock" (freed first) or null (cancelled)
async function askLock(sl, sp, defer = false) {
  // locked means locked: only the color or line it is kept for goes there; the way out is to unlock it
  const v = await ask(L("{0} is locked for {1}.", sl.id, lockName(sl.lock)) + " " + (sl.lock.product ? L("Only this color goes there.") : L("Only spools of {0} go there.", sl.lock.line || "")),
    { title: L("Slot is locked"), ok: L("Unlock and put it there"), cls: "stack" });
  // defer (Move mode): the lock is only lifted with "Apply", so "Discard" keeps it
  if (v) { if (!defer) await api("api/slots/lock", { method: "POST", body: { slots: [sl.id], for: null } }); delete sl.lock; return "unlock"; }
  return null;
}
// a spool on the slot locked for its color stays there: true once the lock is lifted, false = cancelled
// a lock from the storage option "fixed slots" (auto) just goes along, as before
async function askKept(sl, sp, defer = false) {
  if (!(sl?.kind === "cabinet" && !sl.lock?.auto && sl.lock?.product?.id === sp.product_id)) return true;
  if (!await ask(L("{0} is locked for {1}. The spool stays where it is.", sl.id, `${sp.line} ${cname(sp)}`), { title: L("Slot is locked"), ok: L("Unlock and move"), cls: "stack" })) return false;
  if (defer) return "unlock";
  await api("api/slots/lock", { method: "POST", body: { slots: [sl.id], for: null } }); delete sl.lock; return true;
}
// true = go on (with force), false = go on as usual, null = cancelled. other: the spool there, for a swap: a lock for
// its own color goes along with it
async function lockOk(slotId, sp, other = null, defer = null) {
  const sl = slotById(slotId); if (!sl?.lock || lockFits(sl.lock, sp)) return false;
  // the other color's lock goes along to the slot of sp, unless that one stays locked for a line or a third color (server: swap_spools)
  // (a lock from the option "lock" only goes into a storage with that option)
  const home = slotById(sp.slot_id), own = home?.lock;
  if (other && sp.in_cabinet && sl.lock.product?.id === other.product_id && (!own || [sp.product_id, other.product_id].includes(own.product?.id))
      && (!sl.lock.auto || CABS().find((c) => c.key === home?.cabinet)?.lock)) return false;
  const v = await askLock(sl, sp, !!defer); if (v === "unlock" && defer) defer.push(slotId);
  return v === null ? null : v === "force";
}
// lock the slots of these spools: for the color, for the line, or unlock them
async function lockDialog(spools) {
  const s = spools[0], one = spools.length === 1, locks = spools.map((x) => slotById(x.slot_id)?.lock), any = locks.some(Boolean), k = one ? locks[0] : null;
  const v = await ask(one ? L("What may go onto {0} from now on? The slot waits for it, even when this spool is empty.", s.slot_id)
    : L("What may go onto these {0} slots from now on? They wait for it, even when the spools are empty.", spools.length),
    // not locked yet: both ways look the same; locked: the current one is marked (filled lock = one color, hollow = the line)
    { title: L(one ? "Lock slot" : "Lock slots"), cls: "stack", choices: [
      { label: one ? L("Only {0}", `${s.line} ${cname(s)}`) : L("Only the same color each"), value: "color", on: !!k?.product, ico: LOCK_ICO },
      { label: one ? L("Every color of {0}", s.line) : L("Every color of the same line"), value: "line", on: !!(k && !k.product), ico: LOCK_LINE_ICO },
      ...(any ? [{ label: L("Unlock"), value: "off", danger: true }] : [])] });
  if (!v) return false;
  const what = v === "color" ? "color" : v === "line" ? "line" : null;
  await api("api/slots/lock", { method: "POST", body: { slots: spools.map((x) => x.slot_id), for: what } });
  await refresh();
  toast(what ? Lp(spools.length, "{0} slot locked", "{0} slots locked") : Lp(spools.length, "{0} slot unlocked", "{0} slots unlocked"));
  return true;
}
// an empty locked slot was tapped: what it waits for
async function lockedSlot(sl) {
  const k = sl.lock, p = k.product, listed = p && (insights?.shopping?.noted || []).find((x) => x.id === p.id);
  const reserve = p && overview.slots.filter((x) => x.kind !== "cabinet").flatMap((x) => x.spools).find((x) => x.product_id === p.id && x.status === "stored");
  const v = await ask(`<div class="lockwhat">${p ? sw(p) : LOCK_LINE_ICO}<b>${esc(p ? lockName(k) : L("Every color of {0}", k.line))}</b></div>
    <p class="sub">${esc(reserve ? L("There is a spool of it in the reserve ({0}).", reserve.slot_id) : listed ? L(listed.state === "ordered" ? "A spool of it is on the way." : "It is on your shopping list.") : L("The slot waits for the next spool of it."))}</p>`,
    { block: true, cls: "simple stack", title: L("{0} is locked", sl.id), ok: reserve ? L("Move it here") : L("Got it"), noCancel: !reserve, cancel: L("Got it"),
      extra: [...(p && !listed && !reserve ? [{ label: L("Put on the shopping list"), value: "shop" }] : []), { label: L("Unlock the slot"), value: "off" }] });
  try {
    if (v === "off") { await api("api/slots/lock", { method: "POST", body: { slots: [sl.id], for: null } }); await refresh(); toast(Lp(1, "{0} slot unlocked", "{0} slots unlocked")); }
    else if (v === "shop") { insights = await api("api/shoplist", { method: "POST", body: { product_id: p.id, on: true } }); drawInsights(); toast(L("On the shopping list")); }
    else if (v === true && reserve) { showSpool(await api(`api/spools/${reserve.id}/move`, { method: "POST", body: { slot_id: sl.id } })); toast(T("movedTo", sl.id)); }
  } catch (e) { toast(tr(e.message)); }
}
function colorClash(sp, slotId, otherId) {
  const to = overview?.slots.find((x) => x.id === slotId);
  if (!to || to.kind !== "cabinet" || multiSlot(to)) return null;
  const hs = overview.slots.filter((x) => x.kind === "cabinet" && x.id !== slotId && !multiSlot(x))
    .find((x) => x.spools.some((o) => o.product_id === sp.product_id && o.id !== sp.id && o.id !== otherId));
  const holder = hs?.spools.find((o) => o.product_id === sp.product_id);
  return holder ? { hs, holder } : null;
}
// "here" (the other spool goes to the reserve), "swap" or null (cancelled)
function askColorClash(sp, c, slotId) {
  return ask(L("A spool of {0} is already on {1}. Each color has one place in the storage, more spools go in the reserve.", `${sp.line} ${cname(sp)}`, c.hs.id), {
    title: L("Color already in the storage"), ok: L("Put it here, {0} goes to the reserve", c.hs.id),
    extra: c.hs.id === slotId ? [] : [{ label: L("Swap with {0}", c.hs.id), value: "swap" }] }).then((v) => (v === "swap" ? "swap" : v ? "here" : null));
}

async function api(path, opts = {}) {
  const res = await fetch(path, { headers: { "Content-Type": "application/json" }, ...opts,
    body: opts.body ? JSON.stringify(opts.body) : undefined }).catch((e) => { throw e.name === "AbortError" ? e : new Error(L("PixxelSpool is not reachable. Is it running, and is this device in the same network?")); });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && data.login) { showLogin(); return new Promise(() => {}); }   // signed out: stop here, the page reloads after sign-in
  if (!res.ok) throw new Error(tr(data.error || data.detail || res.statusText));
  return data;
}

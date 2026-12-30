// Home Assistant connection, sensors, climate
let haCfg = null;
async function loadHaCfg() {
  try { const c = haCfg = await api("api/ha/config"); if (document.activeElement !== $("#haUrl")) $("#haUrl").value = c.url;
    $("#haToken").placeholder = L(c.has_token ? "saved ✓, enter a new one to change it" : "no token saved yet");
    $("#haConn").hidden = !!c.managed;   // Home Assistant app: connected through the Supervisor, nothing to explain
  } catch (e) {}
  loadPushHa();
}
async function connectHa() {
  const b = $("#saveHaCfg"); b.disabled = true; b.textContent = L("Checking …");
  let ok = false;
  try { await api("api/ha/config", { method: "PUT", body: { url: $("#haUrl").value, token: $("#haToken").value } });
        $("#haToken").value = ""; toast(L("Connected and saved")); loadHaCfg(); setTimeout(loadSensors, 3000); ok = true;
        if (wiz.open && SET().ha_on === false) await saveSettings({ ha_on: true });   // the wizard has no on/off switch
        await refresh();
  } catch (e) { toast(e.message); }
  b.disabled = false; b.textContent = L("Test connection and save");
  return ok;
}
$("#saveHaCfg").onclick = () => connectHa();
["#haUrl", "#haToken"].forEach((id) => $(id).addEventListener("input", () => wizSync()));
loadHaCfg();
// sensors and limits count right away, each choice alone: the fields around it are not drawn anew while one has the focus, saved
// together they took back what another device had chosen (and a printer that is off is not in the list)
$("#haclim").addEventListener("change", (e) => {
  if (!e.target.matches("select, input")) return;
  if (e.target.dataset.plugfor) {
    return saveInto("plugs", e.target.dataset.plugfor, e.target.value).then(() => { drawPlugCfg(); setTimeout(loadPrinter, 1500); });
  }
  if (e.target.dataset.meter) {
    return saveInto("meters", e.target.dataset.meter, e.target.value).then(drawPlugCfg);
  }
  if (e.target.dataset.ameter) {      // an AMS with a power supply of its own
    return saveInto("ams_meters", e.target.dataset.ameter, e.target.value).then(drawPlugCfg);
  }
  if (e.target.id === "kwhPrice") return saveSettings({ kwh_price: e.target.value || 0 }).then(drawPlugCfg);
  if (e.target.id === "kwhEntity") return saveSettings({ kwh_entity: e.target.value }).then(drawPlugCfg);
  climLimits();
  const cab = e.target.closest(".climrow")?.dataset.cab;
  (cab ? saveInto("climate", cab, readClimateCfg()[cab]) : saveInto("room", e.target.dataset.r, e.target.type === "number" ? +e.target.value || undefined : e.target.value)).then(() => setTimeout(refresh, 1500));
});
$("#setPoll").addEventListener("change", () => saveSettings({ ha_poll_seconds: $("#setPoll").value || 30 }));
$("#haSync").onclick = async () => {
  const b = $("#haSync"); b.disabled = true; b.textContent = L("Syncing …");
  try {
    const h = await api("api/ha/sync", { method: "POST" });
    toast(h.status === "connected" ? L("Home Assistant synced") : L("Status: {0}", L({ off: "off", error: "Error", connected: "connected" }[h.status] || h.status)) + (h.detail ? " · " + tr(h.detail) : ""));
    await loadSensors(); refresh();
  } catch (e) { toast(e.message); }
  b.disabled = false; b.textContent = L("Sync now");
};
$("#haon").onchange = async () => {
  const on = $("#haon").checked;
  if (on === (SET().ha_on !== false)) return;
  if (!on && !haCfg?.managed && (haCfg?.url || haCfg?.has_token)) {
    const r = await askKeepData(L("Home Assistant"), L("Address, token and the sensor assignments of your storage units are still saved."));
    if (r === null) { $("#haon").checked = true; return; }
    if (r === "delete") {
      try { await api("api/ha/config", { method: "DELETE" }); overview.settings = await api("api/settings"); await loadHaCfg(); fillSettings(); toast(L("Data deleted")); }
      catch (e) { toast(tr(e.message)); }
      return setTimeout(refresh, 800);
    }
  }
  saveSettings({ ha_on: on }).then(() => setTimeout(refresh, 1500));
};
// a feature with saved data is switched off: keep the data (switch it on again later) or delete it.
// Resolves "keep", "delete" or null (cancelled).
async function askKeepData(name, what) {
  const r = await ask(esc(L("Keep the data of {0}?", name)) + `<span class="dlgnote">${esc(what)} ${esc(L("If you keep them, you only have to switch it on again later."))}</span>`,
    { html: true, warn: true, title: L("Turn off {0}", name), ok: L("Keep data"), extra: [{ label: L("Delete data"), value: "delete" }] });
  return r === true ? "keep" : r === "delete" ? "delete" : null;
}

// ------------------------------------------------------------ cabinet climate (Home Assistant sensors)
let haSensors = null, climData = null, climDays = +pref("climDays", "7");
let haSwitches = null, haMeters = null, haTariffs = null;
async function loadSensors() {
  try { [haSensors, haSwitches, haMeters, haTariffs] = await Promise.all([api("api/ha/sensors"), api("api/ha/switches").catch(() => []), api("api/ha/meters").catch(() => []), api("api/ha/tariffs").catch(() => [])]); } catch (e) { haSensors = []; }
  drawClimateCfg();
}
// a plug of Home Assistant per printer (shown in the printer card next to the light)
function drawPlugCfg() {
  const box = $("#plugcfg"); if (!box) return;
  const prs = printerData?.printers || [], cur = SET().plugs || {}, list = haSwitches || [];
  $("#plugsec").hidden = !prs.length; $("#plughead").textContent = L(prs.length === 1 ? "Printer plug" : "Printer plugs");
  // the meter of a measuring plug: the one of the chosen plug (switch.a1 → sensor.a1_energy) is offered first
  const met = SET().meters || {}, ms = haMeters || [], own = SET().ams_meters || {}, anyMet = prs.some((p) => met[p.id]) || Object.keys(own).length > 0;
  // the units with a power supply of their own: their drying does not run over the printer's meter
  const amsOf = (p) => [...new Map((overview?.ams || []).filter((t) => t.printer === p.id && t.ams && (t.own_power || own[`${p.id}:${t.ams - 1}`])).map((t) => [`${p.id}:${t.ams - 1}`, tr(unitOf(t))]))];
  const meterRow = (p, akey = "", aname = "") => {
    const now = akey ? own[akey] : met[p.id], base = akey ? "" : (cur[p.id] || "").split(".")[1], mine = base ? ms.filter((x) => x.entity.split(".")[1].startsWith(base)) : [], rest = ms.filter((x) => !mine.includes(x));
    const opt = (x) => `<option value="${esc(x.entity)}"${x.entity === now ? " selected" : ""}>${esc(x.name)} (${esc(x.state)} ${esc(x.unit)})</option>`;
    return `<label class="optrow hapick"><span>${esc(L("Electricity meter"))}${akey || prs.length > 1 ? `<small class="ohint">${esc([aname, prs.length > 1 ? p.printer_name || p.id : ""].filter(Boolean).join(" · "))}</small>` : ""}</span><select ${akey ? `data-ameter="${esc(akey)}"` : `data-meter="${esc(p.id)}"`}><option value="">${L("none")}</option>`
      + (mine.length ? `<optgroup label="${esc(L("Of this plug"))}">${mine.map(opt).join("")}</optgroup><optgroup label="${esc(L("Other meters"))}">${rest.map(opt).join("")}</optgroup>` : rest.map(opt).join(""))
      + (now && !ms.some((x) => x.entity === now) ? `<option value="${esc(now)}" selected>${esc(L("not found"))}${COLON}${esc(now)}</option>` : "") + `</select></label>`;
  };
  box.innerHTML = prs.map((p) => `<label class="optrow hapick"><span>${esc(p.printer_name || p.id)}</span><select data-plugfor="${esc(p.id)}"><option value="">${L("none")}</option>`
    + [[L("Plugs"), list.filter((x) => x.outlet)], [L("Other switches"), list.filter((x) => !x.outlet)]].filter(([, xs]) => xs.length).map(([g, xs]) => `<optgroup label="${esc(g)}">`
      + xs.map((x) => `<option value="${esc(x.entity)}"${x.entity === cur[p.id] ? " selected" : ""}>${esc(x.name)}${x.outlet ? "" : ` (${esc(x.entity)})`}</option>`).join("") + `</optgroup>`).join("")
    + (cur[p.id] && !list.some((x) => x.entity === cur[p.id]) ? `<option value="${esc(cur[p.id])}" selected>${esc(L("not found"))}${COLON}${esc(cur[p.id])}</option>` : "")
    + `</select></label>` + (ms.length || met[p.id] ? meterRow(p) : "") + amsOf(p).filter(([k]) => ms.length || own[k]).map(([k, n]) => meterRow(p, k, n)).join("")).join("")
    + (anyMet ? tariffRow() + `<label class="optrow"><span>${esc(L("Price per kWh"))}${SET().kwh_entity ? `<small class="ohint">${esc(L("Counts while Home Assistant has no price"))}</small>` : ""}</span><span class="inline"><input id="kwhPrice" inputmode="decimal" placeholder="–" value="${SET().kwh_price ? esc(String(SET().kwh_price).replace(".", DEC())) : ""}" aria-label="${esc(L("Price per kWh"))}"> <span>${esc(CUR())}</span></span></label>` : "")
    + (haSwitches && !list.length && prs.length ? `<p class="sub optrow">${esc(L("No plugs or switches found in Home Assistant."))}</p>` : "");
}
// a price that changes during the day: an entity of Home Assistant, the price entered by hand is only there for its gaps
function tariffRow() {
  const now = SET().kwh_entity || "", list = haTariffs || [];
  if (!list.length && !now) return "";
  return `<label class="optrow hapick"><span>${esc(L("Dynamic price"))}</span><select id="kwhEntity"><option value="">${L("none")}</option>`
    + list.map((x) => `<option value="${esc(x.entity)}"${x.entity === now ? " selected" : ""}>${esc(x.name)} (${esc(x.state)} ${esc(x.unit)})</option>`).join("")
    + (now && !list.some((x) => x.entity === now) ? `<option value="${esc(now)}" selected>${esc(L("not found"))}${COLON}${esc(now)}</option>` : "") + `</select></label>`;
}
function drawClimateCfg() {
  const box = $("#climatecfg"); if (!box || !overview) return;
  drawRoomCfg(); drawPlugCfg();
  const cfg = SET().climate || {}, list = haSensors || [], no = $("#haNoSens");
  // sensors that were renamed or removed in Home Assistant: nothing comes from them any more
  const used = [...Object.values(cfg).flatMap((v) => [v?.temp, v?.hum]), ...ROOM_KINDS.map(([k]) => (SET().room || {})[k])].filter(Boolean);
  const gone = list.length ? used.filter((e) => !list.some((x) => x.entity === e)).length : 0;
  // plugs only (no sensors): the printer plugs still show, the room air not
  const sws = (haSwitches || []).length;
  no.hidden = !!list.length && !gone; $("#haMore").hidden = !list.length && !sws; $("#haPollRow").hidden = !list.length; no.classList.toggle("msg", !!gone);
  $("#roomcfg").closest("section").hidden = !list.length;
  no.textContent = gone ? L("{0} of your sensors no longer exist in Home Assistant under their old name. Please pick them again.", gone)
    : list.length || haSensors === null ? "" : sws ? L("No temperature or humidity sensors found in Home Assistant.") : L("No sensors found. Is Home Assistant connected?");
  if (!list.length) { box.innerHTML = ""; return; }
  box.innerHTML = CABS().map((c) => { const v = cfg[c.key] || {};
    return `<section class="climrow" data-cab="${esc(c.key)}"><h4>${esc(cabTitle(c.key))}</h4><div class="optcard">
      ${haPick('data-k="temp"', L("Temperature"), "temperature", v.temp)}${haPick('data-k="hum"', L("Humidity"), "humidity", v.hum)}
      ${haLimit('data-k="ok_hum"', L("Green range up to"), v.ok_hum ?? (v.max_hum ?? 50) - 10, 5, 94, "%", "hum")}${haLimit('data-k="max_hum"', L("Warn above"), v.max_hum ?? 50, 10, 95, "%", "hum")}</div></section>`; }).join("");
  climLimits();
}
// one sensor to pick, and one limit that only shows while its sensor is picked (data-for)
const haPick = (attr, label, kind, cur) => `<label class="optrow hapick"><span>${esc(label)}</span><select ${attr}><option value="">${L("none")}</option>` + (haSensors || []).filter((x) => x.kind === kind).map((x) =>
  `<option value="${esc(x.entity)}" ${x.entity === cur ? "selected" : ""}>${esc(x.name)} (${esc(x.state)} ${esc(x.unit)})</option>`).join("") +
  (cur && !(haSensors || []).some((x) => x.kind === kind && x.entity === cur) ? `<option value="${esc(cur)}" selected>${esc(L("not found"))}${COLON}${esc(cur)}</option>` : "") + `</select></label>`;
const haLimit = (attr, label, v, min, max, unit, of, step = 1) => `<label class="optrow sublim" data-for="${of}"><span>${esc(label)}</span><span><input ${attr} type="number" min="${min}" max="${max}" step="${step}" inputmode="numeric" value="${v}"> ${unit}</span></label>`;
function climLimits() {
  document.querySelectorAll("#haclim [data-for]").forEach((r) => {
    const s = r.closest(".optcard").querySelector(`[data-k="${r.dataset.for}"], [data-r="${r.dataset.for}"]`); r.hidden = !s?.value; });
}
// #175: room air (not tied to a storage unit)
const ROOM_KINDS = [["temp", "Temperature", "temperature"], ["hum", "Humidity", "humidity"], ["co2", "CO₂", "co2"], ["pm25", "Fine dust (PM2.5)", "pm25"], ["air", "Air quality", "air"]];
function drawRoomCfg() {
  const box = $("#roomcfg"); if (!box) return;
  // a pixel clock shows these too: its own heat makes its sensor measure too warm (clocks.climate)
  const hint = $("#roomClock");
  if (hint) api("api/wreader").then((d) => { hint.hidden = !(d.readers || []).some((r) => r.kind === "clock");
    hint.textContent = L("Your pixel clock shows these values too: its own heat makes it measure too warm."); }).catch(() => {});
  const v = SET().room || {};
  box.innerHTML = ROOM_KINDS.map(([k, label, kind]) => haPick(`data-r="${k}"`, L(label), kind, v[k])
    + (k === "co2" ? haLimit('data-r="co2_max"', L("CO₂ warn above"), v.co2_max ?? 1000, 400, 5000, "ppm", "co2", 50)
      : k === "pm25" ? haLimit('data-r="pm25_max"', L("Fine dust warn above"), v.pm25_max ?? 25, 1, 500, "µg/m³", "pm25") : "")).join("");
}
// air quality as Home Assistant reports it (Matter sensors: good … extremely_poor); other texts stay as they are
const AIR_TEXT = { excellent: () => L("excellent"), good: () => L("good"), fair: () => L("fair"), moderate: () => L("moderate"),
  poor: () => L("poor"), very_poor: () => L("very poor"), extremely_poor: () => L("extremely poor"), unhealthy: () => L("unhealthy") };
const airText = (s) => AIR_TEXT[String(s).toLowerCase()]?.() || s;
// color of the air quality: good green, fair/moderate yellow, poor and worse red (other texts stay grey)
const airCls = (s) => ({ excellent: "rok", good: "rok", fair: "rwarn", moderate: "rwarn", poor: "rbad", very_poor: "rbad", extremely_poor: "rbad", unhealthy: "rbad" })[String(s).toLowerCase()] || "";
// room values as short text; warn: only the values above their limit
const roomBad = (r) => [r?.co2 != null && r.co2 > r.co2_max && "co2", r?.pm25 != null && r.pm25 > r.pm25_max && "pm25"].filter(Boolean);
function roomText(r, only) {
  const fmt0 = (v) => Number(v).toLocaleString(NUMLOC(), { maximumFractionDigits: 0 });
  return [!only && r.temp != null && fmtT1(r.temp), !only && r.hum != null && fmt1(r.hum) + " %",
    r.co2 != null && (!only || only.includes("co2")) && L("CO₂ {0} ppm", fmt0(r.co2)),
    r.pm25 != null && (!only || only.includes("pm25")) && L("PM2.5 {0} µg/m³", fmt1(r.pm25)),
    !only && r.air && L("Air: {0}", airText(r.air))].filter(Boolean).join(SEP);
}
function readClimateCfg() {
  const out = {};
  document.querySelectorAll("#climatecfg .climrow").forEach((r) => {
    const g = (k) => r.querySelector(`[data-k="${k}"]`).value;
    if (g("temp") || g("hum")) out[r.dataset.cab] = { temp: g("temp"), hum: g("hum"), max_hum: +g("max_hum") || 50, ok_hum: +g("ok_hum") || undefined };
  });
  return out;
}
const fmt1 = (v) => v == null ? "–" : Number(v).toLocaleString(NUMLOC(), { maximumFractionDigits: 1 });
function climChip(key) {
  const c = overview?.ha?.climate?.[key];
  if (!c) return "";
  const warn = c.hum != null && c.hum >= c.max_hum;
  return ` <span class="climchip ${warn ? "warn" : ""}">${c.temp != null ? fmtT1(c.temp) : ""}${c.temp != null && c.hum != null ? " · " : ""}${c.hum != null ? fmt1(c.hum) + " %" : ""}</span>`;
}
let lastClimWarn = [];
// humidity too high in a storage: a beep and a short message when it starts (the hint itself is a chip under "Today")
function drawClimWarn() {
  const cl = overview?.ha?.climate || {};
  const bad = CABS().filter((c) => cl[c.key]?.hum != null && cl[c.key].hum >= cl[c.key].max_hum);
  const sig = bad.map((c) => c.key);      // a sound for a storage that is new here, not when one of them is fine again
  if (sig.some((k) => !lastClimWarn.includes(k))) { alertBeep(); toast(L("Humidity in storage too high")); }
  lastClimWarn = sig;
}
async function loadClimate() {
  const el = $("#climate");
  if (!overview?.ha?.climate || (!Object.keys(SET().climate || {}).length && !Object.keys(overview?.ha?.room || {}).length)) { el.hidden = true; return; }
  const mine = inTurn(loadClimate); let d; try { d = await api(`api/climate?days=${climDays}`); } catch (e) { return; }
  if (!mine()) return;      // another range was chosen meanwhile
  climData = d; drawClimate();
}
// monotone cubic path through points sorted by x (Fritsch–Carlson tangents)
function monoPath(P) {
  const n = P.length; if (n < 3) return P.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("");
  const d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((P[i + 1][1] - P[i][1]) / ((P[i + 1][0] - P[i][0]) || 1));
  m.push(d[0]);
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2);
  m.push(d[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], h = a * a + b * b;
    if (h > 9) { const t = 3 / Math.sqrt(h); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  let out = `M${P[0][0].toFixed(1)},${P[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const dx = (P[i + 1][0] - P[i][0]) / 3;
    out += `C${(P[i][0] + dx).toFixed(1)},${(P[i][1] + m[i] * dx).toFixed(1)} ${(P[i + 1][0] - dx).toFixed(1)},${(P[i + 1][1] - m[i + 1] * dx).toFixed(1)} ${P[i + 1][0].toFixed(1)},${P[i + 1][1].toFixed(1)}`;
  }
  return out;
}
function climSvg(c, W = 600, small = false) {      // small: only the curve with its limit, for the line in the list
  const pts = c.series.filter((p) => p[2] != null);
  if (small && pts.length < 2) return "";
  if (pts.length < 2) {
    // older readings exist, but none in the chosen range: the sensor stopped reporting (not "too few readings")
    if (c.last && !c.series.length) return `<p class="sub">${L("No readings in this period. Last stored value: {0}. Check the sensor in Home Assistant.", esc(dateTimeShort(c.last)))}</p>`;
    return `<p class="sub">${L("Not enough readings yet. PixxelSpool stores a value every 10 minutes.")}</p>`;
  }
  const H = small ? 28 : Math.round(Math.min(150, Math.max(110, W / 3))), [pl, pr, pt, pb] = small ? [2, 2, 3, 3] : [30, 8, 8, 20];
  const t0 = pts[0][0], t1 = pts[pts.length - 1][0] || t0 + 1;
  const ok = Math.min(c.ok_hum ?? c.max_hum - 10, c.max_hum - 1);
  const hs = pts.map((p) => p[2]), lo = small ? Math.min(...hs, c.max_hum) - 1 : Math.max(0, Math.floor(Math.min(...hs, ok) / 10) * 10 - 5), hi = small ? Math.max(...hs, c.max_hum) + 1 : Math.min(100, Math.ceil(Math.max(...hs, c.max_hum) / 10) * 10 + 5);
  const x = (t) => pl + (W - pl - pr) * (t - t0) / (t1 - t0 || 1), y = (v) => pt + (H - pt - pb) * (1 - (v - lo) / (hi - lo || 1));
  // smooth: short moving average against the 1 % sensor steps, then a monotone cubic curve (no overshoot)
  const win = Math.max(1, Math.round(pts.length / 30));
  const sm = pts.map((p, i) => { const a = pts.slice(Math.max(0, i - win), i + win + 1); return [x(p[0]), y(a.reduce((n, q) => n + q[2], 0) / a.length)]; });
  const line = monoPath(sm);
  // color along the humidity: green up to the green range from the options, yellow up to the warning limit, red above it
  const gid = "cg" + Math.random().toString(36).slice(2, 8), off = (v) => Math.max(0, Math.min(1, (y(v) - pt) / (H - pt - pb)));
  const grad = `<defs><linearGradient id="${gid}" gradientUnits="userSpaceOnUse" x1="0" y1="${pt}" x2="0" y2="${H - pb}">
    <stop offset="${off(c.max_hum + 3)}" style="stop-color:var(--bad)"/><stop offset="${off(c.max_hum)}" style="stop-color:var(--warn)"/>
    <stop offset="${off((ok + c.max_hum) / 2)}" style="stop-color:var(--warn)"/><stop offset="${off(ok)}" style="stop-color:var(--good)"/></linearGradient></defs>`;
  if (small) return `<svg class="climsvg spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><line x1="0" x2="${W}" y1="${y(c.max_hum)}" y2="${y(c.max_hum)}" class="cmax"/><path d="${line}" class="cline"/></svg>`;      // in one color, as the value beside it
  const grid = [lo, Math.round((lo + hi) / 2), hi].map((v) => `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" class="cg"/><text x="${pl - 4}" y="${y(v) + 4}" class="ct" text-anchor="end">${v}</text>`).join("");
  const days = [], step = climDays <= 1 ? 6 * 3600 : 86400 * Math.ceil(climDays / 7);
  for (let t = Math.ceil(t0 / step) * step; t <= t1; t += step) {
    const u = new Date(t * 1000), d = new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), u.getUTCHours());   // timestamps are local time stored as if UTC
    const lab = climDays <= 1 ? fmtTime(d) : fmtDayShort(d);
    // #140: a label that does not fit between the axis numbers and the right edge is left out (it ran into the "25" of the axis)
    const xt = x(t), half = lab.length * 3.3;
    if (xt - half < pl - 2 || xt + half > W) continue;
    days.push(`<text x="${xt}" y="${H - 4}" class="ct" text-anchor="middle">${lab}</text>`);
  }
  return `<svg class="climsvg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(L("Humidity"))}">${grad}${grid}${days.join("")}
    <rect x="${pl}" width="${W - pl - pr}" y="${y(ok)}" height="${Math.max(0, H - pb - y(ok))}" class="cok"/>
    <line x1="${pl}" x2="${W - pr}" y1="${y(c.max_hum)}" y2="${y(c.max_hum)}" class="cmax"/>
    <path d="${line}" class="cline" style="stroke:url(#${gid})"/></svg>`;
}
// the card only says how it is: one line each, nothing to unfold. A tap opens the window with the courses and all values
const climVal = (c) => c.now?.hum != null ? fmt1(c.now.hum) + " %" : c.now?.temp != null ? fmtT1(c.now.temp) : "–";
const climCls = (c) => { const h = c.now?.hum; return h == null ? "" : h > c.max_hum ? "rbad" : h > (c.ok_hum ?? c.max_hum - 10) ? "rwarn" : "rok"; };
function drawClimate() {
  const el = $("#climate"), d = climData;
  const room = d?.room || {}, hasRoom = Object.keys(room).length > 2;
  if (!d || (!d.cabinets.length && !hasRoom)) { el.hidden = true; return; }
  el.hidden = false;
  const row = (name, mid, val, c) => `<span class="climrow ${c}"><span class="cname">${esc(name)}</span><span class="cmid">${mid}</span><b class="${c}">${val}</b></span>`;
  // the room shows only what is too high, or its air
  const rb = roomBad(room);
  setHtml(el, `<button type="button" class="climcard" aria-haspopup="dialog"><span class="climhd"><b>${L("Climate")}</b><span class="chev" aria-hidden="true">›</span></span><span class="climlist">${
    d.cabinets.map((c) => row(c.name, climSvg(c, 120, true), climVal(c), climCls(c))).join("")}${
    hasRoom ? row(L("Room"), "", esc(rb.length ? roomText(room, rb.slice(0, 1)) : room.air ? airText(room.air) : roomText(room).split(SEP)[0]), rb.length ? "rbad" : airCls(room.air)) : ""}</span></button>`);
  el.firstElementChild.onclick = openClimate;
  drawClimBox();
}
// the window: the period once on top, each storage with its course, the room with all its values
function drawClimBox() {
  const box = $("#climbox"), d = climData; if (!box || !d) return;
  const W = Math.max(240, Math.round(box.clientWidth || 440)), room = d.room || {}, rb = roomBad(room);
  const fmt0 = (v) => Number(v).toLocaleString(NUMLOC(), { maximumFractionDigits: 0 });
  const tile = (k, v, c = "") => detTile(esc(k), esc(v), { cls: c });
  const tiles = [room.co2 != null && tile("CO₂", fmt0(room.co2) + " ppm", rb.includes("co2") ? "tbad" : ""), room.pm25 != null && tile("PM2.5".replace(".", DEC()), fmt1(room.pm25) + " µg/m³", rb.includes("pm25") ? "tbad" : ""),
    room.air && tile(L("Air quality"), airText(room.air), airCls(room.air) === "rbad" ? "tbad" : ""), room.hum != null && tile(L("Humidity"), fmt1(room.hum) + " %"), room.temp != null && tile(L("Temperature"), fmtT1(room.temp))].filter(Boolean);
  setHtml(box, (d.cabinets.length ? `<div class="seg on-always climrange">${[[1, "24 h"], [7, L("7 days")], [30, L("30 days")]].map(([v, t]) => `<button type="button" data-cd="${v}" class="${v === climDays ? "on" : ""}">${t}</button>`).join("")}</div>` : "")
    + d.cabinets.map((c) => `<section class="climsec"><div class="climhead"><b>${esc(c.name)}</b><b class="${climCls(c)}">${climVal(c)}</b><span class="sub">${[c.now?.temp != null && c.now?.hum != null ? fmtT1(c.now.temp) : "", esc(L("limit {0} %", c.max_hum))].filter(Boolean).join(" · ")}</span></div>${climSvg(c, W)}</section>`).join("")
    + (tiles.length ? `<section class="climsec"><div class="climhead"><b>${L("Room")}</b></div><div class="dtiles">${tiles.join("")}</div></section>` : ""));
  box.querySelectorAll("[data-cd]").forEach((b) => (b.onclick = () => { climDays = +b.dataset.cd; setPref("climDays", String(climDays)); loadClimate(); }));
}
function openClimate() {
  if (!climData || $("#climbox")) return;
  ask(`<div id="climbox"></div>`, { block: true, title: L("Climate"), noCancel: true, ok: L("Close"), cls: "climdlg" });
  drawClimBox();
}
setInterval(() => { if (!document.hidden && view === "storage") loadClimate(); }, 600000);
let climT, climW = 0; addEventListener("resize", () => { clearTimeout(climT); climT = setTimeout(() => {
  const w = $("#climate").clientWidth; if (climData && (w && Math.abs(w - climW) > 20 || $("#climbox"))) { climW = w; drawClimate(); } }, 200); });


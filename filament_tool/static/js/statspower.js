// Page "Statistics", tab "Electricity": prints and drying in the AMS, measured by plugs in Home Assistant
const stAdd = (a, b) => a == null ? b ?? null : b == null ? a : a + b;
function stPowerAll() {
  const pa = statsData.prints_all || {}, da = statsData.dry_all || {};
  return { kwh: stAdd(pa.kwh, da.kwh), cost: stAdd(pa.power, da.power) };
}
// the sum of the chosen time for one of the keys of CH, null when nothing was measured
function stPowerSum(key) {
  const pt = statsData.prints_total, dt = statsData.dry || {};
  return { kwh: pt.kwh, dry_kwh: dt.kwh, eall: stAdd(pt.kwh, dt.kwh), power: stAdd(pt.power, dt.power) }[key] ?? null;
}
// what stands behind the kWh above the chart: the cost, and how much was measured
function stPowerNote(key, m = null) {
  const pt = statsData.prints_total, dt = statsData.dry || {}, dry = m ? m.dry_power || 0 : dt.power, all = m ? m.power : stPowerSum("power");
  const cost = key === "dry_kwh" ? dry : key === "kwh" ? (m ? m.power - (m.dry_power || 0) : pt.power) : all;
  return [cost ? money(cost) : "", key === "kwh" && !m ? Lp(pt.measured || 0, "{0} print measured", "{0} prints measured") : "",
    key === "dry_kwh" ? Lp((m ? m.dryings : dt.measured) || 0, "{0} drying", "{0} dryings") : ""].filter(Boolean).join(" · ");
}
const hasPower = () => !!statsData && (stPowerAll().kwh != null || overview?.ha?.status === "connected" && (printerData?.printers || []).length > 0);
function stDryRow(r) {
  const many = (printerData?.printers || []).length > 1, run = !r.ended, min = run ? Math.max(1, (Date.now() / 1000 - r.start) / 60) : r.minutes, pre = r.kwh == null ? "" : r.late ? "≥ " : r.est ? "≈ " : "";
  const part = (t) => `<span class="nobr">${t}</span>`;
  return { name: `${tr(r.ams)}${many && r.printer ? ` · ${r.printer}` : ""}`, val: r.kwh != null ? pre + fmtKwh(r.kwh) : esc(fmtMin(min)), val2: r.kwh != null && r.power != null ? pre + money(r.power) : "",
    sub: [run ? `<b>${esc(L("running"))}</b>` : part(esc(dateTimeShort(r.ts))), r.temp ? part(esc(fmtT(r.temp))) : "", r.filament ? part(esc(r.filament)) : "", r.kwh != null ? part(esc(fmtMin(min))) : ""].filter(Boolean).join(" · ") };
}
function drawPowerStats(tile) {
  const has = hasPower(), tab = $('#stattabs [data-st="power"]'); tab.hidden = !has;
  if (!has) { setHtml($("#stpower"), ""); if (statTab === "power") statTab = "overview"; return; }
  const d = statsData, pt = d.prints_total, dt = d.dry || { runs: [] }, sum = stPowerSum("eall"), runs = dt.runs || [], price = SET().kwh_entity ? d.kwh_avg : SET().kwh_price;
  const keys = [...(pt.kwh != null && dt.kwh != null ? ["eall"] : []), ...(pt.kwh != null || dt.kwh == null ? ["kwh"] : []), ...(dt.kwh != null ? ["dry_kwh"] : [])];
  if (!keys.includes(statPick.power)) statPick.power = keys[0];
  const cost = (v) => v != null ? esc(money(v)) : "", key = statPick.power;
  const vals = { eall: [fmtKwh(sum ?? 0), cost(stPowerSum("power"))], kwh: [fmtKwh(pt.kwh ?? 0), cost(pt.power)], dry_kwh: [fmtKwh(dt.kwh ?? 0), cost(dt.power)] };
  const meters = Object.keys(SET().meters || {}).length + Object.keys(SET().ams_meters || {}).length > 0;
  const setup = !meters ? stCard(L("Measure the electricity"), `<p class="sub">${esc(L("With a plug that measures and is connected to Home Assistant, PixxelSpool notes what every print and every drying uses. Choose its meter in the options."))}</p><button type="button" class="small" data-powercfg>${esc(L("Choose the meter"))}</button>`) : "";
  const chart = sum == null ? (meters ? stCard(L("Electricity per month"), `<p class="sub">${esc(L("Recorded with your next print or the next drying."))}</p>`) : "") : stChartCard("power", keys)
    .replace('<div class="stchart', `${key === "eall" ? `<p class="stlegend sub">${CH.eall.parts.map((k, i) => `<span><i class="stdot" style="background:var(--s${i + 1})"></i>${esc(CH[k].label())}</span>`).join("")}</p>` : ""}<div class="stchart`);
  const facts = [pt.kwh != null && pt.measured ? [L("Per print on average"), [fmtKwh(pt.kwh / pt.measured), pt.power != null ? money(pt.power / pt.measured) : ""]] : 0,
    dt.kwh != null && dt.measured ? [L("Per drying on average"), [fmtKwh(dt.kwh / dt.measured), dt.power != null ? money(dt.power / dt.measured) : ""]] : 0,
    dt.count ? [L("Dried in the AMS"), [Lp(dt.count, "{0} time", "{0} times"), fmtMin(dt.minutes)]] : 0, price ? [L(SET().kwh_entity ? "Price per kWh on average" : "Price per kWh"), [fmtKwhPrice(price)]] : 0].filter(Boolean);
  const est = runs.some((r) => r.kwh != null && r.est && !r.late), late = runs.some((r) => r.kwh != null && r.late);
  const notes = [est ? L("≈ partly estimated: something was printed at the same time, or what the printer uses idle is not known yet (after about 3 hours).") : "", late ? L("≥ PixxelSpool did not see the beginning.") : ""].filter(Boolean);
  setHtml($("#stpower"), `${setup}${sum != null && keys.length > 1 ? `<div class="shopkpis stkpis stpicks">${keys.map((k) => tile("power", k, ...vals[k])).join("")}</div>` : ""}${chart}
    <div class="ovgrid stgrid2">
      <div>${runs.length ? stCard(L("Dryings"), stList("dry", runs.map(stDryRow)) + notes.map((t) => `<p class="sub">${esc(t)}</p>`).join(""), { sub: esc(rangeName()) }) : ""}</div>
      <div>${facts.length && (sum != null || dt.count) ? stCard(L("In detail"), `<ul class="strows stfacts">${facts.map(([t, v]) => `<li><span class="grow">${esc(t)}</span><b>${v.filter(Boolean).map((x) => `<span class="nobr">${esc(x)}</span>`).join(" · ")}</b></li>`).join("")}</ul>`) : ""}</div>
    </div>`);
  const b = $("#stpower [data-powercfg]"); if (b) b.onclick = () => openOpt("plugsec");
}

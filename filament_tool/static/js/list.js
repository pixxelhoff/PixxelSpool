// List of all spools
// ------------------------------------------------------------ list view: every spool in stock with its remaining filament
let listSort = pref("listSort", "name"), listDesc = pref("listDesc", "0") === "1";
const LIST_SORTS = [["name", "Name"], ["rest", "Remaining"], ["place", "Place"], ["date", "Date"], ["color", "Color"], ["opened", "Opened"], ["price", "Price"], ["mat", "Material"]];
// filters: materials (any of them) plus flags (all of them)
let listFilter = (() => { try { const f = JSON.parse(pref("listFilter", "{}")); return { mat: f.mat || [], flags: f.flags || [] }; } catch (e) { return { mat: [], flags: [] }; } })();
const LIST_FLAGS = [["opened", "Opened", (sp) => !!sp.opened_at], ["unopened", "Unopened", (sp) => !sp.opened_at], ["ams", "In AMS", (sp) => !!sp.ams_slot], ["refill", "Refills", (sp) => !!sp.is_refill]];
// date of a spool for the list: when it arrived, else when it was added to PixxelSpool
const spoolDay = (sp) => String(sp.received_at || sp.created_at || "").slice(0, 10);
// the material of a line; lines of other brands start with the brand ("GEETEC PLA Silk"), so it is looked for
const MAT_WORD = /^e?(support|pva|bvoh|hips|tpu|tpe|petg|pctg|pet|abs|asa|pla|paht|ppa|pa\d*|pc|pps|pp|pom)(-[cg]f)?(?![a-z])/i;
function spoolMat(sp) {
  const ws = String(sp.line || "").split(/\s+/).filter(Boolean), m = ws.map((w) => w.match(MAT_WORD)).find(Boolean);
  return m ? (/^support$/i.test(m[1]) ? "Support" : m[1].toUpperCase()) + (m[2] || "").toUpperCase() : ws[0] || "–";
}
// search in the list (not kept): every word has to be somewhere in the name, number, place, container or note
let listQ = "";
const plainText = (t) => String(t ?? "").toLowerCase().replace(/ß/g, "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const listHay = (r) => plainText([r.name, r.sp.name_en, r.sp.bambu_no, r.sp.slot_id, r.place, "#" + r.sp.id, contOf(r.sp) && contName(contOf(r.sp)), r.sp.note, r.sp.is_refill ? T("refill") : ""].filter(Boolean).join(" "));
const spoolPrice = (sp) => sp.price ?? sp.line_price ?? null;
// colour order: by hue around the colour wheel, greys/black/white after the colours (dark to light)
function hueKey(hex) {
  const m = String(hex || "").match(/^#?([0-9a-f]{6})/i); if (!m) return 9e9;
  const n = parseInt(m[1], 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (d < 0.08) return 1000 + l;
  const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return h * 60 + l / 10;
}
// remaining filament in percent; null when the spool was opened and nothing was weighed or reported yet
// a spool that was already used (opened, in the AMS or weighed) never shows 100 %, so it is told apart from a new one
const shownPct = (sp) => sp.remain_pct == null ? null
  : Math.round(sp.remain_pct) >= 100 && (sp.opened_at || sp.ams_slot || sp.measured_at) ? 99 : Math.max(0, Math.min(100, Math.round(sp.remain_pct)));
const spoolPct = (sp) => (sp.remain_pct != null ? shownPct(sp) : sp.opened_at || sp.ams_slot ? null : 100);
function drawSpoolList() {
  const all = allSpools().map((sp) => ({ sp, pct: spoolPct(sp), g: gramsLeft(sp),
    name: `${sp.line} ${cname(sp)}`, place: amsWhere(sp) || sp.slot_id || "–", day: spoolDay(sp), mat: spoolMat(sp), price: spoolPrice(sp) }));
  const mats = [...new Set(all.map((r) => r.mat))].sort((a, b) => a.localeCompare(b, LANG));
  listFilter.mat = listFilter.mat.filter((m) => mats.includes(m));
  const flags = LIST_FLAGS.filter(([k, , f]) => all.some((r) => f(r.sp)) || listFilter.flags.includes(k));
  const words = plainText(listQ).split(/\s+/).filter(Boolean), found = words.length ? all.filter((r) => { const h = listHay(r); return words.every((w) => h.includes(w)); }) : all;
  const inMat = (r) => !listFilter.mat.length || listFilter.mat.includes(r.mat);
  const inFlag = (r, ks = listFilter.flags) => ks.every((k) => (LIST_FLAGS.find((x) => x[0] === k)?.[2] || (() => true))(r.sp));
  const rows = found.filter((r) => inMat(r) && inFlag(r));
  const byName = (a, b) => a.name.localeCompare(b.name, LANG);
  const cmp = { name: (a, b) => byName(a, b) || a.place.localeCompare(b.place, LANG, { numeric: true }),
    place: (a, b) => a.place.localeCompare(b.place, LANG, { numeric: true }),
    rest: (a, b) => (a.pct ?? 101) - (b.pct ?? 101) || byName(a, b),
    date: (a, b) => a.day.localeCompare(b.day) || a.sp.id - b.sp.id,
    color: (a, b) => hueKey(a.sp.hex) - hueKey(b.sp.hex) || byName(a, b),
    mat: (a, b) => a.mat.localeCompare(b.mat, LANG) || byName(a, b),
    opened: (a, b) => String(a.sp.opened_at || "").localeCompare(String(b.sp.opened_at || "")) || byName(a, b),
    price: (a, b) => (a.price ?? 0) - (b.price ?? 0) || byName(a, b) }[listSort] || (() => 0);
  rows.sort((a, b) => (listDesc ? -1 : 1) * cmp(a, b));
  // unknown values always at the end
  const unknown = { rest: (r) => r.pct == null, opened: (r) => !r.sp.opened_at, price: (r) => r.price == null }[listSort];
  if (unknown) rows.sort((a, b) => unknown(a) - unknown(b));
  $("#cabtitle0").className = "";
  $("#cabtitle0").innerHTML = esc(L("All spools")) + ` <span class="foldn">${rows.length < all.length ? `${rows.length} / ${all.length}` : rows.length}</span>`;
  // the number behind a filter: how many spools it leaves with the search and the other filters as they are
  const chip = (attr, k, lab, on, n) => `<button type="button" class="lchip${on ? " on" : n ? "" : " none"}" ${attr}="${esc(k)}" aria-pressed="${on}">${esc(lab)} <span class="lcn">${n}</span></button>`;
  const other = { opened: "unopened", unopened: "opened" };
  const filt = (mats.length > 1 ? mats.map((m) => chip("data-lmat", m, m, listFilter.mat.includes(m), found.filter((r) => r.mat === m && inFlag(r)).length)).join("") + `<i class="lcsep" aria-hidden="true"></i>` : "") +
    flags.map(([k, lab]) => chip("data-lflag", k, L(lab), listFilter.flags.includes(k), found.filter((r) => inMat(r) && inFlag(r, [...listFilter.flags.filter((x) => x !== other[k] && x !== k), k])).length)).join("") +
    (listFilter.mat.length || listFilter.flags.length ? `<button type="button" class="lchip clear" data-lclear>${L("All")}</button>` : "");
  const when = (v) => (parseDay(v) ? fmtDay(parseDay(v)) : "–");
  // the frame stays, so the search keeps its cursor and the row of filters its place; only what is inside is drawn anew
  const box = $("#spoollist");
  if (!$("#listq")) {
    box.innerHTML = `<div class="ltools"><input id="listq" type="search" autocomplete="off" enterkeyhint="search" placeholder="${esc(L("Search"))}" aria-label="${esc(L("Search the list"))}">
      <span class="lsort"><select id="listsort" class="stsel" aria-label="${esc(L("Sort"))}"></select><button type="button" id="listdir"></button></span><div class="lfilter" role="group" aria-label="${esc(L("Filter"))}"></div></div>
      <div class="lhead"></div><ul class="lrows"></ul>`;
    $("#listq").value = listQ;
    $("#listq").oninput = () => { listQ = $("#listq").value; drawSpoolList(); markSel(); };
    $("#listsort").onchange = () => sortBy($("#listsort").value);
    $("#listdir").onclick = () => sortBy(listSort);
    box.querySelector(".lfilter").addEventListener("scroll", (e) => chipFade(e.target), { passive: true });
    if (window.ResizeObserver) new ResizeObserver(() => chipFade(box.querySelector(".lfilter"))).observe(box.querySelector(".lfilter"));
  }
  function sortBy(k) {
    if (k === listSort) listDesc = !listDesc; else { listSort = k; listDesc = k === "date"; }   // dates: newest first
    setPref("listSort", listSort); setPref("listDesc", listDesc ? "1" : "0"); drawSpoolList(); markSel();
  }
  const dirText = L(listDesc ? "Descending" : "Ascending"), arr = `<svg class="ldir${listDesc ? " down" : ""}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5"/><path d="m6 11 6-6 6 6"/></svg>`;
  patchHtml($("#listsort"), LIST_SORTS.map(([k, lab]) => `<option value="${k}">${esc(L(lab))}</option>`).join("")); $("#listsort").value = listSort;
  $("#listdir").innerHTML = arr; $("#listdir").title = dirText; $("#listdir").setAttribute("aria-label", `${L("Sort")}: ${dirText}`);
  const lf = box.querySelector(".lfilter"), at = lf.scrollLeft;
  patchHtml(lf, filt); lf.scrollLeft = at; chipFade(lf);
  // wide: the column heads sort, a second click turns the order around
  const head = (k, lab, cls = "") => `<button type="button" class="${cls}${k === listSort ? " on" : ""}" data-lsort="${k}" aria-pressed="${k === listSort}" title="${esc(k === listSort ? dirText : L("Sort"))}">${k === "color" ? `<i class="lwheel"></i><span class="lhid">${esc(lab)}</span>` : `<span>${esc(lab)}</span>`}${k === listSort ? arr : ""}</button>`;
  patchHtml(box.querySelector(".lhead"), head("color", L("Color"), "lhc") + head("name", L("Spool")) + head("mat", L("Material")) + head("date", T("received")) + head("opened", L("Opened")) + head("price", L("Price"), "lprice") + head("place", L("Place")) + head("rest", L("Remaining")));
  const quiet = (t) => `<span class="sub">${esc(t)}</span>`;
  const rest = (sp, pct, g) => pct == null ? quiet(L("unknown"))
    // a new spool: a pale bar from end to end; an opened one is strong and always leaves a small gap, also at 99 %
    : `<span class="bar ${pct === 100 ? "rnew" : remainCls(pct)}"><i style="width:${pct}%"></i></span><span class="lpct${pct === 100 ? " sub" : ""}">${pct} %</span>${g != null ? `<span class="sub lgr">${fmtW(g)}</span>` : ""}`;
  patchHtml(box.querySelector(".lrows"), rows.map(({ sp, pct, g, place, day, mat, price }) => {
    const bits = [esc(sp.bambu_no ?? ""), sp.is_refill ? esc(T("refill")) : "", sp.status === "in_use" ? esc(T("in_use")) : "",
      contOf(sp) ? `<span class="lcont">${contIco(contOf(sp))}${esc(contName(contOf(sp)))}</span>` : ""].filter(Boolean).join(" · ");
    const xs = listSort === "date" && parseDay(day) ? fmtDay(parseDay(day)) : listSort === "opened" && sp.opened_at ? L("opened {0}", when(sp.opened_at)) : listSort === "price" && price != null ? money(price) : "";
    return `<li class="lrow${sp.is_refill ? " refill" : ""}" data-spool="${sp.id}" data-lslot="${esc(sp.slot_id ?? "")}">${sw(sp)}<span class="lname"><span class="lnm"><b>${esc(sp.line)}</b> ${esc(cname(sp))}</span><span class="sub">${bits}${xs ? `<span class="lxs">${bits ? " · " : ""}${esc(xs)}</span>` : ""}</span></span><span class="lx lmat">${esc(mat)}</span><span class="lx ldate">${when(day)}</span><span class="lx lopen">${
      sp.dried_at ? `<span title="${esc(L("Dried"))}">♨ ${when(sp.dried_at)}</span>` : sp.opened_at ? when(sp.opened_at) : `<span class="sub" title="${esc(T("notOpened"))}">–</span>`}</span><span class="lx lprice">${price != null ? esc(money(price)) : "–"}</span><span class="lplace">${esc(place)}</span><span class="lrest"${pct == null ? ` title="${esc(L("remaining unknown"))}"` : ""}>${rest(sp, pct, g)}</span></li>`;
  }).join("") || `<li class="sub lempty">${L(all.length ? "No spool matches the filter." : "No spools in stock.")}</li>`);
  const saveFilter = () => { setPref("listFilter", JSON.stringify(listFilter)); drawSpoolList(); markSel(); };
  const flip = (arr, k) => (arr.includes(k) ? arr.filter((x) => x !== k) : [...arr, k]);
  box.onclick = (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.lsort) sortBy(b.dataset.lsort);
    else if (b.dataset.lmat) { listFilter.mat = flip(listFilter.mat, b.dataset.lmat); saveFilter(); }
    else if (b.dataset.lflag) { const k = b.dataset.lflag; listFilter.flags = flip(listFilter.flags, k).filter((x) => x !== other[k]); saveFilter(); }   // opened and unopened exclude each other
    else if ("lclear" in b.dataset) { listFilter = { mat: [], flags: [] }; saveFilter(); }
  };
  if (panel?.kind === "spool") $("#spoollist").querySelector(`[data-spool="${panel.spool.id}"]`)?.classList.add("hl");
  markUnscanned();
}
document.addEventListener("click", (e) => {
  const h = e.target.closest("#storage .cabfold"); if (!h || e.target.closest("button, a, .climchip")) return;
  const k = h.dataset.fold; if (!k) return;
  cabClosed.has(k) ? cabClosed.delete(k) : cabClosed.add(k);
  setPref("cabClosed", JSON.stringify([...cabClosed])); drawStorage();
});

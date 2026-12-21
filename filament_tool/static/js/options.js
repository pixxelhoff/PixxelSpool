// Options: categories, search, opening a section
// ------------------------------------------------------------ options: categories, search, collapsible sections
// Simple 24px stroke icons (drawn for PixxelSpool), used in the options navigation and section titles.
const ICONS = {
  phone: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>',
  box: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
  printer: '<rect x="3.5" y="3" width="17" height="18" rx="2.5"/><rect x="6.5" y="6" width="11" height="10" rx="1"/><path d="M10.5 6v2.2l1.5 1.3 1.5-1.3V6"/><path d="M8.5 14h7"/><path d="M7.5 18.5h3"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  server: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
  plus: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
  tag: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="8" cy="8" r="1.5"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
  check: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 13l2 2 4-4"/>',
  spool: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/>',
  nfc: '<path d="M6 8a6 6 0 0 0 0 8M9.5 10a2.5 2.5 0 0 0 0 4M18 8a6 6 0 0 1 0 8M14.5 10a2.5 2.5 0 0 1 0 4"/>',
  home: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>',
  layout: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M12 9v12"/>',
  alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  drop: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  video: '<rect x="2.5" y="6" width="13" height="12" rx="3"/><path d="M15.5 10.6l4.3-2.6c.7-.4 1.5 0 1.5.8v6.4c0 .8-.8 1.2-1.5.8l-4.3-2.6"/>',
  film: '<rect x="3" y="4.5" width="18" height="15" rx="3.5"/><path d="M10 8.800v6.400l5.200-3.200z"/>',
  okay: '<circle cx="12" cy="12" r="9"/><path d="M8 12.4l2.8 2.8L16.2 9.6"/>',
  spark: '<path d="M11 3.5l1.9 5.6 5.6 1.9-5.6 1.9L11 18.5l-1.9-5.6L3.5 11l5.6-1.9z"/><path d="M18.5 16v4.5M16.2 18.2h4.6"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  save: '<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v5h7V3M8 21v-7h8v7"/>',
  cloud: '<path d="M7 18a5 5 0 1 1 1-9.9A6 6 0 0 1 19 10a4 4 0 0 1-1 8z"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14-5L4 8M4 4v4h4M4 13a8 8 0 0 0 14 5l2-2M20 20v-4h-4"/>',
  file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
  power: '<path d="M12 3v9"/><path d="M6.5 7a8 8 0 1 0 11 0"/>',
  pixxelscale: '<circle cx="12" cy="9.2" r="7.2"/><circle cx="12" cy="9.2" r="2.3"/><path d="M10.3 16.3v2.5m3.4-2.5v2.5m-3.4-.2c-2.7.2-4.8.8-4.8 1.5 0 .9 2.9 1.6 6.5 1.6s6.5-.7 6.5-1.6c0-.7-2.1-1.3-4.8-1.5"/>',
  pixelclock: '<rect x="2.5" y="6" width="19" height="10.5" rx="2.6"/><path d="M6.5 20h11M6.6 9.5v3.6M10 9.5v3.6M14 9.5v3.6M17.4 9.5v3.6M12 10.3h.01M12 12.5h.01"/>',
  scale: '<path d="M12 4v16M5 20h14M4 8h16"/><path d="m4 8-2 6a3 3 0 0 0 4 0zM20 8l-2 6a3 3 0 0 0 4 0z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>',
  code: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M14 5l-4 14"/>',
  wrench: '<path d="M14.6 6.6a1 1 0 0 0 0 1.4l1.4 1.4a1 1 0 0 0 1.4 0l3.4-3.4a5.6 5.6 0 0 1-7.4 7.4l-6.5 6.5a2 2 0 0 1-2.8-2.8l6.5-6.5a5.6 5.6 0 0 1 7.4-7.4z"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  bug: '<rect x="7" y="7" width="10" height="13" rx="5"/><path d="M12 7V4M9 4l1 3M15 4l-1 3M3 12h4M17 12h4M4 18l3-2M20 18l-3-2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  bulb: '<path d="M9 18h6M10 21h4"/><path d="M8.5 15c-1.6-1.2-2.5-3-2.5-5a6 6 0 0 1 12 0c0 2-.9 3.8-2.5 5z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  upload: '<path d="M12 15V4M8 8l4-4 4 4"/><path d="M4 15v5h16v-5"/>',
  cash: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6 12h.01M18 12h.01"/>',
  truck: '<path d="M2 6h12v10H2z"/><path d="M14 9h4l3 3.5V16h-7"/><circle cx="6" cy="17.5" r="2"/><circle cx="17" cy="17.5" r="2"/>',
  scan: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><path d="M7 12h10"/>',
  shelf: '<path d="M4 3v18M20 3v18M4 11h16M4 20h16"/><circle cx="9" cy="8" r="2.2"/><circle cx="15" cy="8" r="2.2"/><circle cx="12" cy="17" r="2.2"/>',
  contrast: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" stroke="none"/>',
  heat: '<path d="M7 20c-2-3 2-5 0-8s2-5 0-8M12 20c-2-3 2-5 0-8s2-5 0-8M17 20c-2-3 2-5 0-8s2-5 0-8"/>',
  nas: '<rect x="4" y="3" width="16" height="12" rx="2"/><path d="M8 7h8M8 11h3M12 15v3M5 21h14M12 18v3"/>',
  terminal: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9 3 3-3 3M12 15h5"/>',
  download: '<path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5M12 14.5v2.5"/>',
  heart: '<path d="M12 20s-7.5-4.6-9.2-9.4A4.9 4.9 0 0 1 12 6.3a4.9 4.9 0 0 1 9.2 4.3C19.5 15.4 12 20 12 20z"/>',
  cup: '<path d="M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M17 10.5h1.5a2.5 2.5 0 0 1 0 5H17M8 3.5v2.5M12 3.5v2.5"/>',
  store: '<path d="M3 10 12 4l9 6"/><path d="M5 9.5V20h14V9.5"/><path d="M9 20v-5h6v5"/>',
};
const icon = (k) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[k] || ICONS.info}</svg>`;
const TOOL_ICONS = {
  manualtool: "plus", spoolmantool: "download", brandtool: "tag", batchtool: "scan", audittool: "check", spoolstool: "spool",
  prnopts: "printer", arcopts: "film", lanopts: "sliders", vpopts: "upload", remotetool: "globe", pushtool: "bell",
  layouttool: "grid", intool: "scan", ordertidy: "list", contstool: "box", airtool: "drop", drytool: "heat", msgsec: "printer", pushkinds: "sliders",
  unittool: "scale", movetool: "layers", updopts: "sliders", spacetool: "box", warntool: "spool", viewtool: "contrast", todaytool: "eye", scantool: "scan", langtool: "globe", helptool: "info",
  backuptool: "save", offsitetool: "nas", authtool: "lock", updatetool: "download", logtool: "terminal", systool: "power", resettool: "trash",
  abouttool: "heart", softtool: "layers", legaltool: "file", usedtool: "trash",
};
$("#donatebtn")?.addEventListener("click", () => showDonate(false));
document.querySelectorAll("#tools [data-ico], #shop [data-ico]").forEach((el) => { if (el.classList.contains("ico")) el.innerHTML = icon(el.dataset.ico); });
document.querySelectorAll("#tools .optcat > .tool").forEach((tool) => {
  const h = tool.querySelector(":scope > h3");
  if (!h || tool.parentElement.querySelectorAll(":scope > .tool").length === 1) return;   // alone in its category: always open
  if (tool.classList.contains("nofold")) {   // always open, but with the same icon in the title
    h.classList.add("otitlerow");
    const t = document.createElement("span"); t.className = "otitle";
    while (h.firstChild) t.append(h.firstChild);
    h.append(t); h.insertAdjacentHTML("afterbegin", `<span class="oico">${icon(TOOL_ICONS[tool.id])}</span>`);
    if (h.dataset.t) { t.dataset.t = h.dataset.t; delete h.dataset.t; }
    const help = tool.querySelector(":scope > .cornerq"); if (help) h.append(help);
    return;
  }
  const body = document.createElement("div"); body.className = "foldbody";
  while (h.nextSibling) body.append(h.nextSibling);
  tool.append(body);
  tool.classList.add("foldbox", "optfold");
  h.classList.add("fold");
  const title = document.createElement("span"); title.className = "otitle";
  while (h.firstChild) title.append(h.firstChild);
  h.insertAdjacentHTML("afterbegin", `<span class="oico">${icon(TOOL_ICONS[tool.id])}</span>`);
  h.append(title);
  h.insertAdjacentHTML("beforeend", `<span class="sub foldsum"></span><span class="chev">›</span>`);
  // a "?" of the section sits in its header next to the chevron: there it stays put while the content folds
  const help = body.querySelector(":scope > .cornerq"); if (help) h.lastElementChild.before(help);
  // keep data-t on the title so translation still applies
  if (h.dataset.t) { title.dataset.t = h.dataset.t; delete h.dataset.t; }
  h.onclick = () => { const on = !tool.classList.contains("open"); foldTo(tool, on);
    if (on && tool.id === "logtool") loadLogs();
    if (on && tool.id === "usedtool") loadUsedUp();
    if (on && tool.id === "softtool") loadSoft();
    if (on && tool.id === "systool") loadSystem(); };
});
let optCat = "stock";
function drawOptNav() {
  $("#optnav").innerHTML = [...document.querySelectorAll("#tools .optcat")].map((c) =>
    `<button data-cat="${c.dataset.cat}" class="${c.dataset.cat === optCat ? "on" : ""}">${icon(c.dataset.ico)}<span>${esc(c.querySelector("h2").textContent)}</span></button>`).join("");
  $("#optnav").querySelectorAll("button").forEach((b) => (b.onclick = () => { optCat = b.dataset.cat; $("#optq").value = ""; filterOpts(); window.scrollTo(0, 0); }));
}
// Search: matches section titles, descriptions, labels and button texts across all categories.
function filterOpts() {
  const q = $("#optq").value.trim().toLowerCase();
  document.body.classList.toggle("optsearching", !!q);
  let hits = 0;
  document.querySelectorAll("#tools .optcat").forEach((c) => {
    let any = false;
    c.querySelectorAll(":scope > .tool").forEach((t) => {
      const hit = !t.classList.contains("hostoff") && (!q || (t.id === "softtool" ? t.querySelector("h3") : t).textContent.replaceAll("\u00ad", "").toLowerCase().includes(q) || [...t.querySelectorAll("[placeholder]")].some((i) => i.placeholder.toLowerCase().includes(q)));
      t.hidden = !hit; any = any || hit; if (hit && q) hits++;
    });
    c.hidden = q ? !any : c.dataset.cat !== optCat;
  });
  const more = optElse(q);
  $("#optnone").hidden = !q || hits + more > 0;
  // a single hit opens right away
  if (q && hits === 1 && !more) document.querySelector("#tools .optcat:not([hidden]) > .tool:not([hidden])")?.classList.add("open");
  $("#optnav").querySelectorAll("button").forEach((b) => b.classList.toggle("on", !q && b.dataset.cat === optCat));
  // phones: keep the active chip visible in the scrolling row
  chipInView($("#optnav"));
  if (optCat === "system" && !q) loadSysCards();
}
$("#optq").oninput = filterOpts;
$("#optq").onkeydown = (e) => { if (e.key === "Escape") { $("#optq").value = ""; filterOpts(); } };
// entering Options: every section starts collapsed, search cleared
function resetOpts() {
  document.querySelectorAll("#tools .tool.optfold").forEach((t) => t.classList.remove("open"));
  $("#optq").value = ""; drawOptNav(); filterOpts();
}
// a window of the options or of the page "Shopping" (.optwin), with a row of chips when it has several parts (.wintab)
function winTab(w, tab) {
  const ts = [...w.querySelectorAll(".wintab")]; if (!ts.length) return;
  tab = tab && ts.includes(tab) ? tab : ts[0];
  let bar = w.querySelector(".wintabs");
  if (!bar) { bar = Object.assign(document.createElement("div"), { className: "seg-chips wintabs" }); bar.setAttribute("role", "radiogroup"); ts[0].before(bar); }
  bar.innerHTML = ts.map((t) => `<button type="button" role="radio" aria-checked="${t === tab}" class="${t === tab ? "on" : ""}" data-wt="${t.id}">${esc(L(t.dataset.tab))}</button>`).join("");
  bar.querySelectorAll("[data-wt]").forEach((b) => (b.onclick = () => { if (b.classList.contains("on")) return; winTab(w, document.getElementById(b.dataset.wt)); fadeView(document.getElementById(b.dataset.wt)); }));
  ts.forEach((t) => (t.hidden = t !== tab));
  setTimeout(() => chipInView(bar), 60);      // a narrow phone: the chosen tab comes into view
}
function openWin(w, t = w, title = "") {
  const shop = ["shopset", "credwin"].includes(w.id), home = shop ? "shop" : "tools";
  if (view !== home) showView(home);
  if (!shop) { optCat = w.closest(".optcat")?.dataset.cat || optCat; $("#optq").value = ""; drawOptNav(); filterOpts(); }
  if (w.id === "spacetool") loadCache();
  if (w.id === "manualtool") drawMan();
  if (w.id === "readertool") findWreaders($("#wrAuto"), { quiet: true });
  winTab(w, t.closest(".wintab"));
  openListDlg(w.id, title);
  if (t !== w && !t.matches(".wintab")) requestAnimationFrame(() => t.scrollIntoView({ block: "center" }));
}
// what the search of the options finds in those windows and on the page "Shopping": a row each, it opens there
const OPT_ELSE = [["bambutool", "printer"], ["readertool", "nfc"], ["hatool", "home"], ["haouttool", "home"], ["ordertool", "truck"], ["shopping", "list"], ["suptool", "store"], ["parttool", "box"], ["manualtool", "plus"], ["backuptool", "save"], ["authtool", "lock"], ["remotetool", "globe"], ["spacetool", "box"], ["ordset", "sliders"], ["mintool", "alert"], ["pricetool", "cash"], ["bulktool", "cash"], ["credwin", "tag"]];
function optElse(q) {
  const box = $("#optelse"), name = (t) => t.dataset.tab ? L(t.dataset.tab) : t.dataset.shpage || t.id === "shopping" ? document.querySelector(`#shoptabs [data-shp="${t.dataset.shpage || "list"}"]`)?.firstChild.textContent : t.querySelector("h3")?.textContent || "";
  const hits = !q ? [] : OPT_ELSE.filter(([id]) => { const t = document.getElementById(id); return !t.classList.contains("hostoff") && (name(t) + " " + t.textContent + " " + (t.closest(".optwin")?.querySelector("h3").textContent || "")).toLowerCase().includes(q) || [...t.querySelectorAll("[placeholder]")].some((i) => i.placeholder.toLowerCase().includes(q)); });
  box.hidden = !hits.length;
  setHtml(box, hits.map(([id, ico]) => { const t = document.getElementById(id), shop = !!t.closest("#shop") || ["shopset", "credwin"].includes(t.closest(".optwin")?.id), w = t.closest(".optwin");
    return `<button type="button" class="optgo" data-optgo="${id}"><span class="oico">${icon(ico)}</span><span class="grow"><b>${esc(name(t))}</b><small class="sub">${esc(shop ? L("Shopping") : t.classList.contains("wintab") ? w.querySelector("h3").textContent : t.closest(".optcat")?.querySelector("h2").textContent || "")}</small></span>${CHEV}</button>`; }).join(""));
  return hits.length;
}
document.addEventListener("click", (e) => { const b = e.target.closest("[data-optgo]"); if (b) openOpt(b.dataset.optgo); });
// jump to one section (e.g. from a notification): its category, opened and scrolled into view
function openOpt(id) {
  const t = document.getElementById(id);
  if (!t) return;
  const pg = t.closest("[data-shpage]"); if (pg) return shopGo(pg.dataset.shpage);
  const w = t.closest(".optwin"); if (w) return openWin(w, t);
  showView("tools");
  optCat = t.closest(".optcat")?.dataset.cat || optCat; drawOptNav(); filterOpts();
  (t.closest(".tool") || t).classList.add("open"); t.scrollIntoView({ block: "start" });      // also a part of a section, e.g. the network backup
  if (id === "logtool") loadLogs();
  if (id === "systool") loadSystem();
  if (id === "vpopt") openVp();       // the notice "add the certificate again": the steps
}
resetOpts();


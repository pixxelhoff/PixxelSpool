// ------------------------------------------------------------ "Find models": bookmarks to model sites
// Only bookmarks: no connection to the sites (MakerWorld's terms forbid automated access, Printables has no API for
// others). A small button above the tiles of the print page opens a menu; the first time a window explains how a model
// from there gets to PixxelSpool, and the first "i" in the menu shows it again, the second says why there is no direct connection.
// modelSitesHelp() and modelSitesWhy() are the texts of those windows, so they can sit elsewhere later (2.0: the window "Find models" next to the slicer).
const MODEL_SITES = [{ id: "makerworld", name: "MakerWorld", by: "Bambu Lab", url: "https://makerworld.com/" },
  { id: "printables", name: "Printables", by: "Prusa", url: "https://www.printables.com/" }];
const modelSitesHelp = () => `<p>${esc(L("The sites open in a window of their own. This is how a model gets to PixxelSpool:"))}</p><ol class="mwsteps">
    <li>${esc(L("Open the model in Bambu Studio: on MakerWorld with “Open in Bambu Studio”, on Printables download it first and open the file."))}</li>
    <li>${esc(L("Slice it in Bambu Studio and send it to your printer: PixxelSpool takes the print into the print archive, with filament and costs. Or send it to the virtual printer: then it goes into the print queue."))}</li>
    <li>${esc(L("Without Bambu Studio: download the sliced file and add it to the print queue with “Add print file”."))}</li></ol>`;
const EXT_ICO = '<svg class="extico" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';
const modelSitesWhy = () => [L("MakerWorld forbids automated access to the site in its terms of use. Neither MakerWorld nor Printables has an official interface."),
  L("Programs that load models directly anyway use rebuilt access and mostly your Bambu account. That can be blocked at any time."),
  L("So PixxelSpool sticks to links: allowed, without an account and without a cloud. Once printed, every model still ends up in the print archive.")].map((t) => `<p>${esc(t)}</p>`).join("");
function drawModelSites() {
  const box = $("#printbar"); if (!box || box.firstChild) return;
  setHtml(box, `<span class="moremenu qfind"><button type="button" class="small morebtn findbtn" aria-haspopup="menu">${icon("search")}${esc(L("Find models"))}</button><div class="menu" role="menu" hidden>${MODEL_SITES.map((m) =>
    `<a class="btn site" role="menuitem" href="${m.url}" target="_blank" rel="noopener" data-site="${m.id}">${icon("globe")}<span class="grow"><b>${esc(m.name)}</b><small>${esc(L("Opens in a new window"))}</small></span>${EXT_ICO}</a>`).join("")}
    <button type="button" role="menuitem" class="sitehelp" data-sitehelp="how">${icon("info")}<span>${esc(L("How a model gets to PixxelSpool"))}</span></button>
    <button type="button" role="menuitem" class="sitehelp" data-sitehelp="why">${icon("info")}<span>${esc(L("Why not directly in PixxelSpool?"))}</span></button></div></span>`);
}
// first: the window, then the site (the browser lets a window open only right after a click, which "OK" is)
async function modelSitesInfo(m) {
  const ok = await ask(modelSitesHelp(), { block: true, html: true, title: L("Find models"), ok: m ? L("To {0}", m.name) : L("OK"), noCancel: !m });
  if (!m) return setPref("modelSitesSeen", "1");
  if (!ok) return;
  setPref("modelSitesSeen", "1");
  window.open(m.url, "_blank", "noopener");
}
document.addEventListener("click", (e) => {
  const h = e.target.closest?.("#printbar [data-sitehelp]");
  if (h?.dataset.sitehelp === "why") return ask(modelSitesWhy(), { block: true, title: L("Why not directly in PixxelSpool?"), noCancel: true });
  if (h) return modelSitesInfo(null);
  const a = e.target.closest?.("#printbar [data-site]");
  if (a && !pref("modelSitesSeen")) { e.preventDefault(); modelSitesInfo(MODEL_SITES.find((m) => m.id === a.dataset.site)); }
});

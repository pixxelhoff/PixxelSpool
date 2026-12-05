# Changelog – PixxelSpool

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versions follow [SemVer](https://semver.org/)
(MAJOR.MINOR.PATCH: MAJOR = rework with data migration, MINOR = new feature, PATCH = bug fix).
Pre-releases are tagged `-alpha.N`, `-beta.N` and `-rc.N`; they are only offered to installations that already
run a pre-release. The Raspberry Pi, the Windows app and the Mac app share one version number. Fixes for the apps only
get the current version plus `-patch.N` (e.g. 1.0.0-patch.1); the Pi does not offer those.

The German changelog is [CHANGELOG.de.md](CHANGELOG.de.md).

## [1.1.0-beta.4] – 2026-12-05

Import from Spoolman (experimental) and polish.

**Note: new features are on hold.** Until PixxelSpool runs in Home Assistant, only bug fixes will be added, no new features. Next up is a Home Assistant app: PixxelSpool runs directly on your HA server and opens in the sidebar. After that comes an integration via HACS, with entities for stock, colors running low and deliveries. For the HA app, the wireless reader will be the recommended reader. Please keep reporting bugs as usual, they will be fixed.

### Added
- **Import from Spoolman (experimental):** Options › Storage › Import from Spoolman. Reads your spools from a running Spoolman (address) or from its JSON/CSV export – nothing is changed in Spoolman. A preview shows the matching catalog color for each Bambu Lab spool and an own color for other brands; only what you confirm is taken over, after a backup. Imported spools are recognized on a second import. So far only tested with sample data – feedback welcome.

### Fixed
- Options and the left column: while scrolling they stay below the header instead of sliding under it (on screens where the header has two rows).
- Setup assistant: tapping Next twice quickly no longer stacks several confirmation questions.
- Statistics: “Stock by material” shows a short note instead of an empty card when nothing is in stock yet.
- Currency: the symbol is cleaned up more strictly when saved; “EUR” becomes €.

## [1.1.0-beta.3] – 2026-12-05

Your own currency, deliveries straight into the reserve, an option for less motion, PixxelSpool on the iPhone home screen, smoother scrolling and a lot of polish.

### Added
- **PixxelSpool on the iPhone:** after the setup a QR code and three steps show how to put PixxelSpool on the home screen of an iPhone (with a hint for Android). Without remote access it says that the address only works in your home network. You find it again under Options › Help.
- **Delivery scan into the reserve:** a newly scanned spool can go straight to the reserve (**To reserve** next to **Store here**, also in the delivery bar). Turn on **All into the reserve** in the delivery bar and every spool you scan for that delivery goes there. Idea: @mohoel.
- **Reduce motion** (Options › Appearance, per device): no animations, transitions, moving glass or hopping logo. It is always on when your system asks for reduced motion.
- **Currency:** choose €, $, £, CHF or any symbol, on the last page of the setup wizard and under Options › Language and format. The prices of the Bambu Lab shop are euros: with another currency they are not shown or used, only your own prices count.

### Changed
- Phone: the search no longer takes a row of its own. It rests as a round magnifier next to the bell and opens over the header when you tap it (the × closes it again), so the header is one row shorter.
- Shopping list: colors that are out of stock move to the end of the list, and a row glides smoothly to its new place when its state changes. Once nothing is left on it (for example after recording an order), its window closes by itself.
- Running orders are easier to read: a state label (ordered, shipped, arrived) next to the title, the spools grouped by line as small tiles with the price once per line, the parcel with carrier and tracking number in one line, and one scan button when a single parcel holds everything. Shop, refill, state and quantity still come with “Edit”.
- After the setup: the tour of the screen comes first, the questions about spools the AMS found come after it.
- Setup wizard: the light/dark switch is only shown on the welcome page.
- The classic detail view is gone: spools, colors and prints always open in the new design (the switch in Options › Appearance is removed).
- The animated tour in the setup wizard has the new look: a glass stage with the colour glow of the design film, lit spools and tiles, glass controls. Its texts follow the app: spools coming back from the AMS need no scan, the catalog is called Colors, Color from picture has its own chapter under Print, and reserves can be a compartment in the cabinet. Spools are sorted in the way PixxelSpool really does it: by line and in color order instead of all over the place.
- Storage setup in the new look: a small sketch of each storage (one tile per slot, occupied ones in the colour of their spool), +/− steppers, buttons instead of drop-downs where there are only two choices, the switches as a list with a short explanation and the slot codes as chips.
- Mac: the disk image opens a small, tidy window with a background picture; drag PixxelSpool onto Applications to install it.
- NFC reader: the status line names the reader only, without the port it is plugged into.
- Storage help (the “?” at Set up storage) has the new look: glass cards with the examples, and the spools stand side by side as they do on a rod or in a compartment.
- History is more compact: one card per day, one line per entry, and several columns on a wide screen.
- Storage and Colors: the tiles move a little while you scroll, they grow in as they come into view.
- Slot codes in English and Spanish: new installations use **RE** for reserves (RE-S1) and **B**/**F** (English) or **T**/**D** (Spanish) for the back and front row, instead of the German Ü, H and V. Existing installations keep their codes; in English or Spanish they are offered the switch once (together with the currency), and each letter can be picked on its own any time under Options › Set up storage (e.g. R instead of Ü for the reserve). Spools and history move along, printed labels then need reprinting.

### Fixed
- Smoother scrolling, especially on 120 Hz displays (ProMotion): the colour wash behind the page no longer has to be repainted on every scroll step, cards that scroll along no longer blur their background in every frame, and the switches are no longer measured again in every frame.
- Printer list (setup wizard and Options › Printer): your own printer picture stays inside its frame instead of sticking out at the bottom, and the printer step shows a printer icon.
- Switches that are drawn anew right after a tap (delivery bar, storage editor, remote access and others) slide over instead of jumping. The delivery scan bar slides in when it opens and out when it closes.
- Setup wizard, storage step: you can add reserves there now, and no reserve is created that you did not add.
- Storage preview: a large storage scrolls with the mouse wheel or trackpad again, also over the slots.

## [1.1.0-beta.1] – 2026-12-05

A new look: Liquid Glass all over the app, a new detail view for spools, colors and prints.

### Added
- New design in Liquid Glass: cards, menus and windows of glass, a glass tab bar on phones that gets smaller while you scroll.
- New detail view for spools, colors and prints: a head with the most important facts, tiles for stock, remaining filament, usage and cost, and the rest as a list. The classic view stays available in Options › App › Detail view.
- Spool card: tap a date to switch all dates between the date and "… days ago".
- Print card: the printer's picture in the head; amounts, project, rename and remove in one place. Recent prints in the statistics open it.
- Colors view: shopping list and running orders as two buttons, each opens a window.
- Print page: Plan a project, Check 3MF and Color from picture as buttons, each opens a window; without a print job a small status tile.
- A short film about the new design: offered once after this update, any time in Options › App.
- New loading screen.
- Options › App: "Show how long a color lasts" can be turned off.

### Changed
- Folds open and close smoothly: the content fades in and out; the ••• menus and the status and bell menus spring out of their button.
- Printer card: opened in the new design with the camera always shown, folded as tiles.
- Storage: "Today" as glass chips with icons (on phones one list); larger heads for storage, reserve and history; reserve shelves and the history (per day) as grouped lists.
- Questions as a glass alert.
- The spool card glides in and out (on phones up from the bottom and back down).
- Statistics: the time range as a segmented control in one row.
- Options: switches instead of On/Off pairs, hints under the names; Options › App in three cards; a long label no longer pushes its value to the next line; "Add spool manually" in rows.
- Color card: "+N to the shopping list" counts spools already ordered.

### Fixed
- Camera: uneven frame times from the printer no longer stop the picture every few seconds.
- Dialogs and popups: the page behind no longer scrolls (mouse wheel, color zoom, setup wizard, phone menu).
- Windows close with Escape after a redraw; a switch shows the stored value again after a failed save.
- Phones: "Add spool manually" labels sit next to their fields again; no side scrollbar.
- Options: the first section no longer jumps down when it opens.
- Status: no extra line below the storage bar.
- Phones: the list view has "View" again, to switch back to the grid.

## [1.1.0-beta.2] – 2026-12-05

Security and bug fixes. Installations with automatic security updates get it by themselves.

### Security
- Several security improvements. Updating is recommended.
- Without an app password PixxelSpool now only opens under local addresses (its IP address, `pixxelspool.local`, Tailscale and the like). If you open it under your own domain, set an app password (Options › System); in Docker you can also add the name to `PIXXELSPOOL_HOSTS`.
- Tip: set a password (Options › System) when other people use your network or you use remote access.

### Changed
- A new address for the printer, Home Assistant or the network backup asks for its access code, token or password again.
- New, more modern sounds for a read spool, errors and notes; a note now sounds clearly different from a scan.
- The statistics tabs, the period, the catalog filter and the options list are glass switches now: the selection glides over like a drop of glass, as in the tab bar.

### Fixed
- ••• and View menus: a script error stopped their animation and could leave a menu open; they spring open and close again.
- Opening the app no longer beeps for warnings that were already there (filament running low, humidity too high); the note still shows.
- Storage: slots with a spool in the AMS took over the look of the AMS card (large padding, glass), and on phones the number wrapped.
- Phones: the AMS badge in a slot covered the color name; it is now a small dot.
- Requests with missing or wrong fields get a clear error instead of "Internal Server Error".

## [1.0.0-beta.18] – 2026-12-04

Reserves as entries of their own, a room note when ordering and a calmer status.

### Added
- Reserves are entries of their own: a reserve belongs to a storage (e.g. an extra compartment in the cabinet) or has its own place (e.g. a box in the basement). On update, the reserve areas of a storage become reserves of their own; slot codes and spools stay, a backup is made first. A one-time dialog asks where each reserve belongs.
- Ordering: when the free slots in the storage are not enough for the new colors, a note says so. Turn it off with "Don't show again" or in Options › Shopping.
- Status: ordered colors that still need a slot show hatched in the storage bar.
- Today: pending firmware updates of wireless readers.

### Changed
- Options › Set up storage: the storage card is laid out anew (a "Structure" section, switches for dry zone and "Show the lower part on the right"), and each reserve has a card of its own.
- Status dot: one ready reader is enough for green; a reader in standby turns it amber instead of red.
- AMS: a thick line below the Track Switch, as between AMS units.
- One-time notes all have the same "Don't show again" checkbox.
- Wording made consistent (German): USB reader and NFC wireless reader, the states "ready", "standby" and "disconnected", "slot", "Bambu tag", "notifications", "delete" only for good.

### Fixed
- Phones: a swipe in the open menu moved the page behind it.
- A wireless reader without a battery but with a sleep time (e.g. on a power supply with a wake button) showed as "offline" instead of standby.

## [1.0.0-beta.17] – 2026-12-04

Small update for the wireless reader page.

### Changed
- Options › NFC reader: "Open reader page", "Rename" and "Remove" are in a ••• menu per reader; the sleep field is only as wide as its text.
- "Update over Wi-Fi" shows what is happening: ordered, installing (with its start time), then "Firmware updated to v…" or "The update did not arrive" with a "Try again" button.

### Fixed
- "Update over Wi-Fi" right after a new version: the new reader firmware is published a few minutes later, and a reader ordered before that only installed its old firmware again. PixxelSpool now waits until the new firmware is published and says so.

## [1.0.0-beta.16] – 2026-12-04

Fifteenth bundled release: two rows per storage level, reserves without a storage, volume discount, room air, a phone layout in iOS style and wireless reader firmware 0.5.3.

### Added
- **Front and back row per level** (#177): set "Rows per level" to 2 in the storage editor. Back slots get an H (e.g. S-1-3H). New spools go to the front first, to the back only when the front is full. Above the storage you switch between Front, Back and Both. The spool card says which spool stands in front, and back slots get their own labels.
- **Reserves without a storage:** Options › Set up storage › "+ Reserve without storage", e.g. a box in the basement, with its own code and dry zone. Spare spools go to the reserve of their storage first, then to one of these. A storage can now have no reserve at all.
- **Volume discount:** Options › Shopping › Volume discount, with your own steps. All discounted spools count together, lines may be mixed; the lines with volume discount in the Bambu Lab store are ticked. The order dialog suggests the discounted prices, the shopping list shows how many spools are missing for the next step.
- **Refill RRP:** every line has the RRP with spool and the refill RRP (Bambu Lab store, 12/2026); the line info shows both.
- **Orders without filament** (nozzles, build plates …) in Options › Shopping, for the credits balance and the spending.
- **Filament check at print start:** a note shows up once when a Bambu filament does not suit the nozzle (0.2 mm, hardened steel), the enclosure or the AMS (AMS, AMS HT, AMS lite). AMS slots show a warning sign, and the 3MF check and the projects check the lines against the printer too. Can be switched off in Options › Printer.
- **Room air** (#175): CO₂, fine dust, air quality, temperature and humidity of the printer room from Home Assistant, not tied to a storage. Above the limit, a hint under "Today" says to air the room. Air quality in green, yellow or red.
- **Own printer picture** (#169): tap the printer picture in Options › Printer to use your own photo.
- **Today bar:** filament used and prints made today, humidity too high, and more hints (volume discount, unused spools, room air …). Each one can be switched on or off in Options › App.
- Storage: on wide screens the part below the divider can stand beside the upper part (per storage).
- Set up storage: a preview button shows the grid as the overview will show it.
- Wireless reader (firmware 0.5.3): a sound when it is switched on and one when it is connected to PixxelSpool and ready to scan (also after waking up or when the Wi-Fi comes back).

### Changed
- **Phone layout in iOS style:** a tab bar at the bottom (Storage, Printer, Print, Colors, More) instead of the menu button; the status under "More" is always open. Front/Back/Both and Grid/List in one "View" menu, catalog filters as switches, options as one grouped list with one search field, the spool card with its main actions and a ••• menu.
- **Scan delivery:** a scanned spool of the parcel is marked at once. The bar shows its color and the proposed slot with "Store here" and "Other slot". Each tile shows where the spool went (› L-2-01); a tap shows the slot in the storage.
- Running orders keep the arrived spools, ticked and with their slot, until the whole order is in.
- Earned Bambu Lab credits are added 14 days after the order arrived (pending until then), as Bambu Lab does it. When an order uses credits, a note explains once how they lower the price of each spool.
- German texts: the same terms everywhere and about 70 long hints shortened.
- Bambu lines only sold as 0.5 kg spools start with 500 g.

### Fixed
- **Wireless reader firmware 0.5.3:** after a loose contact at the NFC module (PN532) the reader stayed silent but still showed "ready". It now finds the module again without a restart, and PixxelSpool shows "NFC module not found" while it is missing. Update in Options › NFC reader › "Update over Wi-Fi".
- iPhone: tapping a field or turning the phone no longer leaves the page zoomed in, so the tab bar and the header stay in place. For this, pinch zoom is off on the iPhone.
- Phone: nothing makes the page wider than the screen any more; dialogs taller than the screen (e.g. editing a parcel) scroll; a swipe on a spool card or a dialog no longer moves the page behind it.
- Touch screens with two columns (iPhone Duo unfolded, iPad): the left column (printer, AMS, climate) no longer scrolls on its own; it moves with the page and stops once its end is in view, and its top no longer hides behind the header.

### Removed
- The unused endpoints `/api/lines` and `/api/lines/all`.

## [1.0.0-beta.15] – 2026-12-03

Fourteenth bundled release: the color catalog now matches the current Bambu Lab store, plus fixes.

### Added
- **Color catalog checked against the Bambu Lab store (12/2026):** every color and every line was compared by hand with the German Bambu Lab store, with the current color names, which colors are sold only as a refill or only with a spool, the RRP and the notes of every line. Thanks to the many hours of work that went into this list, the catalog now shows what you can really buy.
  - Colors sold only as a refill or only with a spool have a small spool icon; the color card says so, with the date of the check.
  - New **i** button per line: RRP, features and notes (diameter, AMS, nozzle, enclosure, drying) in the same order and wording for every line; important notes in red.
  - Colors and lines no longer in the store are marked as no longer available.
- Shopping list: colors sold only as a refill are always bought as refills, colors sold only with a spool have no refill button.

### Changed
- Color catalog sorted by material: PLA, PETG, ABS/ASA, TPU, engineering filaments, supports.
- Storage: the "Sort" button moved to the end of the Today bar; in sort mode, reserve spools can be dragged too.
- Labels page: shorter texts, "black only" before "color strip".

### Fixed
- Statistics › Costs: the price chart was drawn far too large on wide screens.
- Color from picture: on tall pictures the point landed beside the tap.
- Printer view: the divider above "External spools" was curved at the sides.

## [1.0.0-beta.14] – 2026-12-02

Thirteenth bundled release: one labels page for slots, spools and colors with a quick preview, a tidier layout, and fixes.

### Added
- **Storage slot labels with all options:** label printer or A4 sheet, landscape or portrait, black only and PDF, like spool and color labels; single slots can be picked from a list.
- Options › Printer › "Finished prints": how long a finished print stays in the printer card.
- Printer card (H2C): which hotend sits on each nozzle and which rack slot it came from.
- Storage › Today: number of prints made today.

### Changed
- **Labels page:** a preview of one label, "Generate labels" makes all of them; much smaller QR codes, so the page stays quick on a Raspberry Pi.
- **Layout:** all views have the same width; the color catalog is tidied up.
- Remaining amounts in grams instead of percent (spool card, project planner); statistics show the usage of the last 30 days.

### Fixed
- Printer card (H2C): standard hotends were shown as "High Flow".
- Statistics › Costs: shipping of an order still counted after its spools were removed from it.
- Several small display fixes (move mode, reserve, external spools, climate chart, spool card, date format).

## [1.0.0-beta.13] – 2026-12-01

Twelfth bundled release: labels as a PDF for label printer apps and upright labels, the Filament Track Switch and AMS power supplies in the AMS window.

### Added
- **Labels as a PDF** for label printers that only print from their own app (e.g. Niimbot): "Open as PDF" or "Download PDF" on the labels page for spools and colors. One page per label in exactly the label size; on the iPhone share it from Safari to the printer's app. Suggested by mohoel, the PDF part follows his pull request.
- **Upright labels:** spool and color labels can be printed in portrait, with the QR code on top and the text below.
- **Filament Track Switch** (H2 series): the AMS window shows which slot is in each input of the switch and which nozzle it feeds.
- AMS window: a ⚡ shows an AMS that runs on its own power supply.
- "Move" from the reserve onto a storage slot while that color already has a place there: the same dialog as in sort mode ("Put it here", "Swap", "Cancel") instead of an error.

### Fixed
- H2 series: the AMS window marked the wrong slot as active, and spools used in a print could be booked on the wrong slot, when the printer reports slots with their unit number (with a Filament Track Switch). The AMS units are also listed in order again (AMS 1 before AMS 2).
- Spool labels: a line that is too long is no longer squeezed and cut off; the text gets smaller until everything fits.

## [1.0.0-beta.12] – 2026-12-01

Eleventh bundled release: wireless reader firmware 0.5.1 with updates over Wi-Fi, a clearer status, labels per color and better spool labels.

### Added
- **Wireless reader: update over Wi-Fi.** Options › NFC reader › "Update over Wi-Fi": the reader fetches the new firmware itself and restarts. Needs firmware 0.5.1, which has to be installed once more over the USB cable ("Install reader firmware").
- **Labels per color.** Labels › "Colors": one label per color instead of per spool, for samples or a box. Every color of the catalog can be picked, also ones without a spool.
- Labels: choose where the QR code leads: the spool, the color in PixxelSpool (stock, spools, shopping list) or the shop page.
- Moving a spool from the reserve into the storage while that color already has a place there: a dialog offers "Put it here" (the other spool goes to the reserve), "Swap" or "Cancel", instead of an error after "Apply".

### Changed
- Status menu: the reader on a cable and the wireless readers each have their own line. A wireless reader that sleeps shows "asleep" with an orange dot instead of "Reader disconnected" in red; with only wireless readers there is no red "No reader" line.
- Wireless reader firmware 0.5.1: the reader reports right before it goes to sleep (PixxelSpool shows "asleep" at once) and when the charger is plugged in or pulled (the ⚡ goes away within seconds).
- Spool labels: the colour name is the biggest line, the other lines follow its size; the colour dot is a bit smaller. The AMS position is no longer printed, only the storage slot.
- Installer page: shorter text for the USB power supply.

## [1.0.0-beta.11] – 2026-12-01

Tenth bundled release: fixes and polish after the beta.10 tests.

### Added
- Spool labels: an optional coloured strip, like on the slot labels.

### Changed
- Spool labels: "Filament left" and "Drying" removed (a label stays on for a long time, those values change). The colour name has the same size on every label; a long name may take two lines. "Black only" keeps the logo in the QR code, in black. A switch that does not apply in black only (colour dot) shows as off.
- The external holders in the printer card fold away. They are open by default only when a spool is assigned.
- Options › Printer: "Printer messages" and "Camera" each have their own section; clearer text for notes without a description.
- Running orders: every order is a box of its own, more space under the buttons, no shop link any more. Spools in a parcel show "Shipped" as their status.
- Wireless reader without a battery: "on a power supply" instead of "on a USB cable" (app and installer page; the installer lists a USB power supply).

### Fixed
- A wireless reader that was unplugged or went to sleep still showed "online" (and "charging") until something else changed. After about 75 seconds it now shows "asleep" (with a battery) or "offline" (without).
- Label preview in a narrow window: texts were shortened more than needed.

## [1.0.0-beta.10] – 2026-12-01

Ninth bundled release: labels for spools, clearer printer messages and a configurator for the wireless reader.

### Added
- **Spool labels:** labels to stick on your spools, for a label printer or an A4 sheet. Print one from the spool's view (**Print label**) or pick several under Options › Set up storage › Print labels › Spools (with "Select all"). Choose the content: material, brand, colour name and dot, article number, hex code, storage and slot, filament left, received date, price, drying, QR code. The QR code opens the spool in PixxelSpool. Sizes 62×40, 62×29, 50×30, 40×30 mm or your own; "Black only" for thermal printers. Idea: @mohoel (#3).
- **Wireless reader:** the battery shows in the reader display at the top and in Options › NFC reader. While the reader sleeps, the last known value is shown greyed out.
- **Wireless reader:** "Open reader page" in Options › NFC reader links to the reader's own page.
- **Wireless reader:** the sleep time can also be set on the reader's own page ("Sleep after"); the newer change counts. Needs reader firmware 0.5.0.
- **Wireless reader:** a XIAO without a battery (on a USB cable) is supported: switch "Battery fitted" off on the reader's page.
- **Installer page:** a few questions (Bluetooth proxy, battery, on/off switch, board, buzzer) show only the parts, wiring and firmware you need. Texts rewritten in German and English; it now says where name, sleep time and removal are set.
- Parcel dialog: "Select all" / "Select none" for the spools in a parcel.
- Option to show printer codes without a description (off by default).

### Changed
- Running orders are easier to read with several orders: newest first, only the newest is open, slim rows (count, colour, price). Shop, refill, status and quantity appear after **Edit**. The heading shows how much has shipped and how many parcels.
- Printer messages: codes Bambu Lab has no description for and that are only notes (often about the network) are no longer shown as a message, like on the printer itself. The "message" badge takes the colour of the worst message. Codes without a description name the part of the printer they belong to.
- External spools: "no spool assigned" instead of "not in use", plus the material set on the printer. "Assign spool" works on every external holder, also without a material set. The holder is only highlighted while a print runs.
- Labels in the Home Screen app on the iPhone: only "Copy link" (open it in Safari to print); "Open in Safari" did not work there.
- Reader firmware 0.5.0: install it again with "Install reader firmware".

### Fixed
- The installer page told Safari and Firefox users in English to use Firefox, which cannot install the reader either. It now says clearly (in red) to use Chrome or Edge on a computer.

## [1.0.0-beta.9] – 2026-11-30

Eighth bundled release: the wireless reader, tidied up and easier to set up.

### Added
- **Wireless reader:** choose per reader when it goes to sleep (after 5, 10, 30 or 60 minutes, or never). Boards without a battery (ESP32 DevKitC) never sleep and show no battery values.
- **Wireless reader:** "Today" warns when a reader's battery is low (20 % or less).
- **Wireless reader:** PixxelSpool says when a newer reader firmware is available.
- **Wireless reader with Bluetooth proxy (β):** a firmware variant for the ESP32 DevKitC that also forwards Bluetooth devices to Home Assistant (ESPHome Bluetooth proxy). Its own button on the installer page.
- Installer page in the PixxelSpool look, in German and English, with parts lists and wiring diagrams for both boards. "Parts and wiring" in Options › NFC reader opens it.
- The reader's own page shows whether it is paired with PixxelSpool.

### Changed
- Options › NFC reader is sorted anew: the reader on a cable at the top with the reader type always visible, the wireless readers in their own part at the bottom. Pairing shows the code, the steps and the addresses clearly.
- The reader display at the top also shows a wireless reader when a reader on a cable is ready.
- Reader firmware 0.4.0: install it again with "Install reader firmware" to get the new sleep setting and the status on the reader's page.

### Fixed
- A PN532 on I2C showed "untested" in Options › NFC reader.
- Options › NFC reader showed the reader name twice and the addresses without a separator.

## [1.0.0-beta.8] – 2026-11-30

Seventh bundled release. New: the wireless NFC reader as an experimental feature (β).

### Added
- **Wireless NFC reader (β, experimental):** a reader you build yourself from an ESP32 and a PN532 module that reads spools and sends them over Wi-Fi, next to a reader on a cable. Tested with a Seeed XIAO ESP32-C3 on a battery and an ESP32 DevKitC on a USB cable. Options › NFC reader › Wireless readers: pair with a 6-digit code, see online state, battery and charging, rename, remove.
- Firmware for the reader (ESPHome) in `firmware/esphome-reader`. "Install reader firmware" opens a web installer (Chrome or Edge) that flashes the reader and sets up its Wi-Fi over the USB cable.

### Changed
- Options › NFC reader: the Waveshare PN532 HAT is no longer listed (it did not pass our test), the PN532 module V3 is marked as tested.

### Fixed
- Labels in the iPhone Home Screen app: "Print" did nothing, because iOS does not allow printing there. The page now says so and offers "Open in Safari" (with your label settings) and "Copy link".

## [1.0.0-beta.7] – 2026-11-28

Sixth bundled release. Mostly new: orders, from the shopping list to the running order to scanning the delivery. Statistics and options are also easier to find your way around.

### Added
- **Orders:** record an order with prices, shipping and Bambu Lab credits. Running orders have their own card, with parcels and tracking numbers. "Scan delivery" ticks off the new spools and takes over price and refill. "Order again" puts an old order back on the list.
- **Shopping list:** every entry has a status (noted, in cart, ordered, out of stock) and a refill switch. A spool balance shows whether your empty spools are enough for the refills. "+N" puts what is missing for the minimum stock on the list. The list can be shared as text.
- **Colors** (formerly "Catalog"): tiles are coloured by status and show the minimum stock; filters for status, material and search; a new color card.
- **Statistics:** tabs Overview, Usage, Costs and Prints with a freely selectable time range; new "Spending" card and running orders in the overview.
- **Report a problem** by e-mail, also for wrong catalog data.

### Changed
- Options are sorted anew: Storage, Shopping, Alerts, Devices, App, System and About.
- "Today" also shows spools on the way and spools the AMS reports as empty.
- 9 PETG Matte colors that are not sold in the shop are hidden.
- "Color from image" moved to the Print tab.

### Fixed
- Print check: "then slot …" with AMS filament backup never applied.
- Sorting the storage: moving a spool there and back counted as a change.
- Shopping list: clicking "Shop" sometimes did nothing.
- A spool the AMS reports as empty was suggested to be put back instead of checked out.

## [1.0.0-beta.6] – 2026-11-26

Fifth bundled release with bug fixes.

### Fixed
- AMS HT: the unit was shown as "AMS 129 · Slot 1" and always as empty, even with a spool loaded. It is now called "AMS HT 1", its spool is recognised, and prints from it are matched to the right slot.
- Check 3MF: the "Shop" link often did nothing because live updates from the printer redrew the result; opened sections no longer close by themselves either. "Shop" is now a small button.
- Labels (Safari): an open print dialog could freeze the PixxelSpool tab in the background. Labels now open in the same tab with a "‹ PixxelSpool" link back.

## [1.0.0-beta.5] – 2026-11-26

Fourth bundled release with security fixes. Installations with automatic security updates get it by themselves.

### Security
- Several security improvements to the web interface, backup restore and sign-in. Updating is recommended.
- Tip: set a password (Options › System) when other people use your network or you use remote access.

### Fixed
- Labels: Safari printed everything slightly too large, so the last row spilled onto an extra page.
- Labels: choosing the `.local` address for the QR code did nothing in some browsers; behind Tailscale the address was wrong.
- Labels: "1 page" and "1 label" instead of "1 pages" and "1 labels".
- Print check: with AMS filament backup, a slot running low no longer shows "tight" and a spare from storage when the same spool sits in another AMS slot; it shows "then Slot 4" instead.
- Check 3MF: cancelling a new file keeps the previous result.
- Power-loss notice: the time is shown in the local format (e.g. 26.11. 10:44).
- Mac app: opens in your default browser; only with Chrome or Edge as default it gets its own window.
- Plan a project: the search field has its magnifier icon like the other search fields.
- "Dried" on a spool that no longer exists gives a clear message instead of a server error.

### Changed
- Loading screen: "xx" and thread in PixxelSpool pink, the round logo in the middle of the spool.

## [1.0.0-beta.4] – 2026-11-25

Third bundled release, plus a Docker version.

### Fixed
- Labels: Safari no longer cuts off rows at the page break. A hint explains how to turn off Safari's page header and footer.
- Labels without a QR code: the text now fills the label instead of shrinking to a tiny size.
- Labels: the info line above the sheet is translated.
- Check 3MF: large models (e.g. 50 MB) are read much faster and with a fraction of the memory. If a device still has too little memory, a clear message says so instead of crashing.
- Raspberry Pi without a clock chip: pulling the power plug is now detected reliably and shows the power-loss notice on the next start.

### Changed
- Check 3MF: the result is redesigned. A summary on top (weight, cost, colours in storage), one clear row per filament, and the explanation of the estimate folded away.

### Added
- Docker: PixxelSpool runs as a container (amd64 and arm64). See the README section "Docker".
- Labels: choose which address the QR code opens, including the `.local` name that keeps working when the router hands out a new IP address.
- Check 3MF: progress bar for upload and analysis, with a Cancel button.
- README: Waveshare PN532 HAT and PN532 V3 tested, with switch and jumper settings; Raspberry Pi 4 and 5 tested.

## [1.0.0-beta.3] – 2026-11-25

Second bundled release: everything reported on beta.2.

### Fixed
- A restart (e.g. after an update) no longer books the printer's last finished print a second time.
- If the print file can't be read from the printer, a notice says so and the print is marked, also after a restart.
- A spool on the external holder shows "External spool" (translated) instead of "in AMS: External spool".
- Catalog: the note on colours Bambu Lab no longer sells now reads "no longer available" and no longer runs into the next tile. The switch to show them moved from Options › Appearance into the catalog filters ("Show colors no longer available").
- No visible scrollbars; scrolling works as before.
- Check 3MF: the note now says to export the sliced plate (.gcode.3mf) from Bambu Studio for exact values.

### Changed
- Sorting storage by dragging was too easy to trigger by accident: it now only works after "Sort", and changes are only planned until "Apply".
- New loading screen: a spool winding up in Bambu colours instead of grey placeholder tiles.

### Added
- Recent prints: amounts of a print whose file couldn't be read can be added by hand or taken from the exported .gcode.3mf.
- Shopping list: choose how many spools of a color you want (− / +). The entry stays until that many new spools were added.
- Prices per delivery: mark a delivery as refills. The price history shows spools and refills as two lines; free spools (0) are left out.

## [1.0.0-beta.2] – 2026-11-25

First bundled release of the beta: all fixes reported since beta.1, plus a few small additions that make reporting
bugs and checking prints easier.

### Fixed
- External spool holder: "Assign spool" (β) now also works there; usage and cost of prints from the external holder are booked to the spool.
- Printers without AMS: the external spool is shown, print checks and statistics work.
- AMS spool without a Bambu chip and without a material set on the printer no longer counts as empty and can be assigned.
- External holders are named by their ID (254/255); grams from the print file go to the right holder.
- Audit: spools that were taken out (e.g. on the external holder) no longer count as "not found".
- Scanning a Bambu spool no longer attaches its tag to a same-coloured spool assigned to the AMS by hand.
- Storage tile: a spool on the external holder shows "Ext." instead of "AMS".
- Prices are always shown with two decimals (9 → 9.00 €), also right after typing them.
- Catalog: colours Bambu Lab no longer sells (PETG Basic 30404, 30504, 30701, 30702) no longer count as missing. They are hidden; Options › Appearance can show them with the note "no longer sold" and without a shop link.
- Catalog: PLA Basic Gradient and PLA Silk Multi-Color are their own lines instead of being listed under PLA Basic / PLA Silk. Prices and weights are taken over.
- List view on a PC: the left column (AMS, climate) scrolls on its own, so it no longer ends up below a long storage list.
- An opened spool no longer shows the Refill switch. When a refill shows up in the AMS, PixxelSpool now always asks whether an empty spool was used.
- Prints with free spools (0 €) show 0.00 € instead of "–"; prints recorded before a price was entered get their cost once the price exists.
- Check 3MF: sliced files no longer show "0 objects".
- Check 3MF: a colour that only exists as a hex code (e.g. #9C7149) shows the closest Bambu colour, with a note that it is only close.
- Check 3MF: painted, unsliced files show all painted filaments with their share, not only the base colour.
- Updates: releases marked "Security" are offered even when "Offer pre-releases" is Off.

### Added
- Check 3MF: cost of the print per filament and in total, from your stock price, the line price or, if neither exists, the price in the file (marked as an estimate). Clearer overview with Bambu colour names and amounts.
- Recent prints: a click shows usage and cost per filament. Prints can get a project name; Statistics shows a "Projects" card.
- Statistics: price history per line.
- Raspberry Pi: a notice after the power was cut without shutting down.
- Search: an X clears and closes the search. "/" opens it, arrow keys and Enter pick a result.
- "Empty" no longer asks first; an "Undo" button appears instead.
- "Today" bar on the start page; placeholders while the page loads.
- Spool details and the shopping list show roughly how long a colour lasts at your usage.
- Options › Backup: export spools and prints as CSV.
- Drag and drop in the AMS view: drop a spool on a free slot to move it, on an occupied slot to swap.
- Options › About and Log: "Report a bug" opens a GitHub issue with version, platform and device filled in. The log export starts with these facts (without tokens, passwords or access codes).

## [1.0.0-beta.1] – 2026-11-19

### First beta
- First beta of **PixxelSpool by pixxelhoff**: storage management for 3D filament (Bambu Lab) with NFC reader, printer and AMS connection, Home Assistant, backups, password and passkeys, remote access via Tailscale. Raspberry Pi, Windows app and Mac app share this version.
- From now on only bug fixes are collected and released in bundles; no new features before the final 1.0.0.
- Options › System › Updates: "Offer pre-releases" has the steps **Off**, **Beta** and **Alpha**.
- Developed privately before this; the earlier public versions were `1.0.0-alpha.1` to `1.0.0-alpha.97`.

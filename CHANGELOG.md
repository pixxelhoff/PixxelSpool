# Changelog – PixxelSpool

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versions follow [SemVer](https://semver.org/)
(MAJOR.MINOR.PATCH: MAJOR = rework with data migration, MINOR = new feature, PATCH = bug fix).
Pre-releases are tagged `-alpha.N`, `-beta.N` and `-rc.N`; they are only offered to installations that already
run a pre-release or turn them on in the options. The Raspberry Pi, the Windows app and the Mac app share one version number. Fixes for the apps only
get the current version plus `-patch.N` (e.g. 1.0.0-patch.1); the Pi does not offer those.

The German changelog is [CHANGELOG.de.md](CHANGELOG.de.md).

## [1.4.1-beta.2] – 2026-12-21

**A small follow-up to 1.4.1-beta.1: messages on the iPhone, flow dynamics, videos and the window with what's new.**

### Changed
- **Timelapses and print recordings** are apart now: under Jobs › Prints you see the timelapses first, the much larger recordings have a list of their own.
- **Large videos** (recordings, and timelapses over 80 MB) are only fetched from the printer when you tap “Load”, with their size on the button. Close the window, and the download stops.
- **The card of a print** opens its timelapse first, also when the print failed. The recording is a line of its own below, with its size.
- **The window “Control”** is tidied up: on a computer both columns are used, the print options are on the right, the calibration is on the left. On the phone the texts have more room.
- **Pixel clock:** while a print is paused, its progress is not shown. The clock says “PAUSE” once and shows it again when the print goes on.
- **What's new** closes with the × at the top right, which stays in sight while you scroll.

### Fixed
- **Push through Home Assistant on the iPhone:** messages about prints started at the printer, or with a long file name, did not arrive (paused, finished, failed).
- **Flow dynamics:** the K value of a spool is remembered and given back in the AMS slot. In 1.4.1-beta.1 only choosing it by hand worked.
- **What's new:** “Open” on the pages about print options, skipping objects and flow dynamics led to an almost empty page on a computer. Now it opens the printer card, for the print options right in the window “Control”.
- **All changes:** the list scrolls with the window and no longer gets stuck at its end.
- **What's new on a phone:** the button “Open” is visible without scrolling.

## [1.4.1-beta.1] – 2026-12-21

**This is the beta of 1.4.1: more control over your printer, a pixel clock and new films.** New are **print options and calibration**, **skipping objects**
during a print, **print recordings**, a **pixel clock with AWTRIX NG** and a window when the **PixxelScale** has weighed a spool. The films in the
setup assistant and for the storage are made from scratch. Your spools, storages and settings stay.

### Added
- **Pixel clock with AWTRIX NG** (TC001 and TC002): it shows scanned spools with their slot, the weight on the PixxelScale, finished prints, notices, the print progress and the climate of the room, between its own apps. AWTRIX NG and all its apps stay on the clock. PixxelSpool finds it in your network, like the readers and the scale. In the window “NFC reader” you add it and choose what it shows, for how long and whether it makes a sound. AWTRIX NG is a project of its own by Blueforcer. Inspired by the TC002 of flotomation.
- **Print options and calibration:** the window “Control” now has the AI detections with their sensitivity, the build plate check, sounds and the detection of tangles and clumps, whatever your printer offers. You can also start a calibration there.
- **Skip objects** while a print runs: tap them on the picture of the build plate or choose them in the list, the rest goes on. The print needs at least two objects and “Label objects” switched on in the slicer.
- **Print recordings** of the X1 and H2 series are next to the timelapses under Jobs › Prints. The parts of a print are one card, and a failed print opens its recording. The recording can be switched on and off in the window “Control”.
- **Flow dynamics (K value):** choose one of the printer's profiles for each AMS slot. The spool remembers it and gets it back the next time it goes into the AMS. For printers with one nozzle.
- **Camera picture in the push message:** messages about a print through Home Assistant show what the camera sees, for example when a print is paused or has failed.
- **One sensor for each spool** in Home Assistant with what is left. It is off at first, you switch it on under Options › Entities in Home Assistant. It needs version 0.6.0 of the integration.
- **PixxelScale: a window when a spool was weighed**, with what is left, the difference and “Undo”. If a spool is clearly heavier than in your stock, PixxelSpool asks first. For each scale you choose whether the weight is taken automatically, whether the window opens and from how many grams it asks.
- **Find models:** a small menu on the page Jobs opens MakerWorld or Printables and explains how a model gets to PixxelSpool.
- **Software and data used:** Options › About lists every project PixxelSpool builds on, with purpose, license and link. The license texts are there, too.

### Changed
- **New films** in the setup assistant and for the storage: shorter, with the real interface, the reader and the PixxelScale neo. In the light look the sun shines outside the window, in the dark one the moon.
- **The window “NFC reader”** is tidied up: your devices, building it yourself and the USB reader are clearly apart. On the phone the window of a single reader is easy to read.
- **The final version of the PixxelScale neo** is on [MakerWorld](https://makerworld.com/en/models/3860877). The build page has more tips for the cables, the cover and the clips.
- **PixxelScale at the holder of a printer:** as long as the filament is loaded, the printer pulls on the spool (up to 25 g), so the weight does not count. A minute after unloading, your stock takes it again.
- **Setting up the scale:** clearer words, and you see when the weight is still settling.
- **Messages of your printers** are calmer cards, a small × hides them.
- **Virtual printer:** a short note for the setup instead of a warning.
- **Fewer packages:** PixxelSpool needs ten fewer packages from others. Passkeys now need Python 3.11 or newer (Raspberry Pi OS Bookworm); the Home Assistant app, Docker, Windows and Mac bring it along.

### Fixed
- **Timelapses at 4× speed** run smoothly in Safari and on the iPhone.
- **Push messages in Home Assistant:** a tap opens what the message is about, for example the queue or the spool, not only the start page.
- **After a cancelled print** the printer card no longer shows an error. Real errors stay.
- **Loading filament by hand** (external spool): the printer's requests, such as looking whether filament comes out of the nozzle, are no longer errors. There is one note in the bell, it goes by itself, and a push only comes when a print waits for it.
- **Starting a print:** if a message is still open on the printer, PixxelSpool says so instead of only that the start was refused.
- **PixxelScale** no longer beeps at every turn of the spool while printing.
- **NFC readers and PixxelScale** try up to three times to recognize a tag. For this, update the firmware: reader 0.5.6, PixxelScale neo 0.9.3.
- **Home Assistant:** the key of the integration can only pause, resume and cancel a print and set its speed, no longer send other commands to the printer.
- **App password:** the list of NFC readers and scales (names and addresses) could be read without signing in. Only with a special request from the home network, changing anything was not possible.

## [1.4.0-beta.1] – 2026-12-20

**This is the beta of 1.4, our biggest update so far, with a security update.** New are the **PixxelScale neo**, the scale to
build yourself, **cards for Home Assistant**, **picture-in-picture** for the camera, **electricity per print** and everything around
**orders and invoices**, now with its own page **Shopping**. Printer card, jobs, colors and storage are tidied up. Everything from the 1.3.1 alpha is included.
Your spools, storages and settings stay; PixxelSpool makes a backup by itself before the update.

### Security
- **Crafted files** (3MF, PDF, backups) can no longer bring the app down; code inside someone else's backup is not run.
- **Sign-in:** large requests without a sign-in are refused, the lock after wrong passwords can no longer be bypassed with changing IPv6 addresses, and signing out also ends open live connections.
- **Passkeys** belong to the device: a backup no longer brings in foreign or deleted passkeys.
- **Factory reset** also deletes the pairing keys of Home Assistant and the data of the virtual printer.
- **Virtual printer:** connections and log entries are limited.

### Added
- **PixxelScale neo (beta):** the spool holder to build yourself that reads the spool and weighs it. As the external spool of your printer, PixxelSpool knows which spool hangs there and shows live what is left. Setting it up (zero, calibrate) goes step by step in the app, and when weighing a spool you take over its weight with one tap. You choose the accuracy for each scale (1, 5 or 10 g). Parts, wiring and firmware are on the build page of the readers. It comes as a table stand and for the wall, the print files are on [MakerWorld](https://makerworld.com/en/@pixxelhoff); the holder for the H2 series is still to come, more Bambu Lab printers follow bit by bit. Still a beta: parts, housing and firmware can change.
- **Pairing readers and the scale without typing:** PixxelSpool finds new devices in your network by itself, one click on “Pair” is enough.
- **New device page:** readers and the PixxelScale have a clear page of their own in five languages, with plain messages when pairing goes wrong and a test for the buzzer (reader firmware 0.5.5).
- **Cards for Home Assistant:** printers, AMS, your storage as a shelf of colors and what to buy on your dashboard, all together or each on its own. Plus small ones: Mini, Next print with a start button, Find a spool, Nearly empty and Usage. In the PixxelSpool look, the Bubble style or the colors of your theme. There is also a sensor “Spools in storage” with every spool as a list. Options › Home Assistant shows how to add them. Idea and first version: @mohoel, thank you!
- **Picture-in-picture** for the camera (computer and tablet): start it with the PiP button in the camera picture. It stays in front on every page of PixxelSpool; position and size are up to you and saved per device.
- **Watch timelapses:** Jobs › Prints › Timelapses shows the videos on the SD cards and USB sticks of your printers, with the name and date of the print. A click fetches the video and plays it, with speed, full screen, zoom (mouse wheel or two fingers) and download. In the card of a print its timelapse starts right on the picture. You can delete a video there too: after asking, it is gone on the printer as well.
- **Statistics redesigned:** tiles switch the chart between filament, prints, electricity and costs, a tap on a month shows its value and its prints. The most used filaments now follow the chosen period and printer.
- **Choose your accent color:** under Options › App you pick your own color instead of blue, one of seven or any from the color wheel. Buttons, charts and everything selected follow it, in light and in dark mode. The color and light/dark now apply to all your devices.
- **Electricity per print:** if the printer is on a measuring plug in Home Assistant, choose its meter there and enter your price per kWh. Every print then shows what it used and what that cost, and the statistics show the sum per month and project (thanks @mohoel for the idea).
- **Empty spools:** when the printer reports that a spool ran out during a print, PixxelSpool offers it for checking out with one tap and splits the print between the old and the new spool, also when the AMS switches by itself. After three empty spools of a line it counts weighed and hand-assigned spools with the amount that was really printed.
- **Invoice import:** attach a Bambu Lab invoice (PDF) to an order, use it while recording one, or create a past order from it. Shipping, credits and gifts are shared out, and every spool gets its real price. The PDF stays with the order; if you like, the bell reminds you of missing invoices. An invoice that is already there is recognized.
- **Purchases from other shops** with spools, other items, shipping and receipt. PixxelSpool fills in what it recognizes on the receipt; any other receipt can be kept all the same.
- **Suppliers** with website, usual carrier and note, plus their purchases and total.
- **All orders in one window** with filters and a search by number, date, color, item or amount.
- **Parcels:** split an order or a color over several parcels; this works for orders without filament, too, with a tracking link and "Arrived".
- **Complaints** with reason, ticket number, status and refund.
- **Spare parts and accessories:** stock, minimum, price and lifetime. Mounted parts count print hours, and the bell tells you when one is due.
- **Monthly budget** with a bar and a notice shortly before the limit.
- **Receipts of a year** as a ZIP with a table.
- **Credits:** paste the history from the Bambu Lab store and compare your balance; store credit (gift card, referral) is a field of its own.
- **Cancelled prints and skipped objects** are noticed, and PixxelSpool asks whether you want to weigh what is left or check the amounts.
- **Hide printer messages:** a message that hangs although it is settled can be hidden on the printer's card. If the printer reports it again, it shows up again.
- **Message 0500_0300_0001_000A** (“System state is abnormal, restore factory settings”): PixxelSpool now opens a window with the tip to restart the printer first.
- **Switch off single printer messages:** Options › Alerts shows the last 10 messages of your printers and how often each came in 7 days. Switch off the ones you do not need, for example the open door, and on again whenever you like.
- **Glass effect in switches** can be turned off (Options › App › Motion and effects, per device): the highlight then glides over without the drop of glass.
- **Without a reader:** the card “Place a spool on the reader” has a button “Add manually”.

### Changed
- **Shopping has its own page:** orders, shopping list, suppliers and spare parts in one place, on top what is on its way, the monthly budget and your credits. Prices, minimum stock and volume discount are behind the settings button there.
- **Devices and connections** rebuilt: one card per printer, reader and scale with its status, and a click opens everything about this device. Home Assistant is one entry now.
- **Starting a print:** slots with another material than in the print file are locked, because temperatures and speeds are fixed in the file. Other colors and kinds of the same material still work.
- **Changing the page:** the new page fades in very softly.
- **Printer card** tidied up: pause, cancel, speed and control sit together at the print. The large camera view zooms with the mouse wheel or two fingers, and nothing jumps any more when it opens and closes. The "Control" window shows everything without scrolling on a computer.
- **Print archive and list of prints are one now:** under Jobs › Prints you switch between "History" (every print) and "Files", with one search and printer filter. Every print shows all other prints of the same file below. Statistics keeps the numbers and charts.
- **Multi-color spools for your own brands:** one color, several (up to 8, as a gradient) or the ready "Rainbow". When tidying up they count as "Multi-color".
- **Print archive and statistics in the real color:** if you choose another slot than in the slicer, the picture, the 3D view and the color dots show the color of the spool it was printed from. When printing again you already see it while choosing, and the printer's own screen shows the picture in that color, too.
- **Colors** tidied up: by line or by color tone, lines can be folded, and your own brands are listed too. Every tile shows how much is left, a “+” puts missing colors on the shopping list, and phones show two colors side by side.
- **Storage as a list** tidied up: click a column head to sort, search right in the list, filters with numbers. New spools have a pale bar, so opened ones stand out, and a phone shows many more spools at once.
- **Plan a project, Check 3MF and Color from picture** in the new style: colors as cards, first what is in storage, then what is missing; photo and matches side by side, each filament right next to the color from the photo, and many points stay easy to read. The notes on each filament line (Colors › i) are clearer too.
- **Running orders** are easier to read: each order shows as a bar what has arrived, what is on the way and what is not shipped yet, below it the colors as small tiles by parcel, with “Track parcel”. Prices, invoice and “Edit” are under “Show order”. The window of a parcel is new too: tap the spools and the carrier.
- **Record and edit an order** in the same new window: colors, number, refill, prices, date and shipping.
- **Slots kept free** for ordered colors stay visible in the storage, and the spool goes there when you scan it.
- **Print queue:** prints glide to their new place when you move them, and while you drag one with the mouse the others already make room.
- **Print archive and queue:** rename files; the queue shows sending and starting and names the nozzle when a print does not fit.
- **Projects:** when you name a print you choose its project from a list. It shows the projects of the last 3 months; older ones come up as you type.
- **Laser and cutting jobs** no longer count as prints.
- **Enough filament?** The window “Start print” now tells you before the start when it gets tight, with the slot of a spare spool. If you print with another filament than the file asks for, you see both side by side.
- **Weighed spools:** after weighing, the weight counts instead of the rough reading of the AMS, and PixxelSpool subtracts every print from it. The spool card lets you go back to the AMS reading.
- **Filament check:** near the end of a spool it no longer says “not enough” so quickly, because the AMS only measures roughly there.
- **What's new after an update** as tiles with the highlights; all changes are below them and at any time under Options › About. The old welcome window of 1.2 is gone.
- **The Print page is now called Jobs** and has its own symbol: next to Printer the two were easy to mix up.
- **Options tidied up:** on every page the important things stand open on top, the rest folds out. Storage shows your shelves as pictures, System has cards for backup, password, remote access and disk space. "Printer and devices" is now "Devices and connections".
- **Side menu removed:** on computers and tablets the navigation is always at the top, on phones at the bottom.
- **Home Assistant Marketplace:** the guide for the integration follows the new way since Home Assistant 2026.11, formerly HACS (thanks @mohoel).
- **Options › About:** "Request a feature" next to "Report a bug".

### Fixed
- **Weighing around a print:** if you weigh a spool during or right after a print, change the spool, or PixxelSpool restarts in the middle, what is left is right now. Corrected amounts no longer make up filament either.
- **Prints canceled and started again quickly** are no longer missing from the history, and “Not enough filament” comes for every print, without a false alarm after changing a spool.
- **Print costs** belong to the plate that was printed and follow the price you really paid, even when the invoice comes later.
- **Invoices:** if the number of spools differs from your order, the invoice counts. Printers and accessories on a mixed invoice become an order of their own.
- **Parcels:** spools that had arrived without a parcel are no longer counted in, and a double tap does not create a second parcel.
- **Restoring a backup:** damaged or unsuitable backups are refused with a clear message and your data stays as it is. After that no print shows the picture of another one.
- **Back to an earlier version:** PixxelSpool no longer installs the version you left on its own. What only that version knows is back after the next update.
- **Tidying up** also works when one storage takes several spools per color and another only one, or when you switch “Several spools of one color” off again. It can then be undone, too.
- **Search:** “PLA black” finds all black PLA spools, every word counts for itself.
- **“Select all”** in the storage only selects what the list shows.
- **Unknown tag:** no color is chosen beforehand anymore, the most similar ones come first.
- **Shopping list:** a full spool in use counts as a spare, and the minimum stock of a single color can be set to 0.
- **Warning before a print** also for PET-CF in the AMS, and for PLA Glow and ASA-CF in the AMS lite.
- **Colors:** names in narrow tiles are no longer split in the middle of a word. The filter “Missing” no longer shows colors that are already ordered.
- **Spool runs out during a print:** one notification instead of up to four, with the print and the slot.
- **Deleting notifications:** the list is no longer drawn anew, the others move up smoothly.
- **Jobs in narrow windows:** the four tiles are flat, and the names in the queue have room again.
- **Print history:** with several plates it shows the picture and 3D view of the plate that was printed, also when the printer does not name it (A1). Older prints are corrected where their file is in the archive.
- **Print file uploaded, then cancelled:** the file no longer stays in the archive.
- **Print files in their real color** already while printing, not only afterwards.
- **A spool tapped in “Plan a project”, “Check 3MF” or “Color from picture”:** its card opens in view instead of behind the window.
- **Options › App › Motion and effects:** “Chosen spool pulses” and “Dim the other spools” are kept after a reload.
- **Safari no longer slows down:** when PixxelSpool stayed open in Safari for hours during a print, its memory grew until the page was reloaded. In the camera mode Max, the small picture is now much lighter; the large window still shows every frame at full resolution.
- **Camera in Safari:** after a few visits to the printer page on iPhone, iPad or Mac the app loaded nothing any more, because old camera pictures stayed connected.
- **Keyboard on the iPhone:** the field you type in is no longer behind the keyboard. Numbers are selected when you tap them, and the page behind stays where it was.
- **“Spools to put back” under “Today”** responds: with one spool its card opens, with several the list lights up.
- **Scrolling with the mouse wheel in Safari** now also works in windows while the mouse is over a card, for example in the print history.
- **Virtual printers** show up in Bambu Studio with their name instead of the serial number.
- **Phone:** the printer card and the AMS on the printer page fold with the arrow (thanks @mohoel).
- **Virtual printer:** Bambu Studio also sends when the real printer requires signed commands.
- **Sent from Bambu Studio, but not in the queue:** a message now tells you, for example when the print archive is off.
- **Stock check** no longer stops at a slot whose spool is in the AMS or taken out.
- **“Change amounts” of a print** keeps a spool that is used up by now, and its cost.
- **“PixxelSpool is not reachable” in Safari** although everything was running: a tap after a short break gets through now.
- **Virtual printer:** with several printers, Bambu Studio sometimes showed the serial number instead of the name. The model now comes first ("PS: H2C Queue"), so that it is not cut off.
- **Messages on the phone** use the full width instead of running narrowly over four lines.
- **Tidying up:** undo after clearing the storage restores it at once.
- **Deleted custom colors:** a new color no longer takes over the price and minimum stock of a deleted one.
- **Dutch:** credits and store credit no longer have the same name.
- **Resetting the storage** works again; it stopped as soon as there were measured amounts.
- **Backups:** a broken upload or a full disk no longer leaves half a backup that pushes out a good one. Shutting down from the app keeps backups as long as you set.
- **Printer messages** do not come again after a restart, and each printer reports its own. A new printer no longer takes over the print of a removed one.
- **Assigning a spool** during a print suggests the matching material first.
- **Connection:** after a restart behind a proxy the page updates by itself again.
- **Line infos** are also in French and Dutch.
- **Stock check:** opened anew in the middle of a check, the page knows the spools right away and no longer shows every slot as empty. Unknown spools count in the step for free slots as well.
- **Undoing a rearrangement:** several spools go back to the reserve one by one instead of all being held in the hand.
- **Chamber temperature of the H2 series:** with a chamber target set, the printer card showed a huge number; now it shows both, the temperature and the target.
- **Printer switched off:** its card says why there is no connection instead of only “Error”. Notes of the printer are no longer called errors.
- **Developer mode of the printer** switched on later is noticed with the next connection, without a restart.
- **iPhone held sideways:** single paragraphs no longer appear far too large, and the storage has its full width.
- **Print queue:** a print that fails before it has begun no longer counts as printed, it waits in the queue again.
- **Spool without a chip in the AMS:** assigned by hand, a new spool counts as full right away instead of “unknown” until its first print.
- **Notifications on the phone:** a tap on “Weigh the leftovers” opens that print, with its amounts.

## [1.3.1-alpha.1] – 2026-12-13

**This is the alpha of 1.3.1.** The big new thing: **PixxelSpool in Home Assistant**, with an integration of its own.
Besides that, printing straight from PixxelSpool: a print queue, "Check 3MF" with picture, 3D and cost, and a virtual
printer for Bambu Studio. Your spools, storages and settings stay; PixxelSpool makes a backup by itself before the
update. The beta follows after a week, with the fixes needed by then.

### Highlight: Home Assistant
- **PixxelSpool integration for Home Assistant (from the Marketplace):** printer status, spools, AMS slots, storage and costs as entities, events for your automations. Add it in the Marketplace of Home Assistant with "Add from link" (`https://github.com/pixxelhoff/pixxelspool-hacs`) and pair it with a 6-digit code from Options › Home Assistant; it gets a key of its own. Queue, "Start next print" and printer control only with the advanced control.
- **Options › Home Assistant split up:** "Home Assistant → PixxelSpool" and "PixxelSpool → Home Assistant"; entities can be turned on and off one by one.
- **"Next print" button:** a wireless button from Home Assistant starts the next print of the queue on its printer. Teach it under Options › Printer. Only press it when the build plate is empty.
- **Plug per printer:** assign a plug from Home Assistant to a printer and switch it in the printer card next to the light (thanks @mohoel).

### Added
- **Print queue:** collect print files, choose how many copies and print them one after the other. PixxelSpool tells you which printer a print fits and, when none does, why (model or nozzle); nozzles in the H2C's hotend rack count too. You confirm every start. Printing from the queue needs the advanced control.
- **Check 3MF reworked:** drop a file and see what the print needs: picture or 3D view, usage, cost, print time, what of it is in your storage, printer and nozzle. Straight into the queue with the number of copies. The start view explains what happens with project files (.3mf) and sliced files (.gcode.3mf).
- **Virtual printer (α alpha, not for beginners):** PixxelSpool shows up in Bambu Studio as a printer, one per model of your printers ("PS: Queue"). What you send to it goes into the queue instead of being printed. For this you replace a certificate file in Bambu Studio once; the steps for macOS and Windows are under Options › Printer, and PixxelSpool keeps the original. Easier and without any change: "Check 3MF".
- **New printer models (H3C, P3C):** a one-time note that they have not been tested with PixxelSpool yet, with a button to email us.

### Changed
- **Advanced control and remote access only with an app password.** The setup assistant has a step for it; without a password the bell reminds you (can be dismissed, comes back once after a week).
- **Printing:** tiles at the top, the queue with a note when the advanced control is off; print files up to 150 MB.
- **Nozzle of the print file** in the print dialog, in "Add to queue" and in the queue; older files in the print archive are read once more.
- **Cost estimate** uses the filament price from the slicer when nothing else is known.
- **Guide to the advanced control** in two columns on a computer, with "What it costs" and "back any time".

### Fixed
- **Light and plug:** the text "off" switched on; now only a clear on or off counts.
- **Unknown printer ID** no longer reaches another printer.
- **Uploading print files:** no empty error message any more.

## [1.3.0-beta.1] – 2026-12-13

**This is the beta of 1.3.** A new way of tidying up, a reworked bulk inventory, extended printer control, a new print
archive with 3D preview and "Print again", and two new languages. Your spools, storages and settings stay; PixxelSpool
makes a backup by itself before the update. If you use a password, you sign in once more after the update.

### Added
- **Tidying up in three steps:** choose the order (line by line, by color, or by color only), see how the storage will look, then move the spools right in the storage. Locked slots stay.
- **Bulk inventory reworked:** scan all spools, then put the new ones into the gaps or reorder the whole storage the way it is sorted now. Plus **Highlight unscanned spools** under Arrange.
- **Print archive:** PixxelSpool keeps the file of every print (up to 5 GB), with tiles, preview, colors, weight, duration, cost, filters and search.
- **3D preview:** every print in the archive to turn, zoom and step through layer by layer, also in the print card of the statistics. When infill or inner walls are hidden, it says so, and "Show everything" loads the whole print. The detail level is adjustable in the options.
- **Print again** with printer, plate, an AMS slot for each filament, bed leveling and timelapse. PixxelSpool suggests the spool from last time, otherwise the same material in the closest color, and tells you where it lies when it is not in the AMS.
- **Extended printer control** in LAN-only mode with developer mode, at your own risk: temperatures, fans, axes and bed, load and unload filament, dry the AMS. A new step in the setup assistant explains the pros and cons and shows for each printer model how to turn it on; you can turn it off again at any time.
- **AMS in the printer card** with Track Switch, hotend rack, accessories and nozzle. A scanned spool without a tag is assigned to the next AMS slot without a tag by itself, with Undo.
- **Statistics overview** and pictures of prints; removed prints can be restored for 30 days.
- **USB reader on the Home Assistant server.**
- **French and Dutch.**

### Changed
- **Calmer interface:** uniform cards, smooth transitions, the chosen spool clearly marked.
- **Prices from the Bambu Lab store (EU):** default prices for all lines with a list price, CF filaments with the right price per kg. Spools without a price of their own are updated once.
- **Factory settings delete everything,** including automatic backups, logs, pictures and the print archive.
- **Finished prints** disappear after the set time, also after a restart, and can be hidden with ×.

### Fixed
- **Storage and menus thoroughly checked:** bulk inventory, tidying up, storage settings, printers, print archive, statistics, orders, options and the phone view were tested and the problems found are fixed. Among them: credits, prices and statistics totals are right when orders change, and changes from two devices at once give a clear message.
- **Security:** sign-in lock per device, signing out ends the session, stricter protection against other sites, CSV export without formulas.
- **iPhone Duo and the home screen app:** bars, header and dialogs stay in place after folding and unfolding.

## [1.2.0-beta.1] – 2026-12-11

**This is the beta of 1.2.** 1.2 brings PixxelSpool to Home Assistant, sets up storages graphically (locked slots, several
spools of one color, a reserve for rarely used colors), adds cans, dry boxes and drying, two printers, deliveries scanned
without a tap and a wireless reader to build yourself. The details are in the alpha entry below.

### Added
- **Wireless reader finds a loose wire:** a "Loose contact" status and a wiring test that beeps at every dropout (reader firmware 0.5.4).

### Changed
- **New page for building the wireless reader:** three ways to build it (little soldering, compact, with battery), the full parts list, numbered wires, a print sheet and help when something doesn't work, also in Spanish. Thanks to @mohoel for the idea of a reader with little soldering.
- **Tidying up, colors in a sensible row:** white and pale tones first, then the colors, browns, metals and grey to black.
- **Reader page:** shows the address and pairing code to copy; new readers start without a battery.

### Fixed
- **Set up storage:** leaving it now asks whether to apply the changes.
- **Reader showed "ready" but read nothing:** after a short power dropout it now sets up the NFC module again by itself.

## [1.2.0-alpha.4] – 2026-12-11 · alpha.1 to alpha.4 combined

**The alpha versions of 1.2, summed up here.** Spools, storages, prints, prices and settings stay, and PixxelSpool makes a backup by itself
before the change. Please compare your credits with Bambu Lab once afterwards. Going back to an older version: on the
Raspberry Pi under Options › About, otherwise restore the "before-update" backup afterwards.

### Added
- **PixxelSpool for Home Assistant:** as an app with an entry and a choice of icon in the sidebar, messages through the Home Assistant app without an HTTPS address; moving your data is under Options › Backup (thanks @flotomation).
- **A backup before every update** on all platforms, including the settings, and a welcome after the update.
- **Setting up storage, redesigned:** a tile per storage, guided setup (cabinet, rod, boxes), levels with different numbers of slots, dry boxes, gaps and two rows.
- **Storage in order:** new spools go where they keep the line and color order; "Sort" suggests an order with few moves and guides you through moving the spools step by step.
- **Locking slots, several spools of one color** and a **reserve for rarely used colors** (thanks @mohoel for the ideas).
- **What goes into which storage:** materials per storage and reserve, replacing the dry zone.
- **Drying:** PixxelSpool counts how long opened spools take up moisture, suggests drying and knows cans, dry boxes, vacuum bags and "Dry now".
- **Spools in the AMS give their slot free** and **refilling during a print** with a suggestion from the reserve (thanks @mohoel for the ideas).
- **Scan a delivery without a tap:** "Store automatically" puts every scanned spool on its slot right away, "Sort in later" collects them in the reserve first.
- **Spool number** (#27) in the card, on the label and in the search.
- **Country and units:** currency, date, decimal mark, label paper, °C/°F and oz/lb; shop links lead to your Bambu Lab store.
- **PixxelSpool on your phone** in the setup assistant, on the go with Tailscale.
- **Printers:** help per model when connecting, new models recognised, camera also for A1 and P1, name a running print.
- **Two printers:** statistics can be filtered by printer, AMS list and alerts per printer.
- **More alerts** in the bell and as push messages, also when the network backup fails.
- **Edit and delete orders, credits as Bambu Lab shows them** (available, pending, redeemed) with a compare step.
- **Import from another program** (was "Import from Spoolman", no longer experimental).
- **More explanations:** a reworked tour "How it works" and ⓘ with examples in Set up storage.

### Changed
- Options divided into cards, switches count right away; updates and help under "About", backup in three groups.
- The side menu is off by default; no beta marks on single features any more.
- "Lies in" is clearer; cans and boxes show how many are taken; remaining amounts from the AMS no longer jump around (thanks @mohoel).
- Credentials are only backed up with a password; "Report a bug" goes through GitHub.

### Fixed
- **Safer data:** nothing lost when saving at the same time or during a power cut, damaged backups are refused.
- **A1 and A1 mini:** spools in the AMS lite no longer jump to 100 %. Please weigh started spools that were in the AMS lite once.
- **Print amounts are read far more often,** also on the A1, for prints sent through Bambu Cloud and for prints started on the printer; a spool changed during a print shares the amount between both spools.
- **Orders and deliveries:** spools go to the right order, credits only count once they are credited; a spare spool scanned for the first time no longer counts as delivered (thanks @mohoel).
- **USB reader search** no longer disturbs Zigbee, Thread or Z-Wave sticks.
- Reserves with up to 99 areas and ⓘ explanations in the statistics (thanks @mohoel); pairing code without a space (thanks @flotomation).
- Many small fixes for empty spools, the dryer, sensors in °F, notifications and the layout (Home Assistant app, Safari, narrow windows).

## [1.1.0-beta.4] – 2026-12-05

Import from Spoolman and polish. After this, new features paused until the Home Assistant app was ready.

### Added
- **Import from Spoolman (experimental):** Options › Storage, from a running Spoolman or its export, with a preview and a backup first.

### Fixed
- Small fixes in the options, the setup assistant, statistics and currency.

## [1.1.0-beta.3] – 2026-12-05

Your own currency, deliveries straight into the reserve, less motion and smoother scrolling.

### Added
- **PixxelSpool on the home screen** of your phone, with a QR code and instructions.
- **Scan a delivery straight into the reserve** (idea: @mohoel).
- **Reduce motion,** per device.
- **Currency:** €, $, £, CHF or your own symbol; shop prices only apply in euros.

### Changed
- Search on the phone as a magnifier in the header; shopping list and running orders easier to read.
- Set up storage, the storage help and the tour in the new look; the classic detail view is gone; history more compact.
- Slot codes in English and Spanish, offered once to existing installations.

### Fixed
- Smoother scrolling, especially on 120 Hz displays; switches slide instead of jumping.
- Reserves in the setup assistant, scrolling in the storage preview, your own printer picture.

## [1.1.0-beta.2] – 2026-12-05

Security and bug fixes.

### Security
- Several security improvements, updating is recommended. Without an app password PixxelSpool now only opens under local addresses; for your own domain set a password (in Docker you can also use `PIXXELSPOOL_HOSTS`).

### Changed
- A new address for the printer, Home Assistant or the network backup asks for its credentials again.
- New sounds; tabs, period, filters and the options list as glass switches.

### Fixed
- Menus left open, beeps on opening for old warnings, the look of AMS spools in the storage, clear error messages.

## [1.1.0-beta.1] – 2026-12-05

A new look: Liquid Glass all over the app and a new detail view for spools, colors and prints.

### Added
- **Liquid Glass:** cards, menus and windows of glass, a glass tab bar on phones.
- **New detail view** for spools, colors and prints; the print card has amounts, project and rename in one place.
- A short film about the new design, a new loading screen.

### Changed
- Smooth transitions, questions as a glass alert, the printer card with the camera always shown, options with switches.

### Fixed
- The camera picture no longer stops, the page behind dialogs no longer scrolls, small fixes on phones.

## [1.0.0-beta.18] – 2026-12-04 · beta.2 to beta.18 combined

The betas of 1.0 between 25 Nov and 4 Dec: orders, labels, the wireless reader to build yourself and a catalog like the Bambu Lab store.

### Added
- **"Check 3MF"** with costs per filament and a filament check at print start; usage and costs per print, projects, price history and amounts entered by hand.
- **Orders and shopping list:** prices, shipping, volume discount, credits and parcels; "Scan delivery" ticks off new spools and suggests slots.
- **Labels** for spools and storage slots, for label printers or A4, landscape or portrait, as PDF, per color and with a choice of QR code target (thanks @mohoel).
- **Wireless NFC reader to build yourself** (ESP32 and PN532) with pairing code, battery level, sleep time, update over Wi-Fi and an installer page with parts lists and wiring diagrams.
- **Catalog like the Bambu Lab store:** current names, "refill only", RRP and info per line; colors no longer sold are marked.
- **Storage:** front and back row per level, reserves as their own entries, also without a storage; a hint when ordering if there is not enough room.
- **Printers:** AMS HT, Filament Track Switch and hotends on the H2C; adjustable how long finished prints stay shown.
- "Today" bar with room air from Home Assistant, how long a color lasts, CSV export, statistics with a free time range, **Docker** (amd64 and arm64).
- "Report a bug" through GitHub with the details filled in.

### Changed
- **Phone layout with a tab bar at the bottom;** all views the same width; Options and NFC readers re-sorted.
- Drag to sort only after "Sort" and with "Apply"; "Undo" instead of a question.
- Calmer status: one ready reader is enough for green, sleeping readers are orange.

### Security
- Several security improvements to the web interface, restore and sign-in.

### Fixed
- External holders, printers without AMS, spools without a Bambu chip and the active slot on the H2 are recorded correctly; a restart no longer books the last print twice.
- Labels in Safari and in the home-screen app on the iPhone; large 3MF files faster.
- Wireless reader: stayed silent after a loose contact or showed "online"/"offline" wrongly; a Wi-Fi update installed the old firmware.
- Layout on iPhone, iPhone Duo and iPad and many small display errors.

## [1.0.0-beta.1] – 2026-11-19

### First beta
- First beta of **PixxelSpool by pixxelhoff**: storage management for 3D filament (Bambu Lab) with NFC reader, printer and AMS connection, Home Assistant, backups, password and passkeys, remote access via Tailscale. Raspberry Pi, Windows app and Mac app share this version.
- From now on only bug fixes are collected and released in bundles; no new features before the final 1.0.0.
- Options › System › Updates: "Offer pre-releases" has the steps **Off**, **Beta** and **Alpha**.
- Developed privately before this; the earlier public versions were `1.0.0-alpha.1` to `1.0.0-alpha.97`.

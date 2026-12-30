# Changelog – PixxelSpool

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versions follow [SemVer](https://semver.org/)
(MAJOR.MINOR.PATCH: MAJOR = rework with data migration, MINOR = new feature, PATCH = bug fix).
Pre-releases are tagged `-alpha.N`, `-beta.N` and `-rc.N`; they are only offered to installations that already
run a pre-release or turn them on in the options. The Raspberry Pi, the Windows app and the Mac app share one version number. Fixes for the apps only
get the current version plus `-patch.N` (e.g. 1.0.0-patch.1); the Pi does not offer those.

The German changelog is [CHANGELOG.de.md](CHANGELOG.de.md).

## [Unreleased]

### Added
- **Dynamic electricity prices:** Does your tariff change during the day? Choose its price from Home Assistant in the options, below the electricity meter. A print then costs what the electricity really cost while it ran, and so does drying in the AMS. The print's card and the statistics show the average price per kWh. The price entered by hand counts while Home Assistant has none.
- **Filament and electricity:** The card of a print also shows both together.

## [1.5.1] – 2026-12-29

### Added
- **Medals:** 49 of them for what you print, your prints so far included. 16 are secret until you have them. They are at the top of the statistics. The bell tells you about each new one, your phone too if you like (Options, off at first).
- **A case for the handheld reader:** print it yourself for the ESP32 DevKitC with 38 pins, with or without a buzzer. Two parts, no screws, no glue. The files are on [MakerWorld](https://makerworld.com/en/models/3960727), the build page of the reader leads there, too. One for the XIAO is coming soon.
- **Put in the spools:** when a filament is missing in the AMS at the start of a print, PixxelSpool leads you from spool to spool: where it lies, which slot it goes into and which one has to come out for it, in 3D or 2D. What the printer recognizes ticks itself off, and a wrong spool is pointed out. For spools of other brands it gets material, color and nozzle temperature from PixxelSpool.
- **Spools for the next prints:** the queue says which spools to put into the AMS for the next prints, all in one go. Another spool of the same filament is fine, too.
- **Edit jobs:** tap a print in the queue and change its filament, printer, start time, number of copies or print settings. It also says where its filament lies now. The pictures show the color you choose.
- **What happened?** After a print that was not finished, the printer’s card asks once for the reason and gives you a piece of advice. You can add it later in the print’s card. The statistics show what goes wrong most often and with which filament. A print from the queue goes back into it with one tap.
- **Selling price:** tap the costs of a print, and PixxelSpool suggests what it could cost somebody else: filament, electricity and an amount per print hour. You can change, reset, copy and share the price.
- **Text for Claude:** under Jobs › Plan a project you put together a finished text for Claude, for a 3D model in your colors or a question about your filament. PixxelSpool sends nothing itself. Idea by @mohoel.
- **Updating the firmware:** the window of a printer explains how. In LAN-only mode PixxelSpool copies the file from Bambu Lab onto the printer for you. While it is being installed you see how far it is, and PixxelSpool starts nothing on that printer.
- **Desiccant in the AMS:** PixxelSpool reminds you to change it, for each AMS every few weeks. You set it right at the AMS (the sliders next to its name). Wish of @mohoel.
- **Restoring deleted spools:** possible for 30 days, with their history, weighings and prints, either right away with “Undo” or later under Storage › Deleted.
- **Orders:** you can record and add more now.
  - Any color of the catalog, the same color with a spool and as a refill, and free spools.
  - Orders from Bambu Lab without filament, also without an invoice.
  - A spool’s card says which order it came with, and you can assign it later.
  - When you delete a spool that came with an order, PixxelSpool asks whether another one is coming.
- **Unpacking without a reader:** in a delivery, tap a color when its spool is here, or “Everything is here”. When you add spools by hand, you can add several at once, too.
- **How long your filament is:** the statistics show the length next to the weight, “7.20 kg · 2.4 km” for example, estimated from the density of the material. Home Assistant gets the sensor “Filament printed” for it (with the next version of the integration).
- **Order in the reserve:** when you move spools by hand, you can also put those of a reserve in your own order.
- **External spools:** in the printer card you can take a spool off the external holder, or assign another one there. When you take it off, the printer is told, too. With two holders both show as soon as a spool hangs on one of them.
- **Calibration finished:** a message tells you when the printer is done calibrating, or when it failed. Calibrations started on the printer's screen, such as the cameras of an H2C, no longer count as a print.

### Changed
- **Starting a print without scrolling:** the window now fits on a laptop, and the buttons always stay in sight, also on a phone held sideways.
- **Opened spools first:** with several spools of a color, PixxelSpool now always names the one that is open already, also from the reserve.
- **Scanning a spool:** you always see now what came out of a scan.
  - While a window is open, PixxelSpool says which spool it is, with “Show”.
  - The reader’s error sound comes with the reason on the screen.
  - At the PixxelScale the card opens with the beep, not only after the measurement.
  - “Store automatically” is on from the start for deliveries.
- **Clearer messages:** they say what is going on right now.
  - “Preparing” instead of “Printing” before the first layer, “almost done” in the last minute.
  - “Power failure” on the pixel clock instead of a long sentence.
  - What is done disappears from the bell by itself.
- **Refills:** PixxelSpool only asks for an empty spool when there are some in stock. It now also asks when you take out a refill without an AMS.
- **Search:** the order of the words no longer matters, “black pla” finds the same as “PLA Basic Black”.
- **What's new:** What you have seen on one device no longer opens on the next one. New topics are large at the top, the ones you know stand small at the end.
- **Being counted:** PixxelSpool now asks right after “What's new” whether you want that. Without an answer nothing is counted, and a no stays a no.
- **Faster:** you notice it on slow devices and with a large storage.

### Fixed
- **The plug of a printer:** after a tap its button could jump back, so that the next tap switched the wrong way. A printer you switch off is shown as offline right away, no longer half a minute later, and one you switch on says “Starting …” until it is there. While it prints or installs its firmware, the button is gone. Choosing a plug under Options › Home Assistant no longer switches it.
- **Damaged database:** after a power cut, for example, PixxelSpool now offers the newest healthy backup, also when it could not start any more. Nothing is restored without your yes.
- **The right color, the right filament:** some prints could start with the wrong spool.
  - When the filament you chose is not loaded, the print no longer uses the color of the file.
  - Two colors replaced with the same filament are both printed with it.
  - “Print again” no longer suggests the spool of another color, nor asks about one that cannot be it.
  - When a print needs more colors than there are slots, PixxelSpool tells you beforehand.
  - Putting in a spool at an H2C no longer says “Unload first” while the printer is still reading it.
- **Print queue:** it counts and starts more reliably.
  - It no longer starts a print the filament is clearly not enough for, and takes off what the running print still needs.
  - When a similar color lies in the slot it says so, for example “Gold instead of Sunflower Yellow”.
  - It tells you when two planned prints overlap. A set start time stays, also when the printer is off in the meantime.
  - Emptying the archive no longer deletes files that still wait there.
- **Two nozzles and the Filament Track Switch:** PixxelSpool notices when the switch is taken off, and starts no file that needs it. It also no longer starts a print by itself when one nozzle would have to change between the AMS and the external spool.
- **Recognizing and storing spools:** nothing gets lost while scanning.
  - Colors that Bambu Lab writes differently on its tags are recognized, PLA Matte Ivory White for example.
  - A spool of an unknown color waits until you say what it is.
  - After a swap in the AMS the old spool no longer shows up for a moment in place of the new one.
  - A slot kept free stays free until the ordered spool lies there. When a suggested one is taken meanwhile, the next free one follows.
- **Deliveries and orders:** spools end up with the right order and get their price.
  - A refill, a spool and a free spool of the same color are no longer mixed up.
  - An order you record after storing its spools no longer stays “underway”.
  - One spool too many in the parcel no longer counts for another order without a word.
  - PLA Translucent Purple and ASA Gray were shown as no longer available.
- **Amounts and costs:** in rare cases too much or too little came off a spool, after a power cut in the middle of a print or with files that have several plates, for example. Changing the currency now converts removed prints and deleted spools too.
- **Statistics and history:** the numbers now agree everywhere.
  - A renamed printer no longer shows up twice.
  - A print cancelled before anything was printed does not count as a failed one.
  - A tap on a reason or a project only shows the prints of the chosen period.
- **Two readers or scales paired right after each other:** pairing the second one could fail (found by coyote1).
- **Home Assistant:** unopened spools now have their full weight there instead of “unknown” (noticed thanks to PixxelVoice by @mohoel). The picture of a print shows the colors it is really printed in.
- **Drying and wear:** the days left, vacuum bags and the print hours of a nozzle you mount again are right now. When you take back a planned print, the AMS stops drying for it.
- **Backup and import:** a backup packed again on a Mac can be restored. When importing from Spoolman, spools without a price of their own take the one of their filament, and files saved by Excel are read.
- **On the phone:** the bars no longer jump while you scroll on an iPhone, and “Back” no longer leaves the page while you choose a slot.
- **“Setting up storage” was black and torn apart:** it is a normal window again.
- **Many small things:** about 40 smaller fixes come on top, with Escape, input fields, prices, projects and single texts, for example.
- **Line breaks:** on tablets and phones the buttons of a print, its costs and its state no longer break in two.

## [1.5.0] – 2026-12-27

**A new design, and new things to watch, to plan and to save.** Printers, AMS and reader stand **in the same place** on every device. The running print grows **live in 3D**, prints start **at a set time** and can have their filament dried right before,
nearly empty spools are **used up**, and with a measuring plug the statistics show what **electricity** costs. Your spools, storages and settings stay.

Whatever starts, sets or dries something at the printer needs **advanced control** (Options › Devices and connections).

### Added
- **Live in 3D:** the running print grows layer by layer in its colors, with the nozzle above it. What it has just laid down glows and cools, and a Gradient spool shows its color change. The 3D view of the archive looks the same: round lines, light and a build plate.
- **A film to start with:** after the update a title picture comes before “What's new”. One tap plays the film, with sound, in a good minute. You can skip it at any time and watch it again from “What's new”.
- **Prints at a set time:** a print from the queue starts by itself when you say so. PixxelSpool asks you before whether the build plate is empty, if you like only when something was printed since you last confirmed it. It checks ahead whether filament, color and nozzle fit and whether there is enough, and tells you while you can still fix it, for prints at night the evening before. If only the replacement color you chose is missing, you decide what to print with. It does not start when something else was printed since, the printer is busy or shows an error, or the filament does not match, and tells you why. With the laser or cutting module on the toolhead (H2 series) it waits until you take the module off and confirm that the build plate is empty.
- **Spools without a Bambu tag:** in the window that starts a print you say right there which spool is in the slot, those without a tag come first. If you scanned its NFC sticker before putting it in, the note about it has a button for the print that waits for it.
- **Dry first, then print:** a planned print can have its filament dried in the AMS right before. If the drying ends too early, you get a message. Dryings in the AMS that were long and warm enough now count for the spools in it.
- **Use up leftovers:** for a spool with little left you see which prints from your archive it is still enough for, and seven small parts designed by PixxelSpool, as STL files. More will follow.
- **Statistics › Electricity:** prints and dryings in the AMS per month, with kWh and cost. For this the printer needs a measuring plug in Home Assistant. An AMS with its own power supply is counted, too, when it has a measuring plug of its own.
- **PixxelScale learns:** from how much lighter spools are after printing, PixxelSpool sees how much your prints really use, and whether the scale has to be calibrated again. It only suggests a correction.
- **Tell me at a layer:** pick a layer of the running print, and PixxelSpool tells you once when it is reached. Handy for a critical spot.
- **Loading and unloading filament:** the printer card shows what is happening, also when you started it at the printer or in Bambu Studio.
- **Push when the bed has cooled down:** a second message says when the print can be taken off. After a few prints PixxelSpool knows how long that takes and tells you with “Print finished”. Switch it on in the push options.
- **Stars and tags for prints** to filter and search by. The card of a print shows designer and license, with a note when it may not be sold.
- **NFC stickers open the spool on your phone:** readers and the PixxelScale write a link onto NTAG stickers when you link them. Stickers you already use get theirs the next time you place the spool. A Bambu spool can have a sticker as well (**NFC sticker** in its menu, where everything about a spool's sticker is now). Bambu tags and tags with a maker's own data stay as they are. It needs the new firmware: reader 0.5.7, PixxelScale neo 0.9.4.
- **A page of its own on the phone:** a tapped sticker or a scanned label opens the spool large, with what is left, where it is and big buttons. **Assign to the AMS** shows every slot of your AMS in the color of its spool, filled as far as what is left: tap the slot and put the spool in.
- **Several spools out of the AMS:** after “Put back” the next one opens at once. One click each, like unpacking an order.
- **More buttons in the messages of the Home Assistant app,** on the Apple Watch, too: back in its slot, all spools put back at once, no more reminders, and “It is empty” for the build plate before a planned print.
- **Camera and picture of the print in Home Assistant:** both are entities and show on the dashboard cards (integration 0.6.0). The cards also say why a printer paused, show the humidity in the AMS and when filament runs short. New events for your automations: print started, paused and resumed. Thanks to mohoel for these ideas!
- **Printer firmware:** Options › Devices and connections shows what is installed and tells you when there is a newer one.
- **External spool:** load and unload the filament from the printer card.
- **Pairing like magic:** switch on a new wireless reader, PixxelScale neo or pixel clock, and a card appears to connect it with one tap. Close it and it does not come back; the device stays in Options › Devices and connections, where this can also be switched off.
- **Answer the printer:** when it stops and asks, its message has the right buttons, in the printer card and in the bell: continue, try again, ignore or cancel.
- **AMS settings:** automatic spool change, reading when a spool is put in or the printer is switched on, and estimating what is left, as far as printer and AMS have them. The AMS lite has fewer of them, but on the A1 also the detection of air printing.
- **Flow dynamics profiles** can be created, changed and deleted, on printers with one nozzle.
- **Which nozzle is in:** tell the A1, P1 and X1 after you changed it. With the newest printer firmware this only works on the printer's screen.
- **Invoices and receipts in another currency:** PixxelSpool asks what was charged to your account and converts every price with it, credits too. The order remembers the original amount.
- **Reuse NFC stickers:** the sticker stays on the spool. Put a refill on it and scan the sticker: PixxelSpool asks and adds the new spool with the same color. This also works when you stick it on another spool, and in the **NFC sticker** window with one that is still on something else.
- **With the finger, as you know it from the phone:** hold a spool in the storage and drag it to its new slot. Swipe sideways in an open spool or printer card, and the next one comes.
- **Copy color list** (request #9): all your filament as text, for Claude for example. Under Colors › •••.
- **Gentle drying:** when you dry in the AMS by hand there is “Gentle” beside “Normal” now, less hot but longer.
- **More print options:** what happens when the door is opened, cleaning the air after a print, keeping files on the printer and recovery from step loss, as far as the printer has them.
- **H2C:** read the hotends in the rack again, also when a calibration needs it, raise a row of the rack or bring it back to the middle.
- **Counting installations:** I just want to know how many people use the project. So once per version PixxelSpool downloads a tiny file from GitHub, which counts the downloads (one file each for Home Assistant, Docker, Raspberry Pi, Windows and Mac). Nothing from your storage is sent, and as with every download GitHub sees the IP address. PixxelSpool asks you first, and you can change it at any time under Options › About › Privacy.

### Changed
- **Printers at the left (computer, tablet):** a narrow strip shows progress and colors of every printer. A click opens a small card, the button at the top unfolds the full column. The page moves along smoothly.
- **Printers on the phone:** one bar above the menu instead of a page of its own. Printer, details, spool and reader open as the same card and can be swiped away.
- **“Back” in the browser or on the phone** first closes what is open, only then it leaves the page.
- **New installations** start light or dark, as the device is set.
- **Weighing on the spool card:** put on the PixxelScale, the spool opens with its slot. The card then grows and shows the weight live, what is left and the difference. A window no longer pops up.
- **When filament needs drying:** for a spool stored dry, its card no longer shows days, only that no drying is needed. Thanks to mohoel for pointing it out!
- **Start of a print** as Bambu Studio sends it: calibration on Auto and the build plate of the file. On the H2C the printer decides which hotend prints which filament.
- **PixxelScale at a printer:** hanging a spool on only weighs it. It becomes the external spool after 15 seconds or once loaded. When you take it off, the holder is empty within seconds, and after 5 minutes the spool counts as put back in its slot. Both times can be set.
- **Scale and pixel clock** show the slot at once with the scan, then the weight and the slot in turn.
- **Several spools taken out, on the pixel clock:** they take turns in one display. First the whole clock lights up in the color of the spool, with its name, then you see the slot and where it is in your storage. One that is put back disappears at once.
- **Glass effect in switches** is off everywhere now. If you like it, switch it on again under Options › App › Motion and effects.
- **A calibration** shows as “Calibrating” with the time it takes at most, on the printer card, the pixel clock and in Home Assistant.
- **The window “NFC reader”** has pictures of the devices and less text.
- **New start animation and new sounds:** warm, short tones for scanned, weighed, in its slot, print finished, message and error. You can listen to them under Options › App, where the start animation can also be switched off (Motion and effects).
- **Everything moves more smoothly:** lists and sections fold without a jump, selected spools get a check mark, and empty pages say what comes there and how to begin.
- **Jobs:** all tools in one list on the phone, a large Start button in the queue and proper hints while a list is empty or cannot be loaded.
- **Uploading print files:** the file stands in the queue at once and shows how far it is. You can cancel it, and try again after an error.
- **Time of a print:** you choose day and time on wheels as on a phone, its end stands right below.
- **Print files with several plates:** when adding one to the queue you choose the plates by their picture, all of them at first; each becomes its own entry. A file sent from Bambu Studio to the virtual printer brings all its plates, too (so far only the first).
- **Print queue:** each entry is a calm card: what happens next in one line, notes with their button below it, everything else behind “…”.
- **Choosing a color or spool** for an AMS slot or an unknown tag: a list with the colors and a search instead of a long drop-down.
- **Windows with something to fill in** (orders, parcels, parts, suppliers, other brands, printers, pixel clock, backup, password) are one calm card with rows: the name at the left, the value at the right. The title stays at the top while you scroll. The labels page and stocktaking follow, labels in the dark design, too. Prices under Shopping › Settings are kept as soon as you leave the field.
- **Search** puts your spools first, then the colors you do not have. A tap opens the color.
- **The bell** sorts by today, yesterday and earlier. What came several times on one day is one entry.
- **Texts in all languages** read through: one word for each thing and clearer sentences, above all in Spanish, French and Dutch.
- **With the keyboard:** arrow keys move through the storage, Tab stays inside an open window, and closing it brings you back to where you were.
- **Easier to read and to use:** more contrast in texts and buttons, larger touch targets, and announcements for screen readers. *Increase contrast* on your device works here too, *Reduce transparency* in Chrome and Edge. With high contrast on Windows the colors of your spools stay.
- **Setup wizard:** one clear step at a time, storage and printer first. After a reload it goes on where you were. An empty storage tells you how to begin.
- **Options on the phone** show all six areas at a glance, and shopping, colors and statistics fit every width. “Today” shows the two most important notes on the phone, the rest with one tap.
- **Options sorted anew:** labels have a place of their own, all warnings about filament stand together, and under “Sounds” there are only sounds. The search also finds other words for the same thing, such as “dark mode” or “volume”.
- **One set of symbols:** the same thing has the same symbol everywhere, all drawn alike. Weighing, an empty spool, backup and remote access have clearer ones.
- **Humidity limit of the AMS:** the field explains itself. Empty means the loaded material decides.
- **Four printers and more:** folded printer cards are compact now: progress, time left and all spools in a few lines, so all of them fit on the screen.
- **Advanced control explained anew:** what you gain without the cloud and what changes, at a glance, in the setup assistant, in the options and once after the update.
- **A printer that is switched off** is “Not reachable” now instead of an error, with the time it was last seen. Under Options › Devices and connections it has two hints on what to check and a button “Connect again”.
- **After an update** pages open on other devices load the new version by themselves as soon as nobody is in the middle of something there.

### Fixed
- **Security:** without an app password, a foreign website in the same browser could trigger single actions, such as setting a spool to empty. Restoring a prepared backup from somebody else can neither remove the app password nor bring code into the pages, and crafted 3MF files, PDF receipts, messages or videos no longer bring PixxelSpool to a halt. The token for Home Assistant only goes to the address you entered.
- **Network backup over FTPS:** PixxelSpool remembers the server. If another one answers, it gets neither the password nor the backup, and you are asked.
- **Sign-in:** with http after https on the same device the right password no longer leads back to the sign-in, and locks after wrong passwords last as long as they say, even when the clock is set right meanwhile. With Docker, too, the sign-in page now shows how to reset a forgotten password.
- **Printer control:** when the connection hangs at the start, a print no longer runs twice. Change a spool or the nozzle while the file is on its way, and it does not start with the wrong one. Switches show at once what applies, and a question left open for long never hits a later print.
- **Print queue:** several copies go to a second free printer right away, with one tap. A print that ends while it is still preparing waits again.
- **Queue:** when a print fails before its first layer, its copy safely comes back. When a print starts or ends, the page shows it within seconds.
- **After a print** Today and the leftovers show at once what was booked, also on other open pages.
- **A print that ends while PixxelSpool restarts** (an update, for example) is booked when it is back, up to a day later.
- **A print that ends while the printer is out of reach** is in the history with the time it finished.
- **Lost connection between two prints:** when one print ends and the next begins while the printer cannot be reached, the next one is booked with its own slots, amounts and duration.
- **End of a print not seen:** when the printer was out of reach for longer and the next print is running already, the bell now says that the one before is not booked. A tap opens its spool.
- **Printer out of reach for long:** an old print is no longer booked as failed with an outdated progress.
- **A print around midnight** is no longer booked twice in rare cases.
- **A cancelled print** counts what was printed, also when the printer then reports 0 %.
- **Wrong spool guessed for a refill:** if the AMS reads the chip only after the print, the amount now moves to the right spool.
- **New spool added only after the print:** what was printed from it already now goes to it, so the costs are complete. PixxelSpool recognizes a Bambu spool by its tag, up to 30 days back.
- **Spool taken out while PixxelSpool did not see it:** its prints stay booked on it.
- **Weighed while the printer was out of reach:** part of the finished print no longer comes off a second time.
- **Deleting a spool while it prints:** the print is no longer booked on the next new spool.
- **Spool changed during a print and marked as empty:** when you bring it back, what the print took from it is gone. Before, it was as full as at the start.
- **The same file started again,** this time from another slot: the print is booked on the spool that really printed.
- **The same file started on two printers at the same moment:** both prints are booked, one used to be missing.
- **A1 out of reach right after the start:** the print still comes off the right spool.
- **A1 switched off in the middle of a print:** when it goes on afterwards, the print still comes off the right spool. It counted as a new one before, and its filament could be taken off another spool. Your name for the print, its project and its picture stay as well.
- **File with several plates:** when PixxelSpool restarts in the middle of a print, the plate that is printed still counts.
- **File of the same name on the printer:** what is booked is the file PixxelSpool sent, also after a restart in the middle of the print. It could be an older one before, with wrong amounts and the wrong picture.
- **H2 with two external spools:** what is printed from the left one comes off its spool.
- **External spool:** the print also comes off it when the printer numbers its holder differently.
- **Small amounts** now come off the spool. A few tenths of a gram per print used to get lost in rounding.
- **Weighed amounts** of a failed print come off the spool exactly as entered.
- **Electricity of a print** and the question about the leftovers are no longer lost when the database is briefly locked at the end of a print.
- **Printer switched on:** until every AMS has reported, the spools keep their slot. Spools assigned by hand could lose it, and the next print then came off no spool. The same could happen when PixxelSpool starts again.
- **Printers with two nozzles:** the queue and buttons only take an AMS at the nozzle the file was made for. The window that starts a print chooses the same way, external spools included, and asks when you take the other side. When a spool runs out, the rest counts for the one that goes on at the same nozzle. Only the spool of the nozzle at work is shown as printing, also in Home Assistant and on the clock.
- **Nozzle and filament do not go together:** the warning for stainless steel and 0.2 mm nozzles now really appears.
- **An AMS that was unplugged** disappears after two minutes, and a new printer at the same entry no longer shows what the old one had loaded.
- **Model of a printer:** its serial number decides, so an H2C is no longer shown as “H2C H2D”.
- **Commands the printer refuses** show its own reason, and a calibration that does not start says so.
- **The “Control” window** follows the printer while it is open: temperatures keep up, and during a calibration or a print the axes and the extruder go away at once. A running calibration stands there with the time it takes at most.
- **Skip objects** works on the A1, too.
- **Cutting and laser module (H2 series):** putting the module on no longer counts as a finished print, and what the printer asks while it cuts is not told as an error. What concerns a print or the filament still is, and so is fire. With the module on, no print can be started any more, not from the start window either.
- **Temperatures set by hand** only go as high as your printer model allows.
- **A2L:** up and down, back and forth go the right way, and fans, camera and AMS lite are right.
- **Camera:** after an outage or a restart the live picture comes back by itself, and you see the reason. Until now an old picture could stand there for minutes as if it were live.
- **Timelapses:** the video of a print started right after another one is shown at the right print. When you delete the fetched videos, those no longer on a printer stay, and “Try again” works once the recording is finished.
- **Prints of the same name** from the SD card or the network each keep their own picture.
- **Printer models PixxelSpool does not know yet:** temperatures stay careful, up and down are missing, and a file for another model does not start there by itself.
- **Switching off the plug** also asks right after a print was started.
- **Wrong access code:** setting up a printer now says exactly that.
- **Setup on the phone:** the field you type in stands above the keyboard, and what “Test connection and save” says is in view at once. The QR code for the phone opens your storage instead of the setup.
- **Buttons at the printer** work again after Home Assistant went away without a warning, for example in a power cut.
- **Home Assistant:** a switch or sensor whose name is only a number no longer brings climate, plugs and meters to a halt.
- **Virtual printer:** a file that arrives damaged no longer goes into the print queue.
- **Two devices at once:** what you change on one no longer overwrites what was saved on the other: when swapping and tidying up, for storages, orders, purchases, complaints, suppliers, own lines, tags, spare parts, usage, sensors and plugs.
- **Open pages stay up to date:** the color card counts what is there and what is missing anew, and amounts entered by hand, deleted prints, drying and the price of a spool show up on all devices at once. The shop page shows orders from other devices at once.
- **Moving spools by hand:** when a spool is moved on another device meanwhile, a planned swap with it is dropped and you are told. Before, the other spool could end up in the reserve. A spool marked as empty there stays empty.
- **Tidying:** a spool that already lies in the reserve no longer stops “Emptied” for all the others.
- **Storage and Spoolman:** renaming slots while a spool is in the AMS no longer sends it back to another storage, tidying up copes with a color in two storages, and broken answers of Spoolman no longer end in an error. When importing from Spoolman, what is left on a spool stays exact to the gram.
- **PixxelScale:** after you delete spools or reset the storage, its weight no longer lands on a different, new spool.
- **Deleted spools** take their messages along, so a new spool with the same number tells you again when it runs low. After another import from Spoolman a sticker opens the right spool.
- **New colors** no longer take over the grams of a deleted one.
- **Deleted spools in the print history:** when you correct the amounts of a print, color and cost of the deleted spool stay, and the search still finds them.
- **Amounts of a print:** a slip like “-5” no longer takes all amounts away, PixxelSpool says so.
- **Print files:** long names and those with characters like ? or : can be sent. Projects without print data no longer count as printable, and the search also finds file names with umlauts from a Mac.
- **Humidity limit for PCTG** in the AMS is now 30 % as for PETG.
- **Humidity with several printers:** when two printers both have an “AMS 1”, Today shows both warnings and names the printer. Until now the second one was missing.
- **Humidity in the AMS** also stays up to date while the printer is idle.
- **How long the stock lasts** is right in the first three months too.
- **Labels:** changing where the QR code leads while the codes load no longer gives codes of other spools. One long color name no longer makes the letters on all labels tiny. The PDF of many labels takes far less memory.
- **Costs and prices:** receipts with net prices are right to the cent, a print cancelled early has its cost again, and after a free spool 0 is no longer suggested as the price. When you enter, change or remove the price of a spool later, the costs of its prints are right everywhere at once.
- **Orders corrected after the delivery:** if another color arrived than ordered, or more of one, the spools already here now count for the order and get their price. They stayed on their way for good. A color taken out while you unpack no longer shows as recognized, and a deleted color of your own keeps its name and price in the order.
- **Tidying without a reserve** also works when a color lies twice in a storage.
- **Signed out while a window is open:** the page with the password now lies in front of it, not behind it.
- **Labels:** if the QR codes do not come, PixxelSpool says so and prints nothing without them.
- **Amounts of a print by hand:** “12,5” now counts as twelve and a half in every browser. In a browser that is not in the language of PixxelSpool it could become 125 g.
- **PixxelSpool not reachable:** backups, imports, invoices and receipts say so in your language.
- **The same color twice in an order** (with spool and as a refill, or one of them free): the shopping list now waits for all of them.
- **An order with the same color as a spool and as a refill:** after editing it, the prices of the spools match what you paid again.
- **PixxelSpool restarted right after a print was started:** no second start goes to the printer, and if it does not begin, the copy waits in the queue again in almost all cases.
- **A1:** a print that you start on its screen shortly after another one is no longer taken off that one's spool.
- **Discarding the scans** of a complete delivery: the spools are on their way again and get their price and their order at the next scan.
- **Orders over ten million** (rupiah, dong, won) keep their total.
- **Electricity price with three decimals** (2.345, for example) is taken over correctly.
- **Shopping list:** sharing it includes what is missing to reach the minimum stock.
- **Other languages and units:** messages, pushes, orders and their export name colors and AMS slots in the chosen language. Prices in won, yen, forint, złoty or kroner are accepted. Ounces no longer turn 1000 g into 1001 g or change the name of a print.
- **The phone stays quiet at night:** humidity in the storage, “Drying recommended”, an update and a failed backup are told from 8 in the morning instead of at midnight.
- **Messages:** a print you cancel is no longer told as a printer error. An error that comes back after more than 12 hours is told again. Tapping a push notification opens the right place for battery, budget, backup and update, too. When a print stops at the same point once more, PixxelSpool says so again, and also when it paused during a restart. With several printers a tap opens the right one, also when PixxelSpool was closed and the connection is slow, and what you have read is read on all open devices.
- **“Spool empty” as a message** always opens the right spool with several printers.
- **Push:** the switch “On this device” is off when PixxelSpool no longer knows the device.
- **Home Assistant** no longer gets “Print finished” for a calibration.
- **Home Assistant not reachable for longer:** old readings stop counting after 10 minutes, and reminders no longer arrive late when the spool is already back.
- **Backups** are restored completely or not at all. If the nightly one fails, the bell tells you, and the one on the network still runs. Two devices can no longer restore one at the same time.
- **A backup restored while a printer prints:** the print is now booked on the spools of the backup, and no old one again.
- **Backups on the network:** when two PixxelSpool use the same folder, each only deletes its own old backups.
- **On a new device:** a backup without credentials now also knows which spools and prints belong to which printer.
- **When PixxelSpool cannot save:** with a full disk or a folder that can only be read it says so clearly instead of leaving half-written files behind, also when it goes back after an update. If there is no room for the backup before an update, the bell says so. A damaged database (a dying memory card, for example) no longer replaces your good backups, here or on the network. PixxelSpool tells you, and as long as it runs you can restore a good one under Options. A damaged database can no longer be downloaded as if it were a good backup. If PixxelSpool no longer starts because of it, the README shows the way. The nightly backup also runs every day on laptops that are awake for only a few hours.
- **Updates on a Raspberry Pi:** a power cut while the program files are exchanged no longer leaves two versions mixed, the next start brings the earlier one back (from updates of 1.5 on). Without internet at the start the check for updates is tried again after half an hour, and the bell says when a security update could not install itself.
- **Updates:** two devices can no longer start one at the same time. Security updates that are released by themselves now come as a Docker image, too.
- **Power cut during the first start after an update:** the standard prices no longer stay on the old state. After restoring an older backup they are right at once.
- **When PixxelSpool runs for weeks:** a page left open in the background no longer fills the server's memory. A full print archive no longer holds up new prints, older prints keep their picture, and old copies of the program are removed after an update.
- **Damaged numbers** in a print file or from a sensor no longer keep the print archive or the page from loading.
- **Making the print archive smaller:** if the server does not answer, nothing is deleted.
- **Tapped twice:** a quick second tap no longer saves, books or prints anything twice, even on a slow server. Nor does it answer a question that has only just opened.
- **Enter in windows:** with Cancel or another button selected, Enter now does what that button does. Until now it always confirmed in windows with an input field, also when resetting. Holding Enter a little too long no longer answers the next question as well.
- **Settings:** two sensors, hints or sounds chosen quickly one after the other are both kept, a switch goes back when its change was refused, and a network backup that was refused at first is on once it is put right.
- **Windows on phone and computer:** marking text beyond the edge no longer closes the window, and a zoomed one can be moved with one finger. With the keyboard open, the list of the search ends above it.
- **“•••” menus** are no longer cut off by the window they open in, and Escape closes the menu before the window.
- **iPhone:** tapping the search no longer moves the page, and what a search in a window finds stands above the keyboard. As an app on the home screen, the top is sharp again in the dark, and the bar at the bottom stays in its place. The steps to put it there fit newer iPhones.
- **iPhone Duo:** when it was unfolded with the menu open, the page could no longer be scrolled.
- **Keyboard in the Home Assistant app:** it no longer covers the buttons of a window.
- **Sounds when opening:** on the iPhone the first tap sometimes played one.
- **Older iPads and iPhones (Safari before 16.4):** a spot that kept the page from loading there is fixed.
- **Many open tabs:** the seventh stayed white. Now only the visible ones keep a connection.
- **A slow server:** the start screen stays until the spools are there, and pages show quiet shapes instead of nothing while they load for the first time.
- **Faster, also on the go:** the first load sends about a third of the data. With 1,000 spools the page runs much smoother on a phone, and the moves for reorganizing are there right away.
- **Faster with many spools:** deleting 200 at once takes a moment instead of ten seconds, and Home Assistant gets its data several times faster.
- **When PixxelSpool doesn't start,** the console now says why, too: in `docker logs` and on the Raspberry Pi in `journalctl`. The Windows and Mac app tells you when another program has its port, instead of opening that program's page, and the installation on the Pi names the reason when a step fails.
- **Log:** a printer that is switched off is in it once instead of every 15 seconds.
- **Find models:** the explanation about Printables was out of date.

## [1.4.1-beta.3] – 2026-12-21

### Fixed
- **Push through Home Assistant:** the camera picture shows on the iPhone.

## [1.4.1-beta.2] – 2026-12-21

### Fixed
- Minor bug fixes.

## [1.4.1-beta.1] – 2026-12-21

**This is the beta of 1.4.1: more control over your printer, a pixel clock and new films.** New are **print options and calibration**, **skipping objects**
during a print, **print recordings**, a **pixel clock with AWTRIX NG** and a window when the **PixxelScale** has weighed a spool. The films in the
setup assistant and for the storage are made from scratch. Your spools, storages and settings stay.

### Added
- **Pixel clock with AWTRIX NG** (TC001 and TC002): it shows scanned spools with their slot, the weight on the PixxelScale, finished prints, notices, the print progress and the climate of the room, between its own apps. AWTRIX NG and all its apps stay on the clock. PixxelSpool finds it in your network, like the readers and the scale. In the window “NFC reader” you add it and choose what it shows, for how long and whether it makes a sound. AWTRIX NG is a project of its own by Blueforcer. Inspired by the TC002 of flotomation.
- **Print options and calibration:** the window “Control” now has the AI detections with their sensitivity, the build plate check, sounds and the detection of tangles and clumps, whatever your printer offers. You can also start a calibration there.
- **Skip objects** while a print runs: tap them on the picture of the build plate or choose them in the list, the rest goes on. The print needs at least two objects.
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

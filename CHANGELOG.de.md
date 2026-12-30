# Changelog – PixxelSpool

Format: [Keep a Changelog](https://keepachangelog.com/de/1.1.0/), Versionen nach [SemVer](https://semver.org/lang/de/)
(MAJOR.MINOR.PATCH: MAJOR = Umbau mit Datenmigration, MINOR = neue Funktion, PATCH = Fehlerbehebung).
Vorabversionen heißen `-alpha.N`, `-beta.N` und `-rc.N`; sie werden nur Installationen angeboten, die schon eine
Vorabversion nutzen oder es in den Optionen einschalten. Pi, Windows-App und Mac-App haben dieselbe Versionsnummer. Korrekturen
nur für die Apps bekommen die Nummer der aktuellen Version mit dem Zusatz `-patch.N`; der Pi bietet diese nicht an.

Der englische Changelog ist [CHANGELOG.md](CHANGELOG.md).

## [Unreleased]

### Neu
- **Dynamische Strompreise:** Ändert sich dein Tarif im Lauf des Tages? Wähle seinen Preis aus Home Assistant in den Optionen, unter dem Stromzähler. Ein Druck kostet dann, was der Strom währenddessen wirklich gekostet hat, das Trocknen im AMS auch. Die Karte des Drucks und die Statistik zeigen den Durchschnittspreis pro kWh. Der von Hand eingetragene Preis gilt, solange Home Assistant keinen liefert.
- **Filament und Strom:** Die Karte eines Drucks zeigt jetzt auch beides zusammen.

## [1.5.1] – 2026-12-29

### Neu
- **Medaillen:** 49 Stück für das, was du druckst, auch für deine bisherigen Drucke. 16 sind geheim, bis du sie hast. Du findest sie oben in der Statistik. Jede neue meldet die Glocke, auf Wunsch auch dein Handy (Optionen, ab Werk aus).
- **Gehäuse für den Handleser:** zum Selbstdrucken für den ESP32 DevKitC mit 38 Pins, mit oder ohne Summer. Zwei Teile, ohne Schrauben und Kleber. Die Dateien liegen auf [MakerWorld](https://makerworld.com/en/models/3960727), auch die Bauseite des Lesers führt dorthin. Eins für den XIAO kommt bald.
- **Rollen einlegen:** Fehlt beim Start eines Drucks ein Filament im AMS, führt dich PixxelSpool Rolle für Rolle durch: wo sie liegt, in welchen Platz sie kommt und welche dafür heraus muss, in 3D oder 2D. Was der Drucker erkennt, hakt sich selbst ab, und auf eine falsche Rolle weist es dich hin. Bei Rollen anderer Hersteller bekommt er Material, Farbe und Düsentemperatur von PixxelSpool.
- **Rollen für die nächsten Drucke:** Die Warteschlange sagt, welche Rollen für die nächsten Drucke ins AMS müssen, alles in einem Gang. Eine andere Rolle vom selben Filament ist auch in Ordnung.
- **Aufträge bearbeiten:** Tipp in der Warteschlange auf einen Druck und ändere Filament, Drucker, Startzeit, Stückzahl oder Druckeinstellungen. Dort steht jetzt auch, wo sein Filament liegt. Die Bilder zeigen die Farbe, die du wählst.
- **Was war los?** Nach einem Druck, der nicht fertig wurde, fragt die Karte des Druckers einmal nach dem Grund und gibt dir einen Tipp. In der Karte des Drucks kannst du ihn später nachtragen. Die Statistik zeigt, was am häufigsten schiefgeht und mit welchem Filament. Einen Druck aus der Warteschlange reihst du mit einem Tipp wieder ein.
- **Verkaufspreis:** Tipp auf die Kosten eines Drucks, und PixxelSpool schlägt vor, was er für jemand anderen kosten könnte: Filament, Strom und ein Betrag je Druckstunde. Du kannst den Preis ändern, zurücksetzen, kopieren und teilen.
- **Text für Claude:** Unter Aufträge › Projekt planen stellst du einen fertigen Text für Claude zusammen, für ein 3D-Modell in deinen Farben oder eine Frage zu deinem Filament. PixxelSpool verschickt selbst nichts. Idee von @mohoel.
- **Firmware aktualisieren:** Das Fenster eines Druckers erklärt, wie es geht. Im LAN-Modus kopiert PixxelSpool die Datei von Bambu Lab für dich auf den Drucker. Während der Installation siehst du, wie weit er ist, und PixxelSpool startet nichts auf ihm.
- **Trockenmittel im AMS:** PixxelSpool erinnert dich ans Wechseln, für jedes AMS alle paar Wochen. Du stellst es direkt am AMS ein (Regler neben seinem Namen). Wunsch von @mohoel.
- **Gelöschte Rollen wiederherstellen:** Das geht 30 Tage lang, mit Verlauf, Wiegungen und Drucken, gleich mit „Rückgängig“ oder später unter Lager › Gelöscht.
- **Bestellungen:** Du kannst jetzt mehr erfassen und nachtragen.
  - Jede Farbe des Katalogs, dieselbe Farbe mit Spule und als Refill, und Gratisrollen.
  - Bestellungen bei Bambu Lab ohne Filament auch ohne Rechnung.
  - Die Karte einer Rolle zeigt, mit welcher Bestellung sie kam, und du kannst sie nachträglich zuordnen.
  - Löschst du eine Rolle aus einer Bestellung, fragt PixxelSpool, ob Ersatz kommt.
- **Auspacken ohne Leser:** Tipp in einer Lieferung eine Farbe an, wenn ihre Rolle da ist, oder „Alles angekommen“. Auch beim Hinzufügen von Hand gehen jetzt mehrere Rollen auf einmal.
- **Wie lang dein Filament ist:** Die Statistik zeigt neben dem Gewicht die Länge, zum Beispiel „7,20 kg · 2,4 km“, geschätzt aus der Dichte des Materials. In Home Assistant gibt es dazu den Sensor „Filament verdruckt“ (mit der nächsten Version der Integration).
- **Reihenfolge in der Reserve:** Beim Verschieben im Lager legst du auch fest, in welcher Reihenfolge die Rollen einer Reserve stehen.
- **Externe Spulen:** In der Druckerkarte kannst du eine Rolle vom externen Halter abnehmen oder dort eine andere zuordnen. Beim Abnehmen erfährt es auch der Drucker. Bei zwei Haltern erscheinen beide, sobald an einem eine Rolle hängt.
- **Kalibrierung fertig:** Eine Mitteilung sagt dir, wenn der Drucker fertig kalibriert hat oder es nicht geklappt hat. Am Drucker gestartete Kalibrierungen, etwa die der Kameras am H2C, zählen nicht mehr als Druck.

### Geändert
- **Druck starten ohne Scrollen:** Das Fenster passt jetzt ganz auf einen Laptop, und die Knöpfe bleiben immer im Blick, auch am quer gehaltenen Handy.
- **Geöffnete Rollen zuerst:** Hast du mehrere Rollen einer Farbe, nennt PixxelSpool jetzt immer die schon geöffnete, auch aus der Reserve.
- **Rolle scannen:** Du siehst jetzt immer, was ein Scan ergeben hat.
  - Ist gerade ein Fenster offen, sagt PixxelSpool, welche Rolle es ist, mit „Zeigen“.
  - Zum Fehlerton des Lesers steht der Grund auf dem Bildschirm.
  - An der PixxelScale öffnet sich die Karte schon beim Piep, nicht erst nach der Messung.
  - „Automatisch einlagern“ ist bei Lieferungen von Anfang an eingeschaltet.
- **Klarere Meldungen:** Die Meldungen des Druckers duzen dich jetzt.
  - Vor der ersten Schicht steht „Vorbereitung“ statt „Druckt“, in der letzten Minute „gleich fertig“.
  - Auf der Pixeluhr steht „Stromausfall“ statt eines langen Satzes.
  - Was erledigt ist, verschwindet von selbst aus der Glocke.
- **Refill:** Nach einer leeren Spule fragt PixxelSpool nur noch, wenn welche vorrätig sind. Es fragt jetzt auch, wenn du ein Refill ohne AMS entnimmst.
- **Suche:** Die Reihenfolge der Wörter ist egal, „schwarz pla“ findet dasselbe wie „PLA Basic Schwarz“.
- **Was ist neu:** Was du auf einem Gerät gesehen hast, geht auf dem nächsten nicht noch einmal auf. Neues steht groß oben, Bekanntes klein am Ende.
- **Mitgezählt werden:** Ob du das möchtest, fragt PixxelSpool jetzt direkt nach „Was ist neu“. Ohne Antwort zählt nichts, und ein Nein bleibt ein Nein.
- **Schneller da:** Das merkst du auf langsamen Geräten und bei großem Lager.

### Behoben
- **Steckdose eines Druckers:** Nach einem Tipp konnte ihr Knopf zurückspringen, und der nächste Tipp schaltete dann falsch herum. Ein ausgeschalteter Drucker steht jetzt sofort als offline da und nicht erst nach einer halben Minute, bei einem eingeschalteten steht „Startet …“, bis er da ist. Während er druckt oder seine Firmware installiert, ist der Knopf weg. Wenn du unter Optionen › Home Assistant eine Steckdose auswählst, schaltet sie nicht mehr.
- **Beschädigte Datenbank:** Etwa nach einem Stromausfall bietet PixxelSpool jetzt die neueste heile Sicherung an, auch wenn es sonst gar nicht mehr starten könnte. Ohne dein Ja wird nichts eingespielt.
- **Richtige Farbe, richtiges Filament:** Einige Drucke konnten mit der falschen Rolle starten.
  - Ist das gewählte Filament nicht eingelegt, wird nicht mehr in der Farbe der Datei gedruckt.
  - Ersetzt du zwei Farben durch dasselbe Filament, werden beide damit gedruckt.
  - „Erneut drucken“ schlägt nicht mehr die Rolle einer anderen Farbe vor und fragt nicht nach einer, die nicht passen kann.
  - Braucht ein Druck mehr Farben, als Plätze da sind, sagt dir PixxelSpool das vorher.
  - Legst du am H2C eine Rolle ein, steht nicht mehr „Erst entladen“ da, während der Drucker sie noch liest.
- **Warteschlange:** Sie rechnet und startet zuverlässiger.
  - Sie startet nichts mehr, wofür das Filament klar nicht reicht, und zieht ab, was der laufende Druck noch braucht.
  - Liegt eine ähnliche Farbe im Platz, steht das dort, zum Beispiel „Gold statt Sonnenblumen-Gelb“.
  - Überschneiden sich zwei geplante Drucke, sagt sie es. Eine feste Startzeit bleibt stehen, auch wenn der Drucker zwischendurch aus ist.
  - „Archiv leeren“ löscht keine Dateien mehr, die dort noch warten.
- **Zwei Düsen und Filament Track Switch:** PixxelSpool merkt, wenn der Switch abgenommen ist, und startet keine Datei, die ihn braucht. Es startet auch nichts mehr von selbst, wofür eine Düse zwischen AMS und externer Spule wechseln müsste.
- **Rollen erkennen und einlagern:** Beim Scannen geht nichts mehr verloren.
  - Farben, die Bambu Lab auf den Tags unterschiedlich schreibt, werden erkannt, zum Beispiel PLA Matte Elfenbeinweiß.
  - Eine Rolle in unbekannter Farbe wartet, bis du sagst, welche es ist.
  - Nach einem Wechsel im AMS erscheint nicht mehr kurz die alte Rolle anstelle der neuen.
  - Ein freigehaltener Platz bleibt frei, bis die bestellte Rolle dort liegt. Ist ein vorgeschlagener inzwischen belegt, kommt der nächste freie.
- **Lieferungen und Bestellungen:** Rollen landen bei der richtigen Bestellung und bekommen ihren Preis.
  - Refill, Rolle mit Spule und Gratisrolle derselben Farbe werden nicht mehr verwechselt.
  - Eine Bestellung, die du erst nach dem Einlagern erfasst, bleibt nicht mehr „unterwegs“.
  - Eine Rolle zu viel im Paket zählt nicht mehr still für eine andere Bestellung.
  - PLA Translucent Lila und ASA Grau galten als nicht mehr erhältlich.
- **Mengen und Kosten:** In seltenen Fällen ging einer Rolle zu viel oder zu wenig ab, etwa nach einem Stromausfall mitten im Druck oder bei Dateien mit mehreren Platten. Beim Währungswechsel werden auch gelöschte Drucke und Rollen umgerechnet.
- **Statistik und Verlauf:** Die Zahlen passen jetzt überall zusammen.
  - Ein umbenannter Drucker steht nicht mehr doppelt da.
  - Ein Druck, der abgebrochen wurde, bevor etwas gedruckt war, zählt nicht als Fehldruck.
  - Ein Tipp auf einen Fehlergrund oder ein Projekt zeigt nur die Drucke des gewählten Zeitraums.
- **Zwei Leser oder Waagen direkt nacheinander gekoppelt:** Beim zweiten Gerät konnte die Kopplung fehlschlagen (gefunden von coyote1).
- **Home Assistant:** Ungeöffnete Rollen haben dort jetzt ihr volles Gewicht statt „unbekannt“ (aufgefallen durch PixxelVoice von @mohoel). Das Bild eines Drucks zeigt die Farben, in denen wirklich gedruckt wird.
- **Trocknen und Verschleiß:** Verbleibende Tage, Vakuumbeutel und die Druckstunden einer wieder eingebauten Düse stimmen jetzt. Nimmst du einen geplanten Druck zurück, hört das AMS auf zu trocknen.
- **Sicherung und Import:** Eine am Mac neu gepackte Sicherung lässt sich wiederherstellen. Beim Import aus Spoolman übernehmen Rollen ohne eigenen Preis den ihres Filaments, und von Excel gespeicherte Dateien werden gelesen.
- **Am Handy:** Die Leisten springen beim Scrollen am iPhone nicht mehr, und „Zurück“ verlässt nicht mehr die Seite, wenn du gerade einen Platz wählst.
- **„Lager einrichten“ war schwarz und zerrissen:** Es ist wieder ein normales Fenster.
- **Viele Kleinigkeiten:** Dazu kommen rund 40 kleinere Korrekturen, etwa bei Escape, Eingabefeldern, Preisen, Projekten und einzelnen Texten.
- **Zeilenumbrüche:** Auf Tablet und Handy brechen die Knöpfe eines Drucks, seine Kosten und sein Status nicht mehr mitten im Text um.

## [1.5.0] – 2026-12-27

**Eine neu gestaltete Oberfläche und Neues zum Zuschauen, Planen und Sparen.** Drucker, AMS und Leser stehen auf jedem Gerät **an derselben Stelle**. Der laufende Druck wächst **live in 3D**, Drucke starten **zur Wunschzeit** und trocknen vorher auf Wunsch ihr Filament,
fast leere Rollen werden **verwertet**, und mit einer Messsteckdose zeigt die Statistik die **Stromkosten**. Rollen, Lager und Einstellungen bleiben.

Was am Drucker etwas startet, einstellt oder trocknet, braucht die **erweiterte Steuerung** (Optionen › Geräte und Verbindungen).

### Neu
- **Live in 3D:** Der laufende Druck wächst Schicht für Schicht in seinen Farben, mit der Düse darüber. Was sie gerade gelegt hat, glüht und kühlt ab. Eine Gradient-Rolle zeigt ihren Farbverlauf. Die 3D-Ansicht im Archiv sieht genauso aus: runde Bahnen, Licht und Druckplatte.
- **Ein Film zum Start:** Nach dem Update kommt vor „Was ist neu“ ein Titelbild. Ein Tipp spielt den Film ab, mit Ton und in gut einer Minute. Du kannst ihn jederzeit überspringen und in „Was ist neu“ noch einmal ansehen.
- **Drucke zur Wunschzeit:** Ein Druck aus der Warteschlange startet von selbst, wann du willst. Vorher fragt PixxelSpool, ob die Druckplatte leer ist, auf Wunsch nur noch, wenn seit deiner letzten Bestätigung etwas gedruckt wurde. Es prüft vorher, ob Filament, Farbe und Düse passen und ob es reicht, und schreibt dir, solange du es noch richten kannst, bei Drucken über Nacht schon am Abend. Fehlt nur die gewählte Ersatzfarbe, entscheidest du, womit gedruckt wird. Er startet nicht, wenn seitdem etwas anderes gedruckt wurde, der Drucker beschäftigt ist oder einen Fehler meldet oder das Filament nicht passt, und du erfährst den Grund. Sitzt an der H2-Serie das Laser- oder Schneidmodul am Druckkopf, wartet er, bis du es abnimmst und die Druckplatte als leer bestätigst.
- **Rollen ohne Bambu-Tag:** Im Startfenster eines Drucks sagst du gleich dort, welche Rolle auf dem Platz liegt, die ohne Tag stehen oben. Hast du vor dem Einlegen ihren NFC-Aufkleber gescannt, hat die Meldung dazu einen Knopf für den Druck, der darauf wartet.
- **Erst trocknen, dann drucken:** Vor einem geplanten Druck trocknet das AMS auf Wunsch das Filament. Endet das Trocknen zu früh, bekommst du eine Meldung. Trocknungen im AMS, die lang und warm genug waren, zählen jetzt für die Rollen darin.
- **Reste verwerten:** Bei einer Rolle mit wenig Rest siehst du, für welche Drucke aus deinem Archiv sie noch reicht, dazu sieben kleine Teile, von PixxelSpool entworfen, als STL-Dateien. Weitere folgen.
- **Statistik › Strom:** Drucke und Trocknungen im AMS je Monat, mit kWh und Kosten. Dafür braucht der Drucker eine Messsteckdose in Home Assistant. Ein AMS mit eigenem Netzteil zählt mit, wenn es an einer eigenen Messsteckdose hängt.
- **Die PixxelScale lernt mit:** Daran, wie viel leichter Rollen nach dem Drucken sind, erkennt PixxelSpool, was deine Drucke wirklich verbrauchen und ob die Waage neu kalibriert werden muss. Eine Korrektur schlägt es nur vor.
- **Bei Schicht … Bescheid geben:** Wähle im laufenden Druck eine Schicht, und PixxelSpool meldet sich einmal, sobald sie erreicht ist. Praktisch bei einer kritischen Stelle.
- **Filament laden und entladen:** Die Druckerkarte zeigt, was gerade passiert, auch wenn du es am Drucker oder in Bambu Studio gestartet hast.
- **Push, wenn das Bett abgekühlt ist:** Eine zweite Mitteilung sagt, wann du den Druck entnehmen kannst. Nach ein paar Drucken weiß PixxelSpool, wie lange das dauert, und sagt es schon bei „Druck fertig“. Einschalten kannst du sie in den Push-Optionen.
- **Sterne und Schlagwörter für Drucke** zum Filtern und Suchen. Die Karte eines Drucks zeigt Designer und Lizenz, mit einem Hinweis, wenn er nicht verkauft werden darf.
- **NFC-Aufkleber öffnen die Rolle am Handy:** Leser und PixxelScale schreiben beim Verknüpfen einen Link auf NTAG-Aufkleber. Aufkleber, die du schon nutzt, bekommen ihn beim nächsten Auflegen. Auch eine Bambu-Rolle kann zusätzlich einen Aufkleber bekommen (**NFC-Aufkleber** in ihrem Menü, dort ist jetzt alles rund um den Aufkleber einer Rolle). Bambu-Tags und Tags mit eigenen Daten des Herstellers bleiben, wie sie sind. Dafür brauchst du die neue Firmware: Leser 0.5.7, PixxelScale neo 0.9.4.
- **Eine eigene Seite am Handy:** Ein angetippter Aufkleber oder ein gescanntes Etikett öffnet die Rolle groß, mit Rest, Platz und großen Knöpfen. **AMS zuweisen** zeigt jeden Platz deines AMS in der Farbe der Rolle, so hoch gefüllt, wie noch drauf ist: Platz antippen und Rolle einlegen.
- **Mehrere Rollen aus dem AMS:** Nach „Zurücklegen“ öffnet sich gleich die nächste. Ein Klick je Rolle, wie beim Auspacken einer Bestellung.
- **Mehr Knöpfe in den Mitteilungen der Home-Assistant-App,** auch auf der Apple Watch: „Zurückgelegt“, alle Rollen auf einmal zurückgelegt, nicht mehr erinnern, und „Ist leer“ für die Druckplatte vor einem geplanten Druck.
- **Kamera und Bild des Drucks in Home Assistant:** Beide sind Entitäten und zeigen sich auf den Dashboard-Karten (Integration 0.6.0). Die Karten sagen auch, warum ein Drucker pausiert, und zeigen die Feuchte im AMS und wenn Filament nicht reicht. Neue Ereignisse für Automationen: Druck gestartet, pausiert und fortgesetzt. Danke an mohoel für diese Ideen!
- **Drucker-Firmware:** Optionen › Geräte und Verbindungen zeigt, was installiert ist, und meldet, wenn es eine neuere gibt.
- **Externe Spule:** Filament lädst und entlädst du direkt auf der Druckerkarte.
- **Koppeln wie von Zauberhand:** Schalte einen neuen kabellosen Leser, eine PixxelScale neo oder eine Pixeluhr ein, und eine Karte erscheint, die sie mit einem Tipp verbindet. Schließt du sie, kommt sie nicht wieder. Das Gerät bleibt unter Optionen › Geräte und Verbindungen, dort lässt sich das auch ausschalten.
- **Dem Drucker antworten:** Hält er an und fragt, stehen die passenden Knöpfe direkt an der Meldung, in der Druckerkarte und in der Glocke: weiter, noch mal versuchen, ignorieren oder abbrechen.
- **AMS-Einstellungen:** automatischer Rollenwechsel, Einlesen beim Einlegen und beim Einschalten, Restmenge schätzen, je nachdem, was Drucker und AMS können. Das AMS lite hat weniger davon, am A1 dafür auch die Erkennung von Druck ins Leere.
- **Flussdynamik-Profile** anlegen, ändern und löschen, an Druckern mit einer Düse.
- **Welche Düse steckt drin:** Sag es A1, P1 und X1 nach einem Wechsel. Mit der neuesten Drucker-Firmware geht das nur am Bildschirm des Druckers.
- **Rechnungen und Belege in einer anderen Währung:** PixxelSpool fragt, was abgebucht wurde, und rechnet damit alle Preise um, auch eingelöste Credits. Die Bestellung merkt sich den ursprünglichen Betrag.
- **NFC-Aufkleber wiederverwenden:** Der Aufkleber bleibt an der Spule. Steck ein Refill darauf und scanne ihn: PixxelSpool fragt nach und legt die neue Rolle mit derselben Farbe an. Das geht auch, wenn du ihn auf eine andere Spule klebst, und im Fenster **NFC-Aufkleber** mit einem, der noch zu etwas anderem gehört.
- **Mit dem Finger, wie am Handy gewohnt:** Eine Rolle im Lager gedrückt halten und an ihren neuen Platz ziehen. In einer offenen Rolle oder Druckerkarte seitlich wischen, und die nächste kommt.
- **Farbliste kopieren** (Wunsch #9): dein ganzes Filament als Text, zum Beispiel für Claude. Unter Farben › •••.
- **Schonend trocknen:** Beim Trocknen im AMS von Hand gibt es neben „Normal“ jetzt „Schonend“, weniger heiß, dafür länger.
- **Mehr Druckoptionen:** was beim Öffnen der Tür passiert, Luft nach dem Druck reinigen, Dateien auf dem Drucker behalten und Schrittverluste ausgleichen, je nachdem, was der Drucker kann.
- **H2C:** Hotends im Hotend-Halter neu einlesen, auch wenn eine Kalibrierung das braucht, eine Reihe des Halters anheben oder ihn in die Mitte stellen.
- **Installationen zählen:** Ich möchte einfach wissen, wie viele das Projekt nutzen. Darum lädt PixxelSpool einmal pro Version eine winzige Datei von GitHub, und GitHub zählt die Downloads (je eine Datei für Home Assistant, Docker, Raspberry Pi, Windows und Mac). Aus deinem Lager wird nichts gesendet, GitHub sieht wie bei jedem Download die IP-Adresse. PixxelSpool fragt dich vorher, und ändern kannst du es jederzeit unter Optionen › Über › Datenschutz.

### Geändert
- **Drucker links (Computer, Tablet):** Eine schmale Leiste zeigt Fortschritt und Farben jedes Druckers. Ein Klick öffnet eine kleine Karte, der Knopf oben klappt die ganze Spalte auf. Die Seite gleitet dabei mit.
- **Drucker am Handy:** eine Leiste über dem Menü statt einer eigenen Seite. Drucker, Details, Rolle und Leser öffnen sich als dieselbe Karte und lassen sich wegwischen.
- **„Zurück“ im Browser oder am Handy** schließt zuerst, was gerade offen ist, und verlässt erst dann die Seite.
- **Neue Installationen** starten hell oder dunkel, so wie das Gerät eingestellt ist.
- **Wiegen in der Rollenkarte:** Auf die PixxelScale gelegt, öffnet sich die Rolle mit ihrem Platz. Dann wächst die Karte und zeigt live das Gewicht, den Rest und den Unterschied. Ein Fenster springt nicht mehr auf.
- **Wann das Filament trocknen muss:** Liegt eine Rolle trocken, zeigt ihre Karte keine Tage mehr, nur dass Trocknen nicht nötig ist. Danke an mohoel für den Hinweis!
- **Druckstart** wie aus Bambu Studio: Kalibrierung auf Auto und die Druckplatte der Datei. Beim H2C entscheidet der Drucker, welches Hotend welches Filament druckt.
- **PixxelScale am Drucker:** Eine aufgelegte Rolle wird erst nur gewogen. Zur externen Spule wird sie nach 15 Sekunden oder sobald sie geladen ist. Nimmst du sie ab, ist der Halter nach wenigen Sekunden leer, und nach 5 Minuten gilt sie als zurückgelegt. Beide Zeiten lassen sich einstellen.
- **Waage und Pixeluhr** zeigen den Platz sofort beim Scannen, danach Gewicht und Platz im Wechsel.
- **Mehrere entnommene Rollen auf der Pixeluhr:** Sie wechseln sich in einer Anzeige ab. Erst leuchtet die ganze Uhr in der Farbe der Rolle, mit ihrem Namen, dann siehst du den Platz und wo er in deinem Lager ist. Eine zurückgelegte verschwindet sofort.
- **Glaseffekt bei Umschaltern** ist jetzt überall aus. Wer ihn mag, schaltet ihn unter Optionen › App › Bewegung und Effekte wieder ein.
- **Eine Kalibrierung** heißt jetzt „Kalibrierung läuft“ und zeigt, wie lange sie höchstens noch dauert, auf der Druckerkarte, der Pixeluhr und in Home Assistant.
- **Das Fenster „NFC-Leser“** hat Bilder der Geräte und weniger Text.
- **Neue Startanimation und neue Töne:** warme, kurze Klänge für gescannt, gewogen, eingelegt, Druck fertig, Hinweis und Fehler. Anhören kannst du sie unter Optionen › App, dort lässt sich unter „Bewegung und Effekte“ auch die Startanimation ausschalten.
- **Alles gleitet ruhiger:** Listen und Abschnitte klappen ohne Sprung, ausgewählte Rollen bekommen einen Haken, und leere Seiten sagen, was dort erscheint und wie du anfängst.
- **Aufträge:** am Handy alle Werkzeuge in einer Liste, ein großer Knopf zum Starten in der Warteschlange und klare Hinweise, wenn eine Liste leer ist oder nicht lädt.
- **Druckdateien hochladen:** Die Datei steht sofort in der Warteschlange und zeigt, wie weit sie ist. Du kannst abbrechen und es nach einem Fehler noch mal versuchen.
- **Uhrzeit für einen Druck:** Tag und Uhrzeit wählst du an Rädern wie am Handy, das Ende steht gleich darunter.
- **Druckdateien mit mehreren Platten:** Beim Hinzufügen zur Warteschlange wählst du die Platten nach ihrem Bild, anfangs alle; jede wird ein eigener Eintrag. Auch eine Datei, die Bambu Studio an den virtuellen Drucker sendet, bringt alle Platten mit (bisher nur die erste).
- **Druckwarteschlange:** Jeder Eintrag ist eine ruhige Karte: was als Nächstes passiert in einer Zeile, Hinweise mit ihrem Knopf darunter, alles andere hinter „…“.
- **Farbe oder Rolle auswählen** für einen AMS-Platz oder ein unbekanntes Tag: eine Liste mit den Farben und einer Suche statt eines langen Auswahlfelds.
- **Fenster zum Ausfüllen** (Bestellungen, Pakete, Teile, Lieferanten, andere Marken, Drucker, Pixeluhr, Sicherung, Kennwort) sind eine ruhige Karte mit Zeilen: links der Name, rechts der Wert. Der Titel bleibt beim Scrollen oben. Etikettenseite und Inventur-Abgleich ziehen mit, die Etikettenseite auch im dunklen Design. Preise unter Einkauf › Einstellungen gelten, sobald du das Feld verlässt.
- **Die Suche** zeigt zuerst deine Rollen, danach die Farben, die du nicht hast. Ein Tipp öffnet die Farbe.
- **Die Glocke** ordnet nach Heute, Gestern und Früher. Was am selben Tag mehrmals kam, steht nur einmal da.
- **Texte in allen Sprachen** durchgesehen: ein Wort je Sache, klarere Sätze, besonders auf Spanisch, Französisch und Niederländisch.
- **Mit der Tastatur:** Pfeiltasten gehen durchs Lager, Tab bleibt im offenen Fenster, und nach dem Schließen bist du wieder an derselben Stelle.
- **Besser lesbar und bedienbar:** mehr Kontrast bei Texten und Knöpfen, größere Flächen für den Finger und Ansagen für Bildschirmleser. „Kontrast erhöhen“ am Gerät wirkt auch hier, „Transparenz reduzieren“ in Chrome und Edge. Mit hohem Kontrast unter Windows bleiben die Farben deiner Rollen sichtbar.
- **Einrichtungsassistent:** Schritt für Schritt, zuerst Lager und Drucker. Nach einem Neuladen geht es dort weiter, wo du warst. Ein leeres Lager sagt dir, wie du anfängst.
- **Optionen am Handy** zeigen alle sechs Bereiche auf einen Blick, Einkauf, Farben und Statistik passen in jede Breite. „Heute“ zeigt am Handy die zwei wichtigsten Hinweise, den Rest mit einem Tipp.
- **Optionen neu sortiert:** Etiketten haben einen eigenen Platz, alle Warnungen zum Filament stehen zusammen, und unter „Töne“ geht es nur noch um Töne. Die Suche findet auch andere Wörter für dasselbe, zum Beispiel „Dunkelmodus“ oder „Lautstärke“.
- **Einheitliche Symbole:** Dasselbe hat überall dasselbe Symbol, alle sind gleich gezeichnet. Wiegen, leere Rolle, Sicherung und Fernzugriff haben klarere.
- **Feuchte-Grenze des AMS:** Das Feld erklärt sich selbst. Leer heißt, das geladene Material entscheidet.
- **Vier Drucker und mehr:** Zugeklappte Druckerkarten sind jetzt kompakt: Fortschritt, Restzeit und alle Rollen auf wenigen Zeilen. So passen alle auf den Bildschirm.
- **Erweiterte Steuerung neu erklärt:** was du ohne Cloud gewinnst und was sich ändert, auf einen Blick, im Assistenten, in den Optionen und einmal nach dem Update.
- **Ein ausgeschalteter Drucker** ist jetzt „Nicht erreichbar“ statt eines Fehlers, mit der Zeit, wann er zuletzt gesehen wurde. Unter Optionen › Geräte und Verbindungen stehen bei ihm zwei Tipps, was du prüfen kannst, und ein Knopf „Erneut verbinden“.
- **Nach einem Update** laden offene Seiten auf anderen Geräten die neue Version von selbst, sobald dort niemand mittendrin ist.

### Behoben
- **Sicherheit:** Ohne App-Kennwort konnte eine fremde Webseite im selben Browser einzelne Aktionen auslösen, etwa eine Rolle auf leer setzen. Eine präparierte fremde Sicherung kann beim Zurückspielen weder das App-Kennwort entfernen noch Code in die Seiten bringen, und präparierte 3MF-Dateien, PDF-Belege, Meldungen oder Videos legen PixxelSpool nicht mehr lahm. Das Token für Home Assistant geht nur noch an die eingetragene Adresse.
- **Sicherung per FTPS:** PixxelSpool merkt sich den Server. Antwortet ein anderer, bekommt er weder Kennwort noch Sicherung, und du wirst gefragt.
- **Anmeldung:** Erst über https und dann über http angemeldet, führte das richtige Kennwort zurück zur Anmeldung. Sperren nach falschen Kennwörtern dauern jetzt so lange wie angegeben, auch wenn inzwischen die Uhr gestellt wird. Die Anmeldeseite zeigt jetzt auch für Docker, wie du ein vergessenes Kennwort zurücksetzt.
- **Steuerung des Druckers:** Hängt die Verbindung beim Start, läuft ein Druck nicht mehr doppelt. Wechselst du Rolle oder Düse, während die Datei noch unterwegs ist, startet er nicht mit dem Falschen. Schalter zeigen sofort, was gilt, und eine lange offene Rückfrage trifft nie einen späteren Druck.
- **Druckwarteschlange:** Mehrere Exemplare gehen sofort auch an den zweiten freien Drucker, mit einem Tipp. Ein Druck, der schon beim Vorbereiten endet, wartet wieder.
- **Warteschlange:** Scheitert ein Druck vor der ersten Schicht, kommt seine Kopie sicher zurück. Beginnt oder endet ein Druck, zeigt die Seite das in Sekunden.
- **Nach einem Druck** zeigen „Heute“ und die Reste sofort, was verbucht wurde, auch auf anderen offenen Seiten.
- **Ein Druck, der endet, während PixxelSpool neu startet** (etwa bei einem Update), wird danach gebucht, bis zu einem Tag später.
- **Endet ein Druck, während der Drucker nicht erreichbar ist,** steht er mit der Zeit im Verlauf, zu der er fertig war.
- **Verbindung weg zwischen zwei Drucken:** Endet ein Druck und beginnt der nächste, während der Drucker nicht erreichbar ist, wird der neue jetzt mit seinen eigenen Plätzen, Mengen und seiner eigenen Dauer gebucht.
- **Ende eines Drucks nicht gesehen:** War der Drucker länger nicht erreichbar und der nächste Druck läuft schon, sagt die Glocke jetzt, dass der alte nicht verbucht ist. Ein Tipp öffnet seine Rolle.
- **Drucker lange nicht erreichbar:** Ein alter Druck wird danach nicht mehr mit einem veralteten Stand als abgebrochen gebucht.
- **Ein Druck um Mitternacht** wird nicht mehr in seltenen Fällen doppelt gebucht.
- **Ein abgebrochener Druck** zählt, was gedruckt wurde, auch wenn der Drucker danach 0 % meldet.
- **Falsche Rolle beim Nachlegen geraten:** Liest das AMS den Chip erst nach dem Druck, wandert die Menge jetzt zur richtigen Rolle.
- **Neue Rolle erst nach dem Druck aufgenommen:** Was schon von ihr gedruckt wurde, geht jetzt an sie, damit stimmen auch die Kosten. Eine Bambu-Rolle erkennt PixxelSpool dabei bis zu 30 Tage zurück an ihrem Tag.
- **Rolle entnommen, ohne dass PixxelSpool es sah:** Ihre Drucke bleiben auf ihr gebucht.
- **Gewogen, während der Drucker nicht erreichbar war:** Der fertige Druck wird nicht mehr teilweise doppelt abgezogen.
- **Rolle während des Drucks gelöscht:** Der Druck wird nicht mehr auf die nächste neue Rolle gebucht.
- **Rolle während des Drucks gewechselt und als leer markiert:** Holst du sie zurück, fehlt ihr, was der Druck von ihr genommen hat. Bisher war sie wieder so voll wie vorher.
- **Dieselbe Datei noch einmal gestartet,** diesmal aus einem anderen Platz: Der Druck wird auf die Rolle gebucht, die wirklich gedruckt hat.
- **Dieselbe Datei auf zwei Druckern im selben Moment gestartet:** Beide Drucke werden gebucht, bisher fehlte einer.
- **A1 gleich nach dem Start nicht erreichbar:** Der Druck geht trotzdem von der richtigen Rolle ab.
- **A1 mitten im Druck ausgeschaltet:** Druckt er danach weiter, geht der Druck trotzdem von der richtigen Rolle ab. Bisher galt er als neuer Druck, und sein Filament konnte von einer anderen Rolle abgehen. Auch dein Name für den Druck, sein Projekt und sein Bild bleiben.
- **Datei mit mehreren Platten:** Startet PixxelSpool mitten im Druck neu, zählt weiter die Platte, die gedruckt wird.
- **Datei mit gleichem Namen auf dem Drucker:** Gebucht wird die Datei, die PixxelSpool geschickt hat, auch nach einem Neustart mitten im Druck. Bisher konnte es eine ältere sein, mit falschen Mengen und falschem Bild.
- **H2 mit zwei externen Rollen:** Was von der linken gedruckt wird, geht jetzt von ihrer Rolle ab.
- **Externe Rolle:** Der Druck geht auch dann von ihr ab, wenn der Drucker ihren Halter anders nummeriert.
- **Kleine Mengen** gehen jetzt von der Rolle ab. Bisher verschwanden wenige Zehntel Gramm je Druck beim Runden.
- **Gewogene Mengen** eines Fehldrucks gehen genau so von der Rolle ab, wie du sie einträgst.
- **Strom eines Drucks** und die Frage nach den Resten fehlen nicht mehr, wenn die Datenbank am Ende eines Drucks kurz gesperrt ist.
- **Drucker eingeschaltet:** Bis sich alle AMS gemeldet haben, behalten die Rollen ihren Platz. Von Hand zugeordnete konnten ihn dabei verlieren, dann ging der nächste Druck von keiner Rolle ab. Dasselbe konnte passieren, wenn PixxelSpool neu startet.
- **Drucker mit zwei Düsen:** Warteschlange und Taster nehmen nur noch ein AMS an der Düse, für die die Datei gemacht ist. Auch das Startfenster wählt so, bei externen Rollen genauso, und fragt nach, wenn du die andere Seite nimmst. Geht eine Rolle zu Ende, zählt der Rest auf die, die an derselben Düse weiterdruckt. Als druckend steht nur noch die Rolle der Düse, die gerade arbeitet, auch in Home Assistant und auf der Uhr.
- **Düse und Filament passen nicht zusammen:** Die Warnung bei Edelstahl- und 0,2-mm-Düsen erscheint jetzt auch wirklich.
- **Ein abgestecktes AMS** verschwindet nach zwei Minuten, und ein neuer Drucker am selben Eintrag zeigt nicht mehr, was im alten geladen war.
- **Modell des Druckers:** Die Seriennummer entscheidet, ein H2C heißt nicht mehr „H2C H2D“.
- **Befehle, die der Drucker ablehnt,** zeigen seinen eigenen Grund, und eine Kalibrierung, die nicht startet, sagt das.
- **Das Fenster „Steuerung“** folgt dem Drucker, solange es offen ist: Temperaturen laufen mit, und bei einer Kalibrierung oder einem Druck verschwinden Achsen und Extruder sofort. Eine laufende Kalibrierung steht darin, mit der Zeit, die sie höchstens noch braucht.
- **Objekte überspringen** geht auch am A1.
- **Schneid- und Lasermodul (H2-Serie):** Das Anbringen des Moduls zählt nicht mehr als fertiger Druck, und die Rückfragen beim Schneiden kommen nicht mehr als Fehler. Gemeldet wird, was einen Druck oder das Filament betrifft, und Feuer. Mit aufgesetztem Modul lässt sich kein Druck mehr starten, auch nicht aus dem Startfenster.
- **Temperaturen von Hand** gehen nur noch so hoch, wie es das Modell deines Druckers erlaubt.
- **A2L:** Hoch und runter, vor und zurück gehen in die richtige Richtung, und Lüfter, Kamera und AMS lite stimmen.
- **Kamera:** Nach einem Ausfall oder Neustart kommt das Livebild von selbst zurück, und du siehst den Grund. Bisher konnte minutenlang ein altes Bild dastehen, als wäre es live.
- **Zeitraffer:** Das Video eines Drucks, der gleich nach einem anderen begann, steht beim richtigen Druck. Löschst du die geholten Videos, bleiben die erhalten, die auf keinem Drucker mehr liegen, und „Erneut versuchen“ klappt, sobald die Aufnahme fertig ist.
- **Drucke mit gleichem Namen** von der SD-Karte oder aus dem Netzwerk behalten jeweils ihr eigenes Bild.
- **Druckermodelle, die PixxelSpool noch nicht kennt:** Die Temperaturen bleiben vorsichtig, hoch und runter fehlen, und eine Datei für ein anderes Modell startet dort nicht von selbst.
- **Steckdose ausschalten** fragt auch direkt nach dem Start eines Drucks nach.
- **Falscher Zugangscode:** Beim Einrichten eines Druckers steht jetzt genau das da.
- **Einrichtung am Handy:** Das Feld, in das du tippst, steht über der Tastatur, und das Ergebnis von „Verbindung prüfen und speichern“ ist gleich zu sehen. Der QR-Code für das Handy öffnet dein Lager statt der Einrichtung.
- **Taster am Drucker** gehen wieder, nachdem Home Assistant ohne Vorwarnung ausgefallen war, etwa nach einem Stromausfall.
- **Home Assistant:** Ein Schalter oder Sensor, dessen Name nur eine Zahl ist, legt Klima, Steckdosen und Zähler nicht mehr lahm.
- **Virtueller Drucker:** Eine beschädigt angekommene Datei kommt nicht mehr in die Warteschlange.
- **Zwei Geräte gleichzeitig:** Was du auf dem einen änderst, überschreibt nicht mehr, was auf dem anderen gespeichert wurde: beim Tauschen und Aufräumen, bei Lagern, Bestellungen, Einkäufen, Reklamationen, Lieferanten, eigenen Marken, Tags, Ersatzteilen, Verbrauch, Sensoren und Steckdosen.
- **Offene Seiten bleiben aktuell:** Die Farbkarte zählt Bestand und Fehlmenge neu, und von Hand eingetragene Mengen, gelöschte Drucke, Trocknen und Preis einer Rolle erscheinen sofort auf allen Geräten. Der Einkauf zeigt Bestellungen von anderen Geräten sofort.
- **Rollen von Hand verschieben:** Wird eine Rolle inzwischen auf einem anderen Gerät bewegt, entfällt der geplante Tausch mit ihr, und PixxelSpool sagt es. Bisher konnte die andere Rolle in der Reserve landen. Eine Rolle, die dort als leer markiert wurde, bleibt leer.
- **Aufräumen:** Eine Spule, die schon in der Reserve liegt, hält „Ausgeräumt“ nicht mehr für alle anderen auf.
- **Lager und Spoolman:** Werden Plätze umbenannt, während eine Rolle im AMS ist, landet sie danach nicht mehr im falschen Lager. Aufräumen kommt mit einer Farbe in zwei Lagern zurecht, und kaputte Antworten von Spoolman enden nicht mehr in einem Fehler. Beim Import aus Spoolman bleibt der Rest einer Rolle auf das Gramm genau.
- **PixxelScale:** Nach dem Löschen von Rollen oder dem Zurücksetzen des Lagers landet ihr Gewicht nicht mehr auf einer fremden neuen Rolle.
- **Gelöschte Rollen:** Ihre Meldungen gehen mit, eine neue Rolle mit derselben Nummer meldet sich wieder, wenn sie fast leer ist. Nach einem erneuten Import aus Spoolman öffnet ein Aufkleber die richtige Rolle.
- **Neue Farben** übernehmen keine Gramm mehr von einer gelöschten.
- **Gelöschte Rollen im Druckverlauf:** Änderst du die Mengen eines Drucks, bleiben Farbe und Kosten der gelöschten Rolle stehen, und die Suche findet sie weiter.
- **Mengen eines Drucks:** Ein Vertipper wie „-5“ löscht nicht mehr alle Mengen, PixxelSpool sagt es.
- **Druckdateien:** Lange Namen und solche mit Zeichen wie ? oder : lassen sich senden. Projekte ohne Druckdaten gelten nicht mehr als druckbar, und die Suche findet auch Dateinamen mit Umlauten von einem Mac.
- **Feuchte-Grenze für PCTG** im AMS ist jetzt 30 % wie bei PETG.
- **Feuchtigkeit bei mehreren Druckern:** Haben zwei Drucker ein „AMS 1“, zeigt „Heute“ beide Warnungen und nennt den Drucker dazu. Bisher fehlte die zweite.
- **Feuchtigkeit im AMS** bleibt auch aktuell, wenn der Drucker nichts tut.
- **Reichweite des Bestands** stimmt auch in den ersten drei Monaten.
- **Etiketten:** Wer das Ziel des QR-Codes umstellt, während die Codes laden, bekommt nicht mehr die Codes anderer Rollen. Ein langer Farbname macht die Schrift nicht mehr auf allen Etiketten winzig. Das PDF vieler Etiketten braucht viel weniger Speicher.
- **Kosten und Preise:** Belege mit Nettopreisen stimmen auf den Cent, ein früh abgebrochener Druck hat wieder Kosten, und nach einer geschenkten Rolle wird nicht mehr 0 als Preis vorgeschlagen. Trägst du den Preis einer Rolle später ein, änderst oder löschst du ihn, stimmen die Kosten ihrer Drucke sofort überall.
- **Bestellungen nach der Lieferung berichtigen:** Kam eine andere Farbe als bestellt, oder mehr davon, zählen die Rollen, die schon da sind, jetzt zur Bestellung und bekommen ihren Preis. Bisher blieben sie für immer unterwegs. Nimmst du beim Auspacken eine Farbe heraus, gilt sie nicht mehr als erkannt, und eine gelöschte eigene Farbe behält in der Bestellung Namen und Preis.
- **Aufräumen ohne Reserve** klappt auch, wenn eine Farbe doppelt in einem Lager liegt.
- **Abgemeldet, während ein Fenster offen ist:** Die Kennwortseite liegt jetzt davor und nicht mehr dahinter.
- **Etiketten:** Kommen die QR-Codes nicht, sagt PixxelSpool es und druckt nicht ohne sie.
- **Mengen eines Drucks von Hand:** „12,5“ gilt jetzt in jedem Browser als zwölfeinhalb. War der Browser nicht in der Sprache von PixxelSpool, konnten daraus 125 g werden.
- **PixxelSpool nicht erreichbar:** Sicherungen, Importe, Rechnungen und Belege sagen das in deiner Sprache.
- **Dieselbe Farbe zweimal in einer Bestellung** (als Spule und als Refill, oder eine davon gratis): Die Einkaufsliste wartet jetzt auf alle Rollen.
- **Bestellung mit derselben Farbe als Spule und als Refill:** Nach dem Bearbeiten stimmen die Preise der Rollen wieder mit dem überein, was du bezahlt hast.
- **Neustart von PixxelSpool gleich nach dem Start eines Drucks:** Es geht kein zweiter Start an den Drucker, und beginnt er nicht, wartet die Kopie in fast allen Fällen wieder in der Warteschlange.
- **A1:** Ein Druck, den du kurz nach einem anderen am Bildschirm startest, geht nicht mehr von dessen Rolle ab.
- **Scans verwerfen** nach einer vollständigen Lieferung: Die Rollen sind wieder unterwegs und bekommen beim nächsten Scannen ihren Preis und ihre Bestellung.
- **Bestellungen über zehn Millionen** (Rupiah, Dong, Won) behalten ihre Summe.
- **Strompreis mit drei Nachkommastellen** (etwa 2,345) wird richtig übernommen.
- **Einkaufsliste:** Beim Teilen zählt mit, was bis zum Mindestbestand fehlt.
- **Andere Sprachen und Einheiten:** Meldungen, Push, Bestellungen und ihr Export nennen Farben und AMS-Plätze in der gewählten Sprache. Preise in Won, Yen, Forint, Złoty oder Kronen werden angenommen. Mit Unzen wird aus 1000 g nicht mehr 1001 g, und Drucknamen bleiben, wie sie sind.
- **Nachts bleibt das Handy still:** Luftfeuchte im Lager, „Trocknen empfohlen“, ein Update und eine fehlgeschlagene Sicherung melden sich morgens ab 8 Uhr statt um Mitternacht.
- **Meldungen:** Ein Druck, den du abbrichst, kommt nicht mehr als Druckerfehler. Ein Fehler, der nach mehr als 12 Stunden wiederkommt, wird noch einmal gemeldet. Ein Tipp auf eine Push-Nachricht öffnet auch bei Akku, Budget, Sicherung und Update die richtige Stelle. Hält ein Druck an derselben Stelle noch einmal an, sagt PixxelSpool es wieder, ebenso eine Pause, die während eines Neustarts begann. Bei mehreren Druckern öffnet ein Tipp den richtigen, auch wenn PixxelSpool zu war und die Verbindung langsam ist, und Gelesenes ist auf allen offenen Geräten gelesen.
- **„Rolle leer“ als Nachricht** öffnet bei mehreren Druckern immer die richtige Rolle.
- **Push:** Der Schalter „Auf diesem Gerät“ ist aus, wenn PixxelSpool das Gerät nicht mehr kennt.
- **Home Assistant** bekommt bei einer Kalibrierung kein „Druck fertig“ mehr.
- **Home Assistant länger nicht erreichbar:** Alte Messwerte zählen nach 10 Minuten nicht mehr, und Erinnerungen kommen nicht verspätet, wenn die Rolle schon zurück ist.
- **Sicherungen** werden ganz wiederhergestellt oder gar nicht. Scheitert die nächtliche, steht das in der Glocke, und die im Netzwerk läuft trotzdem. Zwei Geräte können nicht mehr gleichzeitig eine zurückspielen.
- **Sicherung eingespielt, während gedruckt wird:** Der Druck wird jetzt auf den Rollen aus der Sicherung gebucht, und kein alter noch einmal.
- **Sicherungen im Netzwerk:** Nutzen zwei PixxelSpool denselben Ordner, löscht jedes nur noch seine eigenen alten Sicherungen.
- **Auf einem neuen Gerät:** Auch eine Sicherung ohne Zugangsdaten weiß jetzt, welche Rollen und Drucke zu welchem Drucker gehören.
- **Wenn PixxelSpool nicht speichern kann:** Ist der Speicher voll oder der Ordner schreibgeschützt, sagt es das klar, statt halbe Dateien zu hinterlassen, auch beim Zurückgehen nach einem Update. Fehlt vor einem Update der Platz für die Sicherung, steht es in der Glocke. Eine beschädigte Datenbank, etwa durch eine sterbende Speicherkarte, ersetzt deine guten Sicherungen nicht mehr, auch nicht im Netzwerk. PixxelSpool sagt Bescheid, und solange es läuft, spielst du in den Optionen eine gute ein. Eine beschädigte Datenbank lässt sich nicht mehr herunterladen, als wäre sie eine gute Sicherung. Startet PixxelSpool ihretwegen nicht mehr, steht der Weg in der README. Die nächtliche Sicherung läuft auch auf Laptops, die nur ein paar Stunden am Tag wach sind, jeden Tag.
- **Updates auf dem Raspberry Pi:** Fällt beim Austausch der Programmdateien der Strom aus, bleiben nicht mehr zwei Versionen gemischt zurück, der nächste Start holt die frühere zurück (ab Updates von 1.5 aus). Ohne Internet beim Start wird nach einer halben Stunde neu nach Updates gesucht, und die Glocke sagt es, wenn ein Sicherheitsupdate sich nicht von selbst installieren ließ.
- **Updates:** Zwei Geräte können nicht mehr gleichzeitig eines starten. Sicherheitsupdates, die von selbst erscheinen, gibt es jetzt auch als Docker-Image.
- **Stromausfall beim ersten Start nach einem Update:** Die Standardpreise bleiben nicht mehr auf dem alten Stand. Nach dem Einspielen einer älteren Sicherung stimmen sie sofort.
- **Wenn PixxelSpool wochenlang läuft:** Eine Seite, die im Hintergrund offen bleibt, braucht keinen Arbeitsspeicher mehr auf dem Server. Ein volles Druckarchiv hält neue Drucke nicht mehr auf, ältere Drucke behalten ihr Bild, und nach einem Update verschwinden alte Kopien des Programms.
- **Kaputte Zahlen** in einer Druckdatei oder von einem Sensor verhindern nicht mehr, dass Druckarchiv oder Seite laden.
- **Druckarchiv verkleinern:** Antwortet der Server nicht, wird nichts gelöscht.
- **Doppelt getippt:** Ein schneller zweiter Tipp speichert, bucht oder druckt nichts mehr zweimal, auch wenn der Server langsam ist. Er beantwortet auch keine Rückfrage, die gerade erst aufgegangen ist.
- **Eingabetaste in Fenstern:** Steht die Auswahl auf „Abbrechen“ oder einem anderen Knopf, macht die Eingabetaste jetzt genau das. Bisher bestätigte sie in Fenstern mit Eingabefeld immer, auch beim Zurücksetzen. Wer sie etwas zu lang hält, bestätigt damit nicht mehr gleich die nächste Rückfrage.
- **Einstellungen:** Zwei schnell nacheinander gewählte Fühler, Hinweise oder Töne bleiben beide erhalten, ein Schalter springt zurück, wenn seine Änderung abgelehnt wurde, und eine zuerst abgelehnte Netzwerksicherung ist nach der Berichtigung auch an.
- **Fenster auf Handy und Computer:** Text über den Rand hinaus markieren schließt das Fenster nicht mehr, und ein vergrößertes lässt sich mit einem Finger bewegen. Bei offener Tastatur endet die Liste der Suche darüber.
- **„•••“-Menüs** werden nicht mehr vom Fenster abgeschnitten, in dem sie aufgehen, und Escape schließt erst das Menü, dann das Fenster.
- **iPhone:** Beim Antippen der Suche springt die Seite nicht mehr, und Suchtreffer in Fenstern stehen über der Tastatur. Als App auf dem Home-Bildschirm ist der Kopf im Dunkeln wieder scharf, und die Leiste unten bleibt an ihrer Stelle. Die Anleitung dafür passt zu neueren iPhones.
- **iPhone Duo:** Wurde es mit offenem Menü aufgeklappt, ließ sich die Seite nicht mehr wischen.
- **Tastatur in der Home-Assistant-App:** Sie verdeckt die Knöpfe eines Fensters nicht mehr.
- **Töne beim Öffnen:** Am iPhone war beim ersten Tippen manchmal ein Ton zu hören.
- **Ältere iPads und iPhones (Safari vor 16.4):** Eine Stelle, an der die Seite dort nicht laden konnte, ist behoben.
- **Viele offene Tabs:** Der siebte blieb weiß. Jetzt halten nur die sichtbaren eine Verbindung.
- **Langsamer Server:** Der Startbildschirm bleibt, bis die Rollen da sind, und Seiten zeigen beim ersten Laden ruhige Flächen statt nichts.
- **Schneller, auch von unterwegs:** Beim ersten Laden geht nur noch rund ein Drittel der Daten über die Leitung. Mit 1.000 Rollen läuft die Seite auf dem Handy deutlich flüssiger, und das Umräumen ist sofort berechnet.
- **Schneller bei vielen Rollen:** 200 auf einmal löschen dauert einen Moment statt zehn Sekunden, und Home Assistant bekommt seine Daten um ein Mehrfaches schneller.
- **Startet PixxelSpool nicht,** steht der Grund jetzt auch in der Konsole, also in `docker logs` und auf dem Raspberry Pi in `journalctl`. Die Windows- und Mac-App sagt, wenn ein anderes Programm ihren Port belegt, statt dessen Seite zu öffnen, und die Installation auf dem Pi nennt den Grund, wenn ein Schritt nicht klappt.
- **Protokoll:** Ein ausgeschalteter Drucker steht einmal darin statt alle 15 Sekunden.
- **Modelle finden:** Die Erklärung zu Printables war überholt.

## [1.4.1-beta.3] – 2026-12-21

### Behoben
- **Push über Home Assistant:** Das Kamerabild wird auf dem iPhone angezeigt.

## [1.4.1-beta.2] – 2026-12-21

### Behoben
- Kleinere Fehlerbehebungen.

## [1.4.1-beta.1] – 2026-12-21

**Das ist die Beta von 1.4.1: mehr Kontrolle über deinen Drucker, eine Pixeluhr und neue Filme.** Neu sind **Druckoptionen und Kalibrierung**, **Objekte überspringen**
während des Drucks, **Druckaufnahmen**, eine **Pixeluhr mit AWTRIX NG** und ein Fenster, wenn die **PixxelScale** eine Rolle gewogen hat. Die Filme im
Assistenten und zum Lager sind komplett neu. Rollen, Lager und Einstellungen bleiben.

### Neu
- **Pixeluhr mit AWTRIX NG** (TC001 und TC002): Sie zeigt gescannte Rollen mit ihrem Platz, das Gewicht auf der PixxelScale, fertige Drucke, Hinweise, den Druckfortschritt und das Raumklima, zwischen ihren eigenen Apps. AWTRIX NG und alle ihre Apps bleiben auf der Uhr. PixxelSpool findet sie in deinem Netzwerk, wie die Leser und die Waage. Im Fenster „NFC-Leser“ fügst du sie hinzu und wählst, was sie zeigt, wie lange und ob mit Ton. AWTRIX NG ist ein eigenes Projekt von Blueforcer. Inspiriert von der TC002 von flotomation.
- **Druckoptionen und Kalibrierung:** Im Fenster „Steuerung“ findest du jetzt die KI-Erkennungen mit ihrer Empfindlichkeit, die Prüfung der Druckplatte, Töne und die Erkennung von Verhedderung und Klumpen, je nachdem, was dein Drucker kann. Auch eine Kalibrierung startest du dort.
- **Objekte überspringen**, während ein Druck läuft: Tipp sie im Bild der Druckplatte an oder wähle sie in der Liste, der Rest läuft weiter. Der Druck braucht mindestens zwei Objekte.
- **Druckaufnahmen** der X1- und H2-Serie stehen neben den Zeitraffern unter Aufträge › Drucke. Die Teile eines Drucks sind eine Karte, und ein fehlgeschlagener Druck öffnet seine Aufnahme. Ein- und ausschalten lässt sich die Aufnahme im Fenster „Steuerung“.
- **Flussdynamik (K-Wert):** Wähle für jeden AMS-Slot eines der Profile im Drucker. Die Spule merkt es sich und bekommt es zurück, wenn sie wieder ins AMS kommt. Für Drucker mit einer Düse.
- **Kamerabild in der Push-Mitteilung:** Mitteilungen zu einem Druck über Home Assistant zeigen, was die Kamera sieht, zum Beispiel wenn ein Druck pausiert oder fehlgeschlagen ist.
- **Ein Sensor je Rolle** in Home Assistant mit dem Rest. Er ist zunächst aus, du schaltest ihn unter Optionen › Entitäten in Home Assistant ein. Dafür brauchst du die Integration ab Version 0.6.0.
- **PixxelScale: ein Fenster nach dem Wiegen** mit Rest, Unterschied und „Rückgängig“. Ist eine Rolle deutlich schwerer als im Bestand, fragt PixxelSpool erst nach. Je Waage wählst du, ob das Gewicht automatisch übernommen wird, ob das Fenster aufgeht und ab wie viel Gramm es nachfragt.
- **Modelle finden:** Ein kleines Menü auf der Seite Aufträge öffnet MakerWorld oder Printables und erklärt, wie ein Modell zu PixxelSpool kommt.
- **Verwendete Software und Daten:** Optionen › Über zeigt jedes Projekt, auf dem PixxelSpool aufbaut, mit Zweck, Lizenz und Link. Auch die Lizenztexte stehen dort.

### Geändert
- **Neue Filme** im Assistenten und zum Lager: kürzer, mit der echten Oberfläche, dem Leser und der PixxelScale neo. Im hellen Design scheint draußen die Sonne, im dunklen der Mond.
- **Das Fenster „NFC-Leser“** ist aufgeräumt: deine Geräte, Selbst bauen und der USB-Leser sind klar getrennt. Am Handy ist das Fenster eines einzelnen Lesers gut lesbar.
- **Die finale Version der PixxelScale neo** gibt es bei [MakerWorld](https://makerworld.com/en/models/3860877). Auf der Bauseite stehen mehr Tipps zu Kabeln, Deckel und Klammern.
- **PixxelScale an einem Druckerhalter:** Solange das Filament geladen ist, zieht der Drucker an der Rolle (bis 25 g). Das Gewicht der Waage zählt dann nicht. Eine Minute nach dem Entladen übernimmt der Bestand es wieder.
- **Waage einrichten:** klarere Texte, und du siehst, wenn sich das Gewicht noch beruhigt.
- **Meldungen deiner Drucker** sind ruhigere Karten, ein kleines × blendet sie aus.
- **Virtueller Drucker:** ein kurzer Hinweis zum Einrichten statt einer Warnung.
- **Weniger Pakete:** PixxelSpool braucht zehn Pakete anderer weniger. Passkeys brauchen jetzt Python 3.11 oder neuer (Raspberry Pi OS Bookworm); die Home-Assistant-App, Docker, Windows und Mac bringen es mit.

### Behoben
- **Zeitraffer mit 4×** laufen in Safari und auf dem iPhone flüssig.
- **Push-Mitteilungen in Home Assistant:** Ein Tipp öffnet, worum es geht, zum Beispiel die Warteschlange oder die Rolle, nicht mehr nur die Startseite.
- **Nach einem abgebrochenen Druck** zeigt die Druckerkarte keinen Fehler mehr. Echte Fehler bleiben stehen.
- **Filament von Hand laden** (externe Spule): Aufforderungen des Druckers, etwa nachzusehen, ob Filament aus der Düse kommt, sind keine Fehler mehr. Es gibt nur noch einen Eintrag in der Glocke, der von selbst verschwindet, und eine Push-Mitteilung nur, wenn ein Druck darauf wartet.
- **Druck starten:** Ist am Drucker noch eine Meldung offen, sagt PixxelSpool das, statt nur „abgelehnt“ zu melden.
- **Die PixxelScale** piept beim Drucken nicht mehr bei jeder Umdrehung der Rolle.
- **NFC-Leser und PixxelScale** versuchen bis zu dreimal, einen Tag zu erkennen. Dafür brauchst du die neue Firmware: Leser 0.5.6, PixxelScale neo 0.9.3.
- **Home Assistant:** Mit dem Schlüssel der Integration lässt sich ein Druck nur noch anhalten, fortsetzen und abbrechen und seine Geschwindigkeit ändern, andere Befehle an den Drucker gehen damit nicht mehr.
- **App-Kennwort:** Die Liste der NFC-Leser und Waagen (Namen und Adressen) ließ sich ohne Anmeldung abrufen. Das ging nur mit einer besonderen Anfrage aus dem Heimnetz, ändern ließ sich dabei nichts.

## [1.4.0-beta.1] – 2026-12-20

**Das ist die Beta von 1.4, unser bisher größtes Update, mit Sicherheitsupdate.** Neu sind die **PixxelScale neo**, die
Waage zum Selberbauen, **Karten für Home Assistant**, **Picture-in-Picture** für die Kamera, **Stromkosten je Druck** und alles
rund um **Bestellungen und Rechnungen**, jetzt mit eigenem Reiter **Einkauf**. Druckerkarte, Aufträge, Farben und Lager sind aufgeräumt. Alles aus der Alpha 1.3.1
ist enthalten. Rollen, Lager und Einstellungen bleiben, vor dem Update macht PixxelSpool selbst eine Sicherung.

### Sicherheit
- **Präparierte Dateien** (3MF, PDF, Sicherungen) können die App nicht mehr lahmlegen; Code aus einer fremden Sicherung wird nicht ausgeführt.
- **Anmeldung:** große Anfragen ohne Anmeldung werden abgewiesen, die Sperre nach falschen Kennwörtern lässt sich nicht mehr über wechselnde IPv6-Adressen umgehen, und beim Abmelden enden auch offene Live-Verbindungen.
- **Passkeys** gehören zum Gerät: eine Sicherung bringt keine fremden oder gelöschten Passkeys mehr mit.
- **Werksreset** löscht auch die Schlüssel der Kopplung mit Home Assistant und die Daten des virtuellen Druckers.
- **Virtueller Drucker:** Verbindungen und Protokolleinträge sind begrenzt.

### Neu
- **PixxelScale neo (Beta):** der Rollenhalter zum Selberbauen, der die Rolle liest und wiegt. Als externe Spule am Drucker weiß PixxelSpool, welche Rolle dort hängt, und zeigt live, was noch drauf ist. Einrichten (Tarieren, Kalibrieren) geht Schritt für Schritt in der App, und beim Wiegen übernimmst du das Gewicht mit einem Tipp. Die Genauigkeit wählst du je Waage (1, 5 oder 10 g). Teile, Kabelplan und Firmware stehen auf der Bauseite der Leser. Es gibt sie als Tischständer und für die Wand, die Druckdateien liegen auf [MakerWorld](https://makerworld.com/en/@pixxelhoff); der Halter für die H2-Reihe kommt noch, weitere Drucker von Bambu Lab folgen nach und nach. Noch eine Beta: Teile, Gehäuse und Firmware können sich ändern.
- **Leser und Waage koppeln ohne Abtippen:** PixxelSpool findet neue Geräte in deinem Netzwerk selbst, ein Klick auf „Koppeln“ genügt.
- **Neue Geräteseite:** Leser und PixxelScale haben eine eigene, übersichtliche Seite in fünf Sprachen, mit klaren Meldungen, wenn beim Koppeln etwas nicht stimmt, und einem Test für den Summer (Leser-Firmware 0.5.5).
- **Karten für Home Assistant:** Drucker, AMS, dein Lager als Farbregal und der Einkauf auf dem Dashboard, alles zusammen oder einzeln. Dazu kleine Karten: Mini, Nächster Druck mit Startknopf, Rolle finden, Fast leer und Verbrauch. Im PixxelSpool-Look, im Bubble-Stil oder in den Farben deines Themas. Neu ist auch der Sensor „Rollen im Lager“ mit allen Rollen als Liste. Wie du sie anlegst, steht unter Optionen › Home Assistant. Idee und erste Fassung: @mohoel, danke!
- **Picture-in-Picture** für die Kamera (Computer und Tablet): Du startest es mit dem PiP-Knopf im Kamerabild. Das Bild bleibt auf jeder Seite von PixxelSpool vorn, Position und Größe sind frei wählbar und werden pro Gerät gespeichert.
- **Zeitraffer ansehen:** Unter Aufträge › Drucke › Zeitraffer siehst du die Videos von den Speicherkarten und USB-Sticks deiner Drucker, mit Namen und Datum des Drucks. Ein Klick holt das Video und spielt es ab, mit Tempo, Vollbild, Zoom (Mausrad oder zwei Finger) und Download. In der Karte eines Drucks startet sein Zeitraffer direkt im Bild. Löschen geht dort auch: nach einer Rückfrage ist das Video dann ebenfalls vom Drucker weg.
- **Statistik neu gestaltet:** Kacheln schalten das Diagramm zwischen Filament, Drucken, Strom und Kosten um, ein Tipp auf einen Monat zeigt seinen Wert und seine Drucke. Die meistgenutzten Filamente richten sich jetzt nach Zeitraum und Drucker.
- **Akzentfarbe wählen:** Unter Optionen › App stellst du statt Blau deine eigene Farbe ein, aus sieben fertigen oder frei mit dem Farbrad. Knöpfe, Diagramme und alles Ausgewählte übernehmen sie, im hellen und im dunklen Design. Farbe und Hell/Dunkel gelten jetzt auf allen deinen Geräten.
- **Stromkosten je Druck:** Hängt der Drucker an einer Steckdose mit Messung in Home Assistant, wählst du dort ihren Zähler und trägst deinen Preis pro kWh ein. Jeder Druck zeigt dann Verbrauch und Kosten, die Statistik die Summe pro Monat und Projekt (danke an @mohoel für die Idee).
- **Leere Rollen:** Meldet der Drucker, dass eine Rolle beim Drucken leer wurde, bietet PixxelSpool sie mit einem Tipp zum Austragen an und teilt den Druck auf die alte und die neue Rolle auf, auch wenn das AMS selbst wechselt. Nach drei leeren Rollen einer Linie rechnet es für gewogene und von Hand zugeordnete Rollen mit der Menge, die wirklich gedruckt wurde.
- **Rechnungsimport:** Bambu-Lab-Rechnung (PDF) an eine Bestellung hängen, schon beim Erfassen nutzen oder eine alte Bestellung daraus anlegen. Versand, Credits und Geschenke werden verteilt, der echte Preis landet an jeder Rolle. Die PDF bleibt bei der Bestellung, auf Wunsch erinnert die Glocke an fehlende Rechnungen. Eine schon hinterlegte Rechnung wird erkannt.
- **Käufe aus anderen Shops** mit Rollen, sonstigen Posten, Versand und Beleg. Was PixxelSpool auf dem Beleg erkennt, füllt es vor; jeder andere Beleg lässt sich trotzdem ablegen.
- **Lieferanten** mit Webseite, üblichem Versanddienst und Notiz, dazu Einkäufe und Summe.
- **Alle Bestellungen in einem Fenster** mit Filtern und Suche nach Nummer, Datum, Farbe, Artikel oder Betrag.
- **Pakete:** eine Bestellung oder Farbe auf mehrere Pakete verteilen; das geht auch bei Bestellungen ohne Filament, mit Sendungslink und „Angekommen“.
- **Reklamationen** mit Grund, Ticketnummer, Status und Erstattung.
- **Ersatzteile und Zubehör:** Bestand, Mindestbestand, Preis und Lebensdauer. Eingebaute Teile zählen Druckstunden, die Glocke meldet, wenn eins fällig ist.
- **Monatsbudget** mit Balken und Hinweis kurz vor der Grenze.
- **Belege eines Jahres** als ZIP mit Tabelle herunterladen.
- **Credits:** Verlauf aus dem Bambu-Lab-Shop einfügen, Stand abgleichen; Guthaben (Geschenkkarte, Empfehlung) ist ein eigenes Feld.
- **Abgebrochene Drucke und übersprungene Objekte** erkennt PixxelSpool und fragt, ob du die Reste wiegen oder die Mengen prüfen willst.
- **Druckermeldungen ausblenden:** Eine Meldung, die hängen bleibt, obwohl sie erledigt ist, lässt sich in der Druckerkarte ausblenden. Meldet der Drucker sie neu, erscheint sie wieder.
- **Meldung 0500_0300_0001_000A** („Systemstatus ist anormal, Werkseinstellungen“): PixxelSpool zeigt jetzt ein Fenster mit dem Tipp, den Drucker erst einmal neu zu starten.
- **Drucker-Meldungen einzeln ausschalten:** Optionen › Hinweise zeigt die letzten 10 Meldungen deiner Drucker und wie oft sie in 7 Tagen kamen. Was dich nicht stört, zum Beispiel die offene Tür, schaltest du dort ab und jederzeit wieder an.
- **Glaseffekt bei Umschaltern** lässt sich abschalten (Optionen › App › Bewegung und Effekte, je Gerät): Die Markierung gleitet dann ohne Glastropfen weiter.
- **Ohne Leser:** Die Karte „Rolle auf den Leser legen“ hat einen Knopf „Manuell hinzufügen“.

### Geändert
- **Einkauf hat einen eigenen Reiter:** Bestellungen, Einkaufsliste, Lieferanten und Ersatzteile an einem Ort, oben stehen Unterwegs, Monatsbudget und Credits. Preise, Mindestbestand und Mengenrabatt liegen dort hinter dem Einstellungsknopf.
- **Geräte und Verbindungen** neu gebaut: eine Karte je Drucker, Leser und Waage mit Status, ein Klick öffnet alles zu diesem Gerät. Home Assistant ist jetzt ein Eintrag.
- **Druck starten:** Plätze mit einem anderen Material als in der Druckdatei sind gesperrt, denn Temperaturen und Geschwindigkeit stehen fest in der Datei. Andere Farben und Sorten desselben Materials gehen weiterhin.
- **Seitenwechsel:** Die neue Seite blendet ganz sanft ein.
- **Druckerkarte** aufgeräumt: Pause, Abbrechen, Tempo und Steuerung stehen zusammen beim Druck. In der großen Kameraansicht zoomst du mit dem Mausrad oder zwei Fingern, und beim Öffnen und Schließen springt nichts mehr. Das Fenster „Steuerung“ zeigt am Computer alles ohne Scrollen.
- **Druckarchiv und Druckliste sind jetzt eins:** Unter Aufträge › Drucke schaltest du zwischen „Verlauf“ (jeder Druck) und „Dateien“ um, mit gemeinsamer Suche und Druckerfilter. Jeder Druck zeigt darunter alle weiteren Drucke derselben Datei. Die Statistik behält Zahlen und Diagramme.
- **Mehrfarbige Rollen für eigene Marken:** eine Farbe, mehrere (bis zu 8, als Verlauf) oder fertig „Regenbogen“. Sie zählen beim Ordnen als „Mehrfarbig“.
- **Druckarchiv und Statistik in der echten Farbe:** Wählst du beim Start einen anderen Platz als im Slicer, zeigen Bild, 3D-Ansicht und Farbpunkte die Farbe der Rolle, aus der gedruckt wurde. Beim erneuten Drucken siehst du sie schon bei der Auswahl, und auch das Display des Druckers zeigt das Bild in dieser Farbe.
- **Farben** aufgeräumt: nach Linien oder nach Farbton, Linien einklappbar, deine eigenen Marken stehen mit dabei. Jede Kachel zeigt, wie viel noch da ist, ein „+“ setzt fehlende Farben auf die Einkaufsliste, und am Handy stehen zwei Farben nebeneinander.
- **Lager als Liste** aufgeräumt: Ein Klick auf den Spaltenkopf sortiert, die Suche sitzt direkt in der Liste, und die Filter zeigen Anzahlen. Neue Rollen haben eine blasse Leiste, so fallen angebrochene auf, und am Handy siehst du deutlich mehr Rollen auf einmal.
- **Projekt planen, 3MF prüfen und Farbe aus Bild** im neuen Stil: Farben als Karten, erst was im Lager ist, dann was fehlt; beim Bild stehen Foto und Treffer nebeneinander, jede Farbe direkt neben der aus dem Foto, und auch viele Punkte bleiben übersichtlich. Auch die Infos zu jeder Filament-Linie (Farben › i) sind übersichtlicher.
- **Laufende Bestellungen** übersichtlicher: Jede Bestellung zeigt als Balken, was angekommen, unterwegs und noch nicht versendet ist, darunter die Farben als kleine Kacheln nach Paketen, mit „Paket verfolgen“. Preise, Rechnung und „Bearbeiten“ stehen unter „Bestellung ansehen“. Auch das Fenster für ein Paket ist neu: Rollen und Versanddienst zum Antippen.
- **Bestellung erfassen und bearbeiten** im selben neuen Fenster: Farben, Anzahl, Refill, Preise, Datum und Versand.
- **Freigehaltene Plätze** für bestellte Farben bleiben im Lager sichtbar, die Rolle kommt beim Scannen dorthin.
- **Druckwarteschlange:** Drucke gleiten beim Verschieben an ihren neuen Platz, und beim Ziehen mit der Maus machen die anderen schon Platz.
- **Druckarchiv und Warteschlange:** Dateien umbenennen; die Warteschlange zeigt Senden und Starten und nennt die Düse, wenn ein Druck nicht passt.
- **Projekte:** Beim Benennen eines Drucks wählst du das Projekt aus einer Liste. Sie zeigt die Projekte der letzten 3 Monate, ältere findest du beim Tippen.
- **Laser- und Schneideaufträge** zählen nicht mehr als Druck.
- **Reicht das Filament?** Das steht jetzt schon im Fenster „Druck starten“, wenn es knapp wird, mit dem Platz einer Ersatzrolle. Druckst du mit einem anderen Filament als in der Datei, siehst du beide nebeneinander.
- **Gewogene Rollen:** Nach dem Wiegen zählt das Gewicht statt des groben AMS-Werts, und PixxelSpool zieht jeden Druck davon ab. In der Rollenkarte kannst du zurück zum AMS-Wert wechseln.
- **Filament-Check:** Am Ende einer Rolle heißt es nicht mehr so schnell „reicht nicht“, denn das AMS misst dort nur ungefähr.
- **Neuigkeiten nach einem Update** als Kacheln mit dem Wichtigsten; alle Änderungen stehen darunter und jederzeit unter Optionen › Über. Das alte Willkommensfenster von 1.2 ist weg.
- **Die Seite „Drucken“ heißt jetzt „Aufträge“** und hat ein eigenes Symbol: neben „Drucker“ war sie leicht zu verwechseln.
- **Optionen aufgeräumt:** Auf jeder Seite steht das Wichtige offen oben, der Rest lässt sich aufklappen. Lager zeigt deine Regale als Bild, System hat Karten für Sicherung, Kennwort, Fernzugriff und Speicherplatz. „Drucker und Geräte“ heißt jetzt „Geräte und Verbindungen“.
- **Menü am Rand entfernt:** Am Computer und Tablet steht die Navigation immer oben, am Handy unten.
- **Home Assistant Marketplace:** die Anleitung zur Integration folgt dem neuen Weg ab Home Assistant 2026.11, früher HACS (danke an @mohoel).
- **Optionen › Über:** „Funktion wünschen“ neben „Fehler melden“.

### Behoben
- **Wiegen rund um einen Druck:** Wiegst du während oder direkt nach einem Druck, wechselst die Rolle oder startet PixxelSpool mittendrin neu, stimmt der Rest jetzt. Auch berichtigte Druckmengen erfinden kein Filament mehr.
- **Schnell abgebrochene und neu gestartete Drucke** fehlen nicht mehr im Verlauf, und „Nicht genug Filament“ kommt bei jedem Druck, ohne Fehlalarm nach einem Rollenwechsel.
- **Druckkosten** gehören zur gedruckten Platte und folgen dem Preis, den du wirklich bezahlt hast, auch wenn die Rechnung erst später kommt.
- **Rechnungen:** Steht dort eine andere Anzahl als in der Bestellung, gilt die Rechnung. Drucker und Zubehör auf einer gemischten Rechnung werden eine eigene Bestellung.
- **Pakete:** Rollen, die schon ohne Paket da waren, zählen nicht mehr mit, und doppeltes Tippen legt kein zweites Paket an.
- **Sicherung zurückspielen:** Beschädigte oder unpassende Sicherungen werden mit klarer Meldung abgelehnt, deine Daten bleiben unverändert. Danach zeigt kein Druck mehr das Bild eines anderen.
- **Zurück auf eine frühere Version:** PixxelSpool installiert die verlassene Version nicht mehr von selbst. Was nur sie kennt, ist nach dem nächsten Update wieder da.
- **Aufräumen** klappt auch, wenn ein Lager mehrere Rollen je Farbe nimmt und ein anderes nur eine, oder wenn du „Mehrere Rollen einer Farbe“ wieder ausschaltest. Es lässt sich dann auch zurücknehmen.
- **Suche:** „PLA schwarz“ findet alle schwarzen PLA-Rollen, jedes Wort zählt für sich.
- **„Alle auswählen“** im Lager wählt nur, was die Liste gerade zeigt.
- **Unbekannter Tag:** Es ist keine Farbe mehr vorgewählt, die ähnlichsten stehen oben.
- **Einkaufsliste:** Eine volle Rolle in Benutzung zählt als Ersatz, und der Mindestbestand einer einzelnen Farbe lässt sich auf 0 stellen.
- **Warnung vor dem Druck** auch bei PET-CF im AMS sowie PLA Glow und ASA-CF im AMS lite.
- **Farben:** Namen werden in schmalen Kacheln nicht mehr mitten im Wort getrennt. Der Filter „Fehlt“ zeigt keine Farben mehr, die schon bestellt sind.
- **Rolle während des Drucks leer:** Aus bis zu vier Mitteilungen wird eine, mit Druck und Platz.
- **Mitteilungen löschen:** Die Liste baut sich dabei nicht mehr neu auf, die übrigen rücken weich nach.
- **Aufträge in schmalen Fenstern:** Die vier Kacheln sind flach, und in der Warteschlange hat der Name wieder Platz.
- **Druckverlauf:** Bei mehreren Platten zeigt der Verlauf Bild und 3D-Ansicht der gedruckten Platte, auch wenn der Drucker sie nicht nennt (A1). Ältere Drucke werden berichtigt, soweit die Datei im Archiv liegt.
- **Druckdatei hochgeladen, dann abgebrochen:** Die Datei bleibt nicht mehr im Archiv liegen.
- **Druckdateien in der echten Farbe** schon während des Drucks, nicht erst danach.
- **Rolle in „Projekt planen“, „3MF prüfen“ oder „Farbe aus Bild“ angetippt:** Die Rollenkarte öffnet sich sichtbar statt hinter dem Fenster.
- **Optionen › App › Bewegung und Effekte:** „Gewählte Rolle pulsiert“ und „Andere Rollen abdunkeln“ gelten auch nach dem Neuladen.
- **Safari wird nicht mehr langsam:** Lief PixxelSpool während eines Drucks stundenlang in Safari, wuchs der Speicher, bis die Seite neu geladen wurde. Im Kameramodus „Max“ ist das kleine Bild jetzt viel sparsamer, das große Fenster zeigt weiter jedes Bild in voller Auflösung.
- **Kamera in Safari:** Nach ein paar Besuchen der Druckerseite am iPhone, iPad oder Mac lud die App nichts mehr, weil alte Kamerabilder verbunden blieben.
- **Tastatur am iPhone:** Das Feld, in das du tippst, liegt nicht mehr hinter der Tastatur. Zahlen sind beim Antippen markiert, und die Seite dahinter bleibt, wo sie war.
- **„Rollen zurücklegen“ unter „Heute“** reagiert: Bei einer Rolle öffnet sich ihre Karte, bei mehreren leuchtet die Liste auf.
- **Scrollen mit dem Mausrad in Safari** geht in Fenstern jetzt auch, wenn die Maus auf einer Karte steht, zum Beispiel im Druckverlauf.
- **Virtuelle Drucker** stehen in Bambu Studio mit ihrem Namen statt mit der Seriennummer.
- **Handy:** Druckerkarte und AMS auf der Druckerseite lassen sich über den Pfeil zuklappen (danke an @mohoel).
- **Virtueller Drucker:** Bambu Studio sendet auch dann, wenn der echte Drucker signierte Befehle verlangt.
- **Aus Bambu Studio gesendet, aber nicht in der Warteschlange:** Das sagt dir jetzt eine Mitteilung, zum Beispiel wenn das Druckarchiv aus ist.
- **Bestandsaufnahme** bleibt nicht mehr an einem Platz stehen, dessen Rolle im AMS oder entnommen ist.
- **„Mengen ändern“ bei einem Druck** behält eine Rolle, die inzwischen leer ist, samt ihren Kosten.
- **„PixxelSpool ist nicht erreichbar“ in Safari**, obwohl alles lief: Ein Tippen nach kurzer Pause kommt jetzt an.
- **Virtueller Drucker:** Bei mehreren Druckern zeigte Bambu Studio statt des Namens manchmal die Seriennummer. Das Modell steht jetzt vorn („PS: H2C Warteschlange“), damit es nicht abgeschnitten wird.
- **Meldungen am Handy** nutzen die volle Breite statt schmal über vier Zeilen zu laufen.
- **Aufräumen:** Rückgängig nach dem Leerräumen stellt das Lager sofort wieder her.
- **Gelöschte eigene Farben:** eine neue Farbe übernimmt nicht mehr Preis und Mindestbestand einer gelöschten.
- **Niederländisch:** Credits und Guthaben heißen nicht mehr gleich.
- **Lager zurücksetzen** geht wieder; es brach ab, sobald es Messungen der Restmenge gab.
- **Sicherungen:** Ein abgebrochener Upload oder ein voller Speicher hinterlässt keine halbe Sicherung mehr, die eine gute verdrängt. Herunterfahren aus der App hält sich an deine Aufbewahrungszeit.
- **Meldungen des Druckers** kommen nach einem Neustart nicht noch einmal, und jeder Drucker meldet für sich. Ein neuer Drucker übernimmt nicht mehr den Druck eines gelöschten.
- **Rolle zuordnen** während eines Drucks schlägt zuerst das passende Material vor.
- **Verbindung:** Nach einem Neustart hinter einem Proxy aktualisiert sich die Seite wieder von selbst.
- **Linien-Infos** gibt es auch auf Französisch und Niederländisch.
- **Inventur-Abgleich:** Öffnest du die Seite mitten im Abgleich neu, kennt sie die Rollen sofort und zeigt nicht mehr jeden Platz als leer. Unbekannte Rollen zählen auch beim Schritt für freie Plätze mit.
- **Umräumen rückgängig:** Mehrere Rollen kommen einzeln zurück in die Reserve, statt dass du alle in der Hand halten sollst.
- **Kammertemperatur der H2-Reihe:** Mit eingestellter Kammertemperatur zeigte die Druckerkarte eine riesige Zahl; jetzt stehen dort Temperatur und Ziel.
- **Drucker ausgeschaltet:** Seine Karte sagt, warum es keine Verbindung gibt, statt nur „Fehler“. Hinweise des Druckers heißen nicht mehr Druckerfehler.
- **Entwicklermodus des Druckers:** Schaltest du ihn später ein, merkt PixxelSpool das bei der nächsten Verbindung, ohne Neustart.
- **iPhone im Querformat:** Einzelne Absätze sind nicht mehr viel zu groß, und das Lager hat seine volle Breite.
- **Warteschlange:** Ein Druck, der schon vor dem Start scheitert, zählt nicht mehr als gedruckt und wartet wieder in der Warteschlange.
- **Rolle ohne Chip im AMS:** Von Hand zugeordnet gilt eine neue Rolle gleich als voll, statt bis zum ersten Druck als „unbekannt“.
- **Meldungen am Handy:** Ein Tipp auf „Reste wiegen“ öffnet den passenden Druck mit seinen Mengen.

## [1.3.1-alpha.1] – 2026-12-13

**Das ist die Alpha von 1.3.1.** Die große Neuerung: **PixxelSpool in Home Assistant**, mit eigener Integration.
Dazu Drucken direkt aus PixxelSpool: eine Druckwarteschlange, „3MF prüfen“ mit Bild, 3D und Kosten und ein virtueller
Drucker für Bambu Studio. Rollen, Lager und Einstellungen bleiben, vor dem Update macht PixxelSpool selbst eine
Sicherung. Nach einer Woche folgt die Beta mit den Korrekturen, die bis dahin anfallen.

### Im Mittelpunkt: Home Assistant
- **PixxelSpool-Integration für Home Assistant (über den Marketplace):** Druckerstatus, Rollen, AMS-Plätze, Lager und Kosten als Entitäten, Ereignisse für deine Automationen. Im Marketplace von Home Assistant über „Add from link“ hinzufügen (`https://github.com/pixxelhoff/pixxelspool-hacs`) und mit einem 6-stelligen Code aus Optionen › Home Assistant koppeln; sie bekommt einen eigenen Schlüssel. Warteschlange, „Nächsten Druck starten“ und Druckersteuerung nur mit erweiterter Steuerung.
- **Optionen › Home Assistant neu aufgeteilt:** „Home Assistant → PixxelSpool“ und „PixxelSpool → Home Assistant“; Entitäten lassen sich einzeln ein- und ausschalten.
- **„Nächster Druck“-Knopf:** ein Funkknopf aus Home Assistant startet beim jeweiligen Drucker den nächsten Druck der Warteschlange. Anlernen in Optionen › Drucker. Nur drücken, wenn die Druckplatte leer ist.
- **Steckdose je Drucker:** eine Steckdose aus Home Assistant dem Drucker zuordnen und in der Druckerkarte neben dem Licht schalten (danke an @mohoel).

### Neu
- **Druckwarteschlange:** Druckdateien sammeln, die Anzahl wählen und nacheinander drucken. PixxelSpool sagt, auf welchem Drucker ein Druck passt, und wenn keiner passt, warum (Modell oder Düse); Düsen im Hotend-Magazin des H2C zählen mit. Du bestätigst jeden Start. Drucken aus der Warteschlange braucht die erweiterte Steuerung.
- **3MF prüfen neu:** Datei hineinziehen und sehen, was der Druck braucht: Bild oder 3D-Ansicht, Verbrauch, Kosten, Druckzeit, was davon im Lager ist, Drucker und Düse. Mit Stückzahl direkt in die Warteschlange. Die Startansicht erklärt, was mit Projektdateien (.3mf) und geslicten Dateien (.gcode.3mf) passiert.
- **Virtueller Drucker (α Alpha, nichts für Einsteiger):** PixxelSpool erscheint in Bambu Studio als Drucker, je Modell deiner Drucker einer („PS: Warteschlange“). Was du daran sendest, landet in der Warteschlange statt gedruckt zu werden. Dafür ersetzt du einmal eine Zertifikatsdatei in Bambu Studio; die Anleitung für macOS und Windows steht in Optionen › Drucker, das Original bewahrt PixxelSpool auf. Einfacher geht es ohne Eingriff über „3MF prüfen“.
- **Neue Druckermodelle (H3C, P3C):** ein einmaliger Hinweis, dass sie mit PixxelSpool noch nicht getestet sind, mit Knopf für eine Mail an uns.

### Geändert
- **Erweiterte Steuerung und Fernzugriff nur mit App-Kennwort.** Der Einrichtungsassistent hat dafür einen Schritt; ohne Kennwort erinnert die Glocke daran (wegklickbar, kommt nach einer Woche einmal wieder).
- **Drucken:** Kacheln oben, die Warteschlange mit Hinweis, wenn die erweiterte Steuerung aus ist; Druckdateien bis 150 MB.
- **Düse der Druckdatei** im Druckfenster, in „Zur Warteschlange“ und in der Warteschlange; ältere Dateien im Druckarchiv werden einmal nachgelesen.
- **Kostenschätzung** nimmt, wenn nichts anderes bekannt ist, den Filamentpreis aus dem Slicer.
- **Anleitung zur erweiterten Steuerung** am PC in zwei Spalten, mit „Was es kostet“ und „jederzeit zurück“.

### Behoben
- **Licht und Steckdose:** der Text „off“ schaltete ein; jetzt zählt nur ein klares An oder Aus.
- **Unbekannte Drucker-ID** erreicht keinen anderen Drucker mehr.
- **Hochladen von Druckdateien:** keine leere Fehlermeldung mehr.

## [1.3.0-beta.1] – 2026-12-13

**Das ist die Beta von 1.3.** Neues Aufräumen, eine überarbeitete Masseninventur, erweiterte Druckersteuerung, ein neues
Druckarchiv mit 3D-Vorschau und „Erneut drucken“ sowie zwei neue Sprachen. Rollen, Lager und Einstellungen bleiben, vor
dem Update macht PixxelSpool selbst eine Sicherung. Nutzt du ein Kennwort, meldest du dich nach dem Update einmal neu an.

### Neu
- **Aufräumen in drei Schritten:** Ordnung wählen (Linie für Linie, nach Farbe oder nur nach Farbe), vorher sehen, wie das Lager danach aussieht, dann direkt im Lager umräumen. Gesperrte Plätze bleiben.
- **Masseninventur neu:** alle Rollen scannen, dann neue Rollen in die Lücken oder das ganze Lager so neu ordnen, wie es gerade sortiert ist. Dazu **Ungescannte hervorheben** unter Ordnen.
- **Druckarchiv:** PixxelSpool bewahrt die Datei jedes Drucks auf (bis 5 GB), mit Kacheln, Vorschau, Farben, Gewicht, Dauer, Kosten, Filter und Suche.
- **3D-Vorschau:** jeder Druck aus dem Archiv zum Drehen, Zoomen und Schicht für Schicht, auch in der Druckkarte der Statistik. Sind Füllung oder Innenwände ausgeblendet, steht das dabei, und „Alles zeigen“ lädt den ganzen Druck. Die Detailstufe lässt sich in den Optionen einstellen.
- **Erneut drucken** mit Drucker, Platte, AMS-Platz für jedes Filament, Nivellieren und Zeitraffer. PixxelSpool schlägt die Rolle vom letzten Mal vor, sonst das gleiche Material in der nächsten Farbe, und sagt, wo sie liegt, wenn sie nicht im AMS ist.
- **Erweiterte Druckersteuerung** im LAN-Modus mit Entwicklermodus, auf eigene Gefahr: Temperaturen, Lüfter, Achsen und Bett, Filament laden und entladen, AMS trocknen. Ein neuer Schritt im Einrichtungsassistenten erklärt Vor- und Nachteile und zeigt für jedes Druckermodell, wie du sie einschaltest; jederzeit wieder ausschaltbar.
- **AMS in der Druckerkarte** mit Track Switch, Hotend-Rack, Zubehör und Düse. Eine gescannte Rolle ohne Tag ordnet PixxelSpool dem nächsten AMS-Platz ohne Tag selbst zu, mit Rückgängig.
- **Statistik-Überblick** und Bilder der Drucke; gelöschte Drucke 30 Tage wiederherstellbar.
- **USB-Leser am Home-Assistant-Server.**
- **Französisch und Niederländisch.**

### Geändert
- **Ruhigere Oberfläche:** einheitliche Karten, weiche Übergänge, die gewählte Rolle deutlich markiert.
- **Preise aus dem Bambu-Lab-Store (EU):** Standardpreise für alle Linien mit Listenpreis, CF-Filamente mit richtigem Preis pro kg. Rollen ohne eigenen Preis werden einmal nachgezogen.
- **Werkseinstellungen löschen alles,** auch automatische Sicherungen, Protokolle, Bilder und das Druckarchiv.
- **Fertige Drucke** verschwinden nach der eingestellten Zeit, auch nach einem Neustart, und lassen sich mit × ausblenden.

### Behoben
- **Lager und Menüs gründlich geprüft:** Masseninventur, Aufräumen, Lager-Einstellungen, Drucker, Druckarchiv, Statistik, Bestellungen, Optionen und Handy-Ansicht wurden durchgetestet und die gefundenen Fehler behoben. Unter anderem stimmen Credits, Preise und Statistik-Summen beim Ändern von Bestellungen, und gleichzeitige Änderungen von zwei Geräten geben eine klare Meldung.
- **Sicherheit:** Login-Sperre pro Gerät, Abmelden beendet die Sitzung, strengerer Schutz gegen fremde Seiten, CSV-Export ohne Formeln.
- **iPhone Duo und App auf dem Home-Bildschirm:** Leisten, Kopf und Dialoge bleiben nach dem Auf- und Zuklappen an ihrem Platz.

## [1.2.0-beta.1] – 2026-12-11

**Das ist die Beta von 1.2.** 1.2 bringt PixxelSpool in Home Assistant, richtet Lager grafisch ein (feste Plätze, mehrere
Rollen einer Farbe, eine Reserve für selten genutzte Farben), dazu Dosen, Trockenboxen und Trocknen, zwei Drucker,
Lieferungen ohne Tippen scannen und einen Funkleser zum Selberbauen. Die Einzelheiten stehen im Alpha-Eintrag darunter.

### Neu
- **Funkleser findet Wackelkontakte:** „Wackelkontakt“-Anzeige und ein Kabeltest, der bei jedem Aussetzer piept (Leser-Firmware 0.5.4).

### Geändert
- **Neue Bauseite für den Funkleser:** drei Bauweisen (wenig löten, kompakt, mit Akku), vollständige Teileliste, nummerierte Kabel, Druckblatt und Hilfe bei Problemen, auch auf Spanisch. Danke an @mohoel für die Idee mit wenig Löten.
- **Aufräumen in sinnvoller Farbreihe:** Weiß und blasse Töne, dann Farben, Brauntöne, Metalltöne und Grau bis Schwarz.
- **Leser-Seite:** zeigt Adresse und Kopplungscode zum Kopieren; neue Leser starten ohne Akku.

### Behoben
- **Lager einrichten:** Beim Verlassen fragt PixxelSpool, ob die Änderungen übernommen werden.
- **Leser zeigte „bereit“, las aber nichts:** Nach einem Stromaussetzer richtet er den NFC-Baustein jetzt selbst neu ein.

## [1.2.0-alpha.4] – 2026-12-11 · alpha.1 bis alpha.4 zusammengefasst

**Alpha-Versionen von 1.2, hier zusammengefasst.** Rollen, Lager, Drucke, Preise und Einstellungen bleiben, vor dem Umstieg legt
PixxelSpool selbst eine Sicherung an. Bitte danach deine Credits einmal mit Bambu Lab abgleichen. Zurück auf eine ältere
Version: auf dem Raspberry Pi unter Optionen › Über, sonst danach die Sicherung „before-update“ wiederherstellen.

### Neu
- **PixxelSpool für Home Assistant:** als App mit Eintrag und wählbarem Symbol in der Seitenleiste, Nachrichten über die Home-Assistant-App ohne HTTPS-Adresse; der Umzug steht unter Optionen › Sicherung (danke an @flotomation).
- **Sicherung vor jedem Update** auf allen Plattformen, mit den Einstellungen, und eine Begrüßung nach dem Update.
- **Lager einrichten neu:** Kacheln je Lager, geführtes Anlegen (Schrank, Stange, Boxen), Ebenen mit unterschiedlich vielen Plätzen, Trockenboxen, Lücken und zwei Reihen.
- **Ordnung im Lager:** Neue Rollen kommen passend zu Linie und Farbreihenfolge; „Sortieren“ schlägt eine Ordnung mit wenigen Umzügen vor und führt Schritt für Schritt durchs Umräumen.
- **Plätze sperren, mehrere Rollen einer Farbe** und eine **Reserve für selten genutzte Farben** (danke an @mohoel für die Ideen).
- **Was kommt in welches Lager:** Materialien je Lager und Reserve, ersetzt die Trockenzone.
- **Trocknen:** PixxelSpool zählt, wie lange offene Rollen Feuchte aufnehmen, schlägt Trocknen vor und kennt Dosen, Trockenboxen, Vakuumbeutel und „Jetzt trocknen“.
- **Rollen im AMS geben ihren Platz frei** und **Nachfüllen während des Drucks** mit Vorschlag aus der Reserve (danke an @mohoel für die Ideen).
- **Lieferung ohne Tippen einscannen:** „Automatisch einlagern“ legt jede gescannte Rolle sofort auf ihren Platz, „Später einsortieren“ sammelt sie erst in der Reserve.
- **Rollennummer** (#27) in Karte, Etikett und Suche.
- **Land und Einheiten:** Währung, Datum, Dezimalzeichen, Etikettenpapier, °C/°F und oz/lb; Shop-Links führen in deinen Bambu-Lab-Store.
- **PixxelSpool aufs Handy** im Einrichtungsassistenten, für unterwegs mit Tailscale.
- **Drucker:** Hilfe je Modell beim Verbinden, neue Modelle erkannt, Kamera auch für A1 und P1, laufende Drucke benennen.
- **Zwei Drucker:** Statistik nach Drucker filterbar, AMS-Liste und Warnungen je Drucker.
- **Mehr Warnungen** in der Glocke und als Push, auch wenn die Netzwerk-Sicherung fehlschlägt.
- **Bestellungen bearbeiten und löschen, Credits wie bei Bambu Lab** (verfügbar, ausstehend, eingelöst) mit Abgleich.
- **Aus anderem Programm importieren** (vorher „Aus Spoolman übernehmen“, nicht mehr experimentell).
- **Mehr Erklärungen:** überarbeiteter Film „So funktioniert's“ und ⓘ mit Beispielen beim Lager einrichten.

### Geändert
- Optionen in Karten gegliedert, Schalter gelten sofort; Updates und Hilfe unter „Über“, Sicherung in drei Gruppen.
- Menü am Rand standardmäßig aus; keine Beta-Markierung mehr an einzelnen Funktionen.
- „Liegt in“ übersichtlicher; Dosen und Boxen zeigen ihre Belegung; Restmengen aus dem AMS schwanken nicht mehr (danke an @mohoel).
- Zugangsdaten werden nur noch mit Kennwort gesichert; „Fehler melden“ läuft über GitHub.

### Behoben
- **Daten sicherer:** kein Verlust bei gleichzeitigem Speichern oder Stromausfall, beschädigte Sicherungen werden abgelehnt.
- **A1 und A1 mini:** Rollen im AMS lite springen nicht mehr auf 100 %. Bitte angebrochene Rollen, die im AMS lite waren, einmal wiegen.
- **Druckmengen werden viel öfter gelesen,** auch beim A1, bei Drucken über die Bambu Cloud und bei am Drucker gestarteten Drucken; ein Rollenwechsel mitten im Druck verteilt die Menge auf beide Rollen.
- **Bestellungen und Lieferungen:** Rollen landen bei der richtigen Bestellung, Credits zählen erst, wenn sie gutgeschrieben sind; eine zum ersten Mal gescannte Reserve-Rolle zählt nicht mehr als geliefert (danke an @mohoel).
- **USB-Leser-Suche** stört keine Zigbee-, Thread- oder Z-Wave-Sticks mehr.
- Reserven bis 99 Bereiche und ⓘ-Erklärungen in der Statistik (danke an @mohoel); Kopplungscode ohne Leerzeichen (danke an @flotomation).
- Viele kleine Fehler bei leeren Rollen, Trockner, Sensoren in °F, Benachrichtigungen und in der Darstellung (Home-Assistant-App, Safari, schmale Fenster).

## [1.1.0-beta.4] – 2026-12-05

Import aus Spoolman und Feinschliff. Danach Pause bei neuen Funktionen, bis die Home-Assistant-App fertig ist.

### Neu
- **Aus Spoolman übernehmen (experimentell):** Optionen › Lager, aus einem laufenden Spoolman oder dessen Export, mit Vorschau und Sicherung vorher.

### Behoben
- Kleine Fehler in Optionen, Einrichtungsassistent, Statistik und Währung.

## [1.1.0-beta.3] – 2026-12-05

Eigene Währung, Lieferungen direkt in die Reserve, weniger Bewegung und flüssigeres Scrollen.

### Neu
- **PixxelSpool auf dem Home-Bildschirm** des Handys, mit QR-Code und Anleitung.
- **Lieferung direkt in die Reserve scannen** (Idee: @mohoel).
- **Bewegungen reduzieren,** für jedes Gerät einzeln.
- **Währung:** €, $, £, CHF oder ein eigenes Symbol; die Shop-Preise gelten nur in Euro.

### Geändert
- Suche auf dem Handy als Lupe in der Kopfzeile; Einkaufsliste und laufende Bestellungen übersichtlicher.
- Lager einrichten, Lager-Hilfe und Film im neuen Look; klassische Detailansicht entfernt; Verlauf kompakter.
- Platz-Codes auf Englisch und Spanisch, bestehenden Installationen einmal angeboten.

### Behoben
- Flüssigeres Scrollen, vor allem auf 120-Hz-Displays; Schalter gleiten statt zu springen.
- Reserven im Einrichtungsassistenten, Scrollen in der Lager-Vorschau, eigenes Druckerbild.

## [1.1.0-beta.2] – 2026-12-05

Sicherheits- und Fehlerkorrekturen.

### Sicherheit
- Mehrere Sicherheitsverbesserungen, Update empfohlen. Ohne App-Kennwort öffnet sich PixxelSpool nur noch unter lokalen Adressen; für eine eigene Domain ein Kennwort setzen (in Docker alternativ `PIXXELSPOOL_HOSTS`).

### Geändert
- Eine neue Adresse für Drucker, Home Assistant oder Netzwerk-Sicherung fragt die Zugangsdaten neu ab.
- Neue Töne; Reiter, Zeitraum, Filter und Optionen-Liste als Glas-Schalter.

### Behoben
- Menüs blieben offen, Piepen beim Öffnen für alte Warnungen, Darstellung von AMS-Rollen im Lager, klare Fehlermeldungen.

## [1.1.0-beta.1] – 2026-12-05

Ein neuer Look: Liquid Glass in der ganzen App und eine neue Detailansicht für Rollen, Farben und Drucke.

### Neu
- **Liquid Glass:** Karten, Menüs und Fenster aus Glas, auf dem Handy eine Tab-Leiste aus Glas.
- **Neue Detailansicht** für Rollen, Farben und Drucke; Druckkarte mit Mengen, Projekt und Umbenennen an einer Stelle.
- Kurzer Film über das neue Design, neuer Ladebildschirm.

### Geändert
- Weiche Übergänge, Fragen als Glas-Dialog, Druckerkarte mit immer sichtbarer Kamera, Optionen mit Schaltern.

### Behoben
- Kamerabild hält nicht mehr an, die Seite hinter Dialogen scrollt nicht mehr mit, kleine Fehler auf dem Handy.

## [1.0.0-beta.18] – 2026-12-04 · beta.2 bis beta.18 zusammengefasst

Die Betas von 1.0 zwischen dem 25.11. und dem 4.12.: Bestellungen, Etiketten, der Funkleser zum Selberbauen und ein Katalog wie im Bambu-Lab-Shop.

### Neu
- **„3MF prüfen“** mit Kosten je Filament und Filament-Prüfung beim Druckstart; Verbrauch und Kosten je Druck, Projekte, Preisverlauf und Mengen von Hand nachtragen.
- **Bestellungen und Einkaufsliste:** Preise, Versand, Mengenrabatt, Credits und Pakete; „Lieferung einscannen“ hakt neue Rollen ab und schlägt Plätze vor.
- **Etiketten** für Rollen und Lagerplätze, für Etikettendrucker oder A4, quer oder hochkant, als PDF, je Farbe und mit wählbarem QR-Code (danke an @mohoel).
- **Kabelloser NFC-Leser zum Selberbauen** (ESP32 und PN532) mit Kopplungscode, Akkuanzeige, Schlafzeit, Update über WLAN und Installer-Seite mit Teilelisten und Schaltbildern.
- **Katalog wie im Bambu-Lab-Shop:** aktuelle Namen, „nur Refill“, UVP und Infos je Linie; nicht mehr erhältliche Farben markiert.
- **Lager:** vordere und hintere Reihe pro Ebene, Reserven als eigene Einträge, auch ohne Lager; Hinweis beim Bestellen, wenn der Platz nicht reicht.
- **Drucker:** AMS HT, Filament Track Switch und Hotends beim H2C; einstellbar, wie lange fertige Drucke stehen bleiben.
- Leiste „Heute“ mit Raumluft aus Home Assistant, Reichweite einer Farbe, CSV-Export, Statistik mit frei wählbarem Zeitraum, **Docker** (amd64 und arm64).
- „Fehler melden“ über GitHub mit vorausgefüllten Angaben.

### Geändert
- **Handy-Layout mit Tab-Leiste unten;** alle Ansichten gleich breit; Optionen und NFC-Leser neu sortiert.
- Sortieren per Ziehen nur noch nach „Sortieren“ und mit „Übernehmen“; „Rückgängig“ statt Rückfrage.
- Ruhigerer Status: ein bereiter Leser reicht für Grün, schlafende Leser sind orange.

### Sicherheit
- Mehrere Sicherheitsverbesserungen an Weboberfläche, Wiederherstellen und Anmeldung.

### Behoben
- Externe Halter, Drucker ohne AMS, Rollen ohne Bambu-Chip und H2 mit dem richtigen aktiven Platz werden richtig erfasst; ein Neustart bucht den letzten Druck nicht mehr doppelt.
- Etiketten in Safari und in der App auf dem Home-Bildschirm des iPhones; große 3MF-Dateien schneller.
- Funkleser: blieb nach Wackelkontakt stumm oder stand fälschlich als „online“/„offline“; ein WLAN-Update spielte die alte Firmware ein.
- Darstellung auf iPhone, iPhone Duo und iPad und viele kleine Anzeigefehler.

## [1.0.0-beta.1] – 2026-11-19

### Erste Beta
- Erste Beta von **PixxelSpool by pixxelhoff**: Lagerverwaltung für 3D-Filament (Bambu Lab) mit NFC-Leser, Drucker- und AMS-Anbindung, Home Assistant, Sicherungen, Kennwort und Passkeys, Fernzugriff über Tailscale. Raspberry Pi, Windows-App und Mac-App haben dieselbe Version.
- Ab jetzt werden nur noch Fehlerbehebungen gesammelt und gebündelt veröffentlicht, keine neuen Funktionen mehr bis zur fertigen 1.0.0.
- Optionen › System › Updates: „Vorabversionen anbieten“ hat die Stufen **Aus**, **Beta** und **Alpha**.
- Vorher privat entwickelt; die früheren öffentlichen Versionen waren `1.0.0-alpha.1` bis `1.0.0-alpha.97`.

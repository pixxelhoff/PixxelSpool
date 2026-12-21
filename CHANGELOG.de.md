# Changelog – PixxelSpool

Format: [Keep a Changelog](https://keepachangelog.com/de/1.1.0/), Versionen nach [SemVer](https://semver.org/lang/de/)
(MAJOR.MINOR.PATCH: MAJOR = Umbau mit Datenmigration, MINOR = neue Funktion, PATCH = Fehlerbehebung).
Vorabversionen heißen `-alpha.N`, `-beta.N` und `-rc.N`; sie werden nur Installationen angeboten, die schon eine
Vorabversion nutzen oder es in den Optionen einschalten. Pi, Windows-App und Mac-App haben dieselbe Versionsnummer. Korrekturen
nur für die Apps bekommen die Nummer der aktuellen Version mit dem Zusatz `-patch.N`; der Pi bietet diese nicht an.

Der englische Changelog ist [CHANGELOG.md](CHANGELOG.md).

## [1.4.1-beta.2] – 2026-12-21

**Ein kleiner Nachschlag zu 1.4.1-beta.1: Mitteilungen auf dem iPhone, Flussdynamik, Videos und das Fenster mit den Neuheiten.**

### Geändert
- **Zeitraffer und Druckaufnahmen** sind jetzt getrennt: Unter Aufträge › Drucke siehst du zuerst die Zeitraffer, die viel größeren Aufnahmen haben eine eigene Liste.
- **Große Videos** (Aufnahmen und Zeitraffer über 80 MB) holt PixxelSpool erst vom Drucker, wenn du auf „Laden“ tippst. Die Größe steht auf dem Knopf. Schließt du das Fenster, bricht das Laden ab.
- **Die Karte eines Drucks** öffnet zuerst den Zeitraffer, auch bei einem fehlgeschlagenen Druck. Die Aufnahme steht mit ihrer Größe in einer eigenen Zeile darunter.
- **Das Fenster „Steuerung“** ist aufgeräumt: Am Rechner werden beide Spalten genutzt, die Druckoptionen stehen rechts, die Kalibrierung links. Am Handy haben die Texte mehr Platz.
- **Pixeluhr:** Solange ein Druck pausiert ist, zeigt sie keinen Fortschritt. Sie meldet einmal „PAUSE“ und zeigt ihn wieder, wenn der Druck weiterläuft.
- **Die Neuheiten** schließt du mit dem × oben rechts. Es bleibt beim Scrollen sichtbar.

### Behoben
- **Push über Home Assistant auf dem iPhone:** Mitteilungen zu Drucken, die am Drucker gestartet wurden oder einen langen Dateinamen haben, kamen nicht an (pausiert, fertig, fehlgeschlagen).
- **Flussdynamik:** Der K-Wert einer Rolle wird gemerkt und im AMS-Slot wieder eingestellt. In 1.4.1-beta.1 ging nur die Auswahl von Hand.
- **Neuheiten:** „Öffnen“ auf den Seiten zu Druckoptionen, Objekte überspringen und Flussdynamik führte am Rechner auf eine fast leere Seite. Jetzt öffnet sich die Druckerkarte, bei den Druckoptionen gleich das Fenster „Steuerung“.
- **Alle Änderungen:** Die Liste scrollt mit dem Fenster und bleibt am Ende nicht mehr hängen.
- **Neuheiten am Handy:** Der Knopf „Öffnen“ ist ohne Scrollen zu sehen.

## [1.4.1-beta.1] – 2026-12-21

**Das ist die Beta von 1.4.1: mehr Kontrolle über deinen Drucker, eine Pixeluhr und neue Filme.** Neu sind **Druckoptionen und Kalibrierung**, **Objekte überspringen**
während des Drucks, **Druckaufnahmen**, eine **Pixeluhr mit AWTRIX NG** und ein Fenster, wenn die **PixxelScale** eine Rolle gewogen hat. Die Filme im
Assistenten und zum Lager sind komplett neu. Rollen, Lager und Einstellungen bleiben.

### Neu
- **Pixeluhr mit AWTRIX NG** (TC001 und TC002): Sie zeigt gescannte Rollen mit ihrem Platz, das Gewicht auf der PixxelScale, fertige Drucke, Hinweise, den Druckfortschritt und das Raumklima, zwischen ihren eigenen Apps. AWTRIX NG und alle ihre Apps bleiben auf der Uhr. PixxelSpool findet sie in deinem Netzwerk, wie die Leser und die Waage. Im Fenster „NFC-Leser“ fügst du sie hinzu und wählst, was sie zeigt, wie lange und ob mit Ton. AWTRIX NG ist ein eigenes Projekt von Blueforcer. Inspiriert von der TC002 von flotomation.
- **Druckoptionen und Kalibrierung:** Im Fenster „Steuerung“ findest du jetzt die KI-Erkennungen mit ihrer Empfindlichkeit, die Prüfung der Druckplatte, Töne und die Erkennung von Verhedderung und Klumpen, je nachdem, was dein Drucker kann. Auch eine Kalibrierung startest du dort.
- **Objekte überspringen**, während ein Druck läuft: Tipp sie im Bild der Druckplatte an oder wähle sie in der Liste, der Rest läuft weiter. Der Druck braucht mindestens zwei Objekte und im Slicer „Objekte beschriften“.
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

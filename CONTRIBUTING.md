# Contributing to PixxelSpool

*Deutsche Fassung weiter unten.*

Thank you for wanting to help! Bug reports and ideas are welcome as
[issues](https://github.com/pixxelhoff/pixxelspool/issues/new/choose); please pick the matching template.
Questions go to [Discussions](https://github.com/pixxelhoff/pixxelspool/discussions), security issues are
reported privately, see [SECURITY.md](SECURITY.md). Pull requests are welcome too.

## How the code is organised

| Place | What is in it |
| --- | --- |
| `filament_tool/main.py` | starts the server, puts the API together |
| `filament_tool/api/` | the API, one file per topic (spools, queue, orders, backups …) |
| `filament_tool/*.py` | the work behind it: database, printers, readers, Home Assistant, statistics |
| `filament_tool/static/js/`, `static/css/` | the interface, one file per topic (`static/film/`: the 3D films of the setup assistant). No build step: the server puts the files together in the order of `static/bundles.json`; they share one scope |
| `filament_tool/locales/` | translations, English is the source; check with `python3 tools/i18n.py` |
| `firmware/` | wireless reader and PixxelScale (ESPHome) |
| `tools/dev/mock.sh` | test server with made-up data, no printer needed |

New packages only if there is no way without them: they also have to be listed in Options › About (`tools/thirdparty.py`,
`tools/licenses.py`).

## License of your contribution

PixxelSpool is licensed under the [GNU AGPL-3.0](LICENSE). By sending a contribution (code, translations,
images, texts) you agree that:

1. your contribution is published under AGPL-3.0, like the rest of the project, and
2. pixxelhoff may also offer your contribution under other license terms, for example as part of a dual
   license. You keep the copyright to your own work.

You also confirm that you wrote the contribution yourself or are allowed to submit it.

To agree, add a sign-off line to each commit (`git commit -s` does this for you):

```
Signed-off-by: Your Name <your@email>
```

This follows the [Developer Certificate of Origin](https://developercertificate.org/), plus the permission in
point 2. If you can't sign off, writing "I agree to CONTRIBUTING.md" in the pull request is enough.

## Name and logo

The names "PixxelSpool" and "pixxelhoff" and their logos are not part of the license; see [NOTICE](NOTICE).

---

# Mitmachen bei PixxelSpool

Danke, dass du helfen möchtest! Fehler und Ideen kannst du gern als
[Issue](https://github.com/pixxelhoff/pixxelspool/issues/new/choose) melden; wähle dafür die passende Vorlage.
Fragen gehören in die [Discussions](https://github.com/pixxelhoff/pixxelspool/discussions), Sicherheitslücken
bitte vertraulich melden, siehe [SECURITY.md](SECURITY.md). Pull Requests sind ebenfalls willkommen.

## So ist der Code aufgeteilt

| Ort | Inhalt |
| --- | --- |
| `filament_tool/main.py` | startet den Server und setzt die API zusammen |
| `filament_tool/api/` | die API, eine Datei je Thema (Spulen, Warteschlange, Bestellungen, Sicherungen …) |
| `filament_tool/*.py` | die Arbeit dahinter: Datenbank, Drucker, Lesegeräte, Home Assistant, Statistik |
| `filament_tool/static/js/`, `static/css/` | die Oberfläche, eine Datei je Thema (`static/film/`: die 3D-Filme des Einrichtungsassistenten). Kein Build-Schritt: Der Server setzt die Dateien in der Reihenfolge von `static/bundles.json` zusammen, sie teilen sich einen Namensraum |
| `filament_tool/locales/` | Übersetzungen, Ausgangssprache ist Englisch; prüfen mit `python3 tools/i18n.py` |
| `firmware/` | Funk-Lesegerät und PixxelScale (ESPHome) |
| `tools/dev/mock.sh` | Testserver mit erfundenen Daten, ohne Drucker |

Neue Pakete nur, wenn es nicht ohne geht: Sie müssen auch unter Optionen › Über stehen (`tools/thirdparty.py`,
`tools/licenses.py`).

## Lizenz deines Beitrags

PixxelSpool steht unter der [GNU AGPL-3.0](LICENSE). Wenn du einen Beitrag schickst (Code, Übersetzungen,
Bilder, Texte), bist du damit einverstanden, dass:

1. dein Beitrag wie der Rest des Projekts unter AGPL-3.0 veröffentlicht wird, und
2. pixxelhoff deinen Beitrag zusätzlich unter anderen Lizenzbedingungen anbieten darf, zum Beispiel als Teil
   einer Doppellizenz. Das Urheberrecht an deiner Arbeit bleibt bei dir.

Außerdem bestätigst du, dass du den Beitrag selbst geschrieben hast oder ihn einreichen darfst.

Zur Zustimmung fügst du jedem Commit eine Sign-off-Zeile hinzu (`git commit -s` macht das automatisch):

```
Signed-off-by: Dein Name <deine@mail>
```

Das folgt dem [Developer Certificate of Origin](https://developercertificate.org/), ergänzt um die Erlaubnis
aus Punkt 2. Falls du kein Sign-off setzen kannst, reicht im Pull Request der Satz „Ich stimme CONTRIBUTING.md zu“.

## Name und Logo

Die Namen „PixxelSpool“ und „pixxelhoff“ und ihre Logos gehören nicht zur Lizenz, siehe [NOTICE](NOTICE).

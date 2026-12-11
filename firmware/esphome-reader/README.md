# Wireless NFC reader – ESPHome version

A small battery reader that reads a spool tag itself and sends it to PixxelSpool over Wi-Fi. It works next to a
reader on a cable. Built with [ESPHome](https://esphome.io): the whole setup is one readable
YAML file plus one small component (`components/bambu_pn532`) that opens Bambu Lab spool tags. Tested on a XIAO
ESP32-C3 with a PN532 V3 over I2C (pairing, Bambu spools, battery) and on an ESP32 DevKitC on a power supply.

## Hardware

| Part | XIAO (recommended, battery optional) | ESP32 DevKitC (if you already have one) |
|---|---|---|
| Board | Seeed XIAO ESP32-C3 | ESP32 DevKitC or similar with ESP32-WROOM-32 (not S3, C6 or H2) |
| NFC | PN532 V3 module, I2C (SW1 ON, SW2 OFF) | same |
| Battery | LiPo 3.7 V, e.g. 2000 mAh 103454, on the XIAO battery pads | none, USB power supply |
| Button | 6x6 mm push button | BOOT button on the board |
| Buzzer | passive buzzer module, e.g. KY-006 (optional; S and −, the VCC of a module with three pins goes to the second VCC of the PN532) | same |
| Battery measurement | 2 × 220 kΩ voltage divider | none |
| Main switch | slide switch in the battery plus line | none |

Tip: desolder the power LED of the PN532 on the battery reader, it drains the battery.
Attach the external antenna of the XIAO: without it the Wi-Fi range is very short (pairing and scans fail quietly).

| PN532 V3 | XIAO ESP32-C3 |
|---|---|
| switches | SW1 **ON**, SW2 OFF (I2C) |
| SDA | D4 (GPIO 6) |
| SCL | D5 (GPIO 7) |
| VCC / GND | 3V3 / GND |
| Button (to GND) | D1 (GPIO 3), also wakes the reader |
| Buzzer signal | D3 (GPIO 5) |
| Battery divider middle | D0 (GPIO 2): BAT+ – 220k – D0 – 220k – GND (easiest: the GND leg of the button) |

If I2C does not work with your board, the fallback is SPI (`pn532_spi`, 4 data wires, SW1 OFF, SW2 ON).

Plain ESP32 dev board (ESP32 DevKitC / NodeMCU-32S with CP2102): `pixxelspool-reader-esp32.yaml`, PN532 SDA -> GPIO21,
SCL -> GPIO22, button = the BOOT button (GPIO0), buzzer GPIO25. No battery: its page shows no battery values and it
never goes to sleep. The browser installer offers the right firmware for both chips.

`pixxelspool-reader-bt.yaml`: the DevKitC variant plus an ESPHome **Bluetooth proxy** for Home
Assistant. Only for a reader on a power supply, the proxy has to stay awake. The installer has its own button for it.

Wiring pictures for both boards (English, German, Spanish): on the installer page, step 3.

## Build and flash

```
uvx --python 3.12 esphome run pixxelspool-reader.yaml   # with uv (https://docs.astral.sh/uv/), or: pip install esphome
```

Keep the build files out of synced folders (iCloud Drive, OneDrive): they create "file 2.cpp" copies that break
the build. `export ESPHOME_DATA_DIR=~/.cache/pixxelspool-esphome` does that (web/build.sh sets it by itself).

Browser install (no tools needed): open https://pixxelhoff.github.io/PixxelSpool/reader/ in Chrome or Edge (or press
**Install reader firmware** in PixxelSpool), connect the reader with a USB data cable and click **Install**. The page
uses ESP Web Tools; Wi-Fi is set over the cable (Improv). It is built from `web/` by
`.github/workflows/reader-firmware.yml`. To try it locally: `web/build.sh --serve`, then open http://localhost:8138.

## Pairing

PixxelSpool: Options › NFC reader › Pair wireless reader → 6-digit code (10 minutes). On the reader's own page
(`http://<reader address>/`) enter **PixxelSpool address** and press Enter, then the **Pairing code** and press
Enter. The reader gets its own token and
keeps it. Hold the button for 10 s to forget the pairing.

## Sounds

click = button / woken up · high beep = spool booked · two high beeps = look at PixxelSpool (new or unknown spool) ·
two low beeps = error or not paired · rising melody = paired · two falling notes = going to sleep ·
three low rising notes = switched on · two rising notes = connected to PixxelSpool (after start, waking up or
Wi-Fi coming back; firmware 0.5.3).

## How it works

- `bambu_pn532` talks to the PN532 over I2C itself (it does not depend on the internals of the stock `pn532`
  component, which change between ESPHome releases): for a tag with a 4-byte UID it derives the sector keys
  (HKDF-SHA256, same as `filament_tool/bambu_tag.py`), reads blocks 0–18 and fires `on_spool(uid, blocks)`.
  A tag that does not open is tried again on the next polls (spool only half on the antenna); after `retries`
  failures `on_read_error` fires.
- The YAML sends that with `http_request` to `POST /api/wreader/scan` (token as Bearer header), says hello every
  30 s (battery, charging, signal, firmware, board, sleep time) and goes to deep sleep after the idle time
  (`sleep_min`; 0 = never, the default for boards without a battery). It can be set in PixxelSpool (Options › NFC
  reader) or on the reader's page (**Sleep after**): a change on the page is sent with `"sleep_local": true` and
  wins, otherwise the reader takes the value PixxelSpool answers with.
- **Battery fitted** (XIAO only, off by default since 0.5.4, the setting survives updates): switch it on for a handheld
  reader. While it is off, the reader sends no battery values and reports itself as "no battery", so it never sleeps
  unless you set a time.
- The reader's page shows **Status**: "Paired with PixxelSpool" or "Not paired". The page itself is ESPHome's and
  only in English.
- Right before deep sleep the reader sends one more hello with `"sleeping": true`, so PixxelSpool shows "asleep" at
  once. Plugging in or pulling the charger is sent right away too (firmware 0.5.1).
- `fw_version` in `pixxelspool-reader.yaml` and `FW_LATEST` in `filament_tool/wireless_reader.py` go together:
  PixxelSpool says "new firmware available" for readers with an older version.
- **Update over Wi-Fi** (from 0.5.1): Options › NFC reader › "Update over Wi-Fi". PixxelSpool answers the next hello
  with `"update": "<base URL>"`; the reader fetches `<base>/<name>.ota.bin` (checked with `<name>.ota.bin.md5`) from the
  installer page and restarts. `web/build.sh` puts these files next to the installer. A failed update plays the error
  sound and keeps the old firmware. Readers before 0.5.1 must be installed once more over the USB cable.
- **NFC module check** (0.5.3): a PN532 that is not found at start (or stops answering, e.g. a loose contact) is
  looked for again every 3 seconds, no restart needed. Each hello sends `"nfc": true/false`; PixxelSpool then shows
  "NFC module not found" instead of "ready". The reader's page has the same as **NFC module** (connected or not).
- **Loose contact** (0.5.4): a poll without a proper answer counts as a fault. After 3 in a row the PN532 is set up again
  (after a short power loss it still takes commands but never answers), 3 within 5 minutes are reported as
  `"shaky": true`. **Wiring test** on the reader's page asks the PN532 many times a second for 60 s: a low note for
  every dropout, a high one when the contact is back, the count under **Wiring test result**.
- Home Assistant users see the reader there as well (`api:`); it never reboots for a missing Home Assistant.

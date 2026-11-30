# Wireless NFC reader – ESPHome version

A small battery reader that reads a spool tag itself and sends it to PixxelSpool over Wi-Fi. It works next to a
reader on a cable. **Experimental (β).** Built with [ESPHome](https://esphome.io): the whole setup is one readable
YAML file plus one small component (`components/bambu_pn532`) that opens Bambu Lab spool tags. Tested on a XIAO
ESP32-C3 with a PN532 V3 over I2C (pairing, Bambu spools, battery) and on an ESP32 DevKitC on a USB cable.

## Hardware

| Part | Handheld (battery) | On a cable |
|---|---|---|
| Board | Seeed XIAO ESP32-C3 | ESP32 DevKitC (CP2102, e.g. AZDelivery) |
| NFC | PN532 V3 module, I2C (SW1 ON, SW2 OFF) | same |
| Battery | LiPo 3.7 V, e.g. 2000 mAh 103454, on the XIAO battery pads | none, USB power |
| Button | 6x6 mm push button | BOOT button on the board |
| Buzzer | passive buzzer module (3 pins) | same |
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
| Battery divider middle | D0 (GPIO 2): BAT+ – 220k – D0 – 220k – GND |

If I2C does not work with your board, the fallback is SPI (`pn532_spi`, 4 data wires, SW1 OFF, SW2 ON).

Plain ESP32 dev board (ESP32 DevKitC / NodeMCU-32S with CP2102): `pixxelspool-reader-esp32.yaml`, PN532 SDA -> GPIO21,
SCL -> GPIO22, button = the BOOT button (GPIO0), buzzer GPIO25, no battery measurement. The browser installer offers
the right firmware for both chips.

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
two low beeps = error or not paired · rising melody = paired · two falling notes = going to sleep.

## How it works

- `bambu_pn532` talks to the PN532 over I2C itself (it does not depend on the internals of the stock `pn532`
  component, which change between ESPHome releases): for a tag with a 4-byte UID it derives the sector keys
  (HKDF-SHA256, same as `filament_tool/bambu_tag.py`), reads blocks 0–18 and fires `on_spool(uid, blocks)`.
  A tag that does not open is tried again on the next polls (spool only half on the antenna); after `retries`
  failures `on_read_error` fires.
- The YAML sends that with `http_request` to `POST /api/wreader/scan` (token as Bearer header), says hello every
  30 s (battery, charging, signal, firmware) and goes to deep sleep after the idle time PixxelSpool sends (`sleep_min`).
- Home Assistant users see the reader there as well (`api:`); it never reboots for a missing Home Assistant.

#!/usr/bin/env bash
# Build the ESPHome reader firmware and put it next to the install page (web/out).
#   web/build.sh            build only
#   web/build.sh --serve    build, then serve the page on http://localhost:8138 (Chrome/Edge, Web Serial)
set -euo pipefail
cd "$(dirname "$0")/.."
# the version the firmware is built and tested with (the same in .github/workflows/reader-firmware.yml)
ESPHOME_VERSION=2026.12.1
# ESPHome: $ESPHOME if set, else an installed "esphome", else run it through uv ("uvx", Python 3.12 has lzma)
if [ -n "${ESPHOME:-}" ]; then read -r -a ESPHOME_CMD <<< "$ESPHOME"
elif command -v esphome >/dev/null; then ESPHOME_CMD=(esphome)
elif command -v uvx >/dev/null; then ESPHOME_CMD=(uvx --python 3.12 "esphome==$ESPHOME_VERSION")
else echo "ESPHome not found: install uv (https://docs.astral.sh/uv/) or ESPHome"; exit 1; fi
# build files outside the repo: a synced folder (iCloud "Documents") makes "file 2.cpp" copies that break the build
export ESPHOME_DATA_DIR="${ESPHOME_DATA_DIR:-$HOME/.cache/pixxelspool-esphome}"
VER=$(grep -m1 'fw_version:' pixxelspool-reader.yaml | sed 's/.*"\(.*\)".*/\1/')
SCALE_VER=$(grep -m1 'fw_version:' pixxelscale.yaml | sed 's/.*"\(.*\)".*/\1/')
mkdir -p web/out
# one firmware per chip: XIAO ESP32-C3 (main reader) and plain ESP32 dev boards; the page picks the right one.
# A second button installs the ESP32 variant with a Bluetooth proxy for Home Assistant (manifest-bt.json).
# The PixxelScale neo has its own firmware and version (manifest-scale.json).
for NAME in pixxelspool-reader pixxelspool-reader-esp32 pixxelspool-reader-bt pixxelscale; do
  "${ESPHOME_CMD[@]}" compile "$NAME.yaml"
  BIN=$(find "$ESPHOME_DATA_DIR/build/$NAME" -name firmware.factory.bin | head -1)
  [ -n "$BIN" ] || { echo "firmware.factory.bin for $NAME not found"; exit 1; }
  cp "$BIN" "web/out/$NAME.factory.bin"
  # #129: the image a reader fetches itself over Wi-Fi (PixxelSpool › Options › NFC reader › Update over Wi-Fi)
  OTA=$(find "$ESPHOME_DATA_DIR/build/$NAME" -name firmware.ota.bin | head -1)
  [ -n "$OTA" ] || { echo "firmware.ota.bin for $NAME not found"; exit 1; }
  cp "$OTA" "web/out/$NAME.ota.bin"
  (cd web/out && { command -v md5sum >/dev/null && md5sum "$NAME.ota.bin" || md5 -r "$NAME.ota.bin"; } | cut -d' ' -f1 > "$NAME.ota.bin.md5")
done
cp web/index.html web/page.js web/lang.js web/licenses.txt web/out/      # licenses.txt: made by tools/licenses.py
# logo and font colours of PixxelSpool for the page
cp ../../filament_tool/static/logo.svg ../../filament_tool/static/neo.webp web/out/
cat > web/out/manifest.json <<JSON
{
  "name": "PixxelSpool wireless reader (ESPHome)",
  "version": "$VER",
  "home_assistant_domain": "esphome",
  "new_install_prompt_erase": true,
  "new_install_improv_wait_time": 15,
  "builds": [
    {"chipFamily": "ESP32-C3", "improv": true, "parts": [{"path": "pixxelspool-reader.factory.bin", "offset": 0}]},
    {"chipFamily": "ESP32", "improv": true, "parts": [{"path": "pixxelspool-reader-esp32.factory.bin", "offset": 0}]}
  ]
}
JSON
cat > web/out/manifest-bt.json <<JSON
{
  "name": "PixxelSpool wireless reader + Bluetooth proxy (ESPHome)",
  "version": "$VER",
  "home_assistant_domain": "esphome",
  "new_install_prompt_erase": true,
  "new_install_improv_wait_time": 15,
  "builds": [
    {"chipFamily": "ESP32", "improv": true, "parts": [{"path": "pixxelspool-reader-bt.factory.bin", "offset": 0}]}
  ]
}
JSON
cat > web/out/manifest-scale.json <<JSON
{
  "name": "PixxelScale neo Beta (ESPHome)",
  "version": "$SCALE_VER",
  "home_assistant_domain": "esphome",
  "new_install_prompt_erase": true,
  "new_install_improv_wait_time": 15,
  "builds": [
    {"chipFamily": "ESP32", "improv": true, "parts": [{"path": "pixxelscale.factory.bin", "offset": 0}]}
  ]
}
JSON
echo "ready: web/out (reader $VER, PixxelScale $SCALE_VER)"
if [ "${1:-}" = "--serve" ]; then
  echo "open http://localhost:8138/ in Chrome or Edge"
  cd web/out && python3 -m http.server 8138 --bind 127.0.0.1
fi

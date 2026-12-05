#!/bin/sh
# Pack dist/PixxelSpool.app into macos/Output/PixxelSpool-<version>-macos.dmg: a small window with a background
# picture, the app and a shortcut to Applications to drag it onto (layout in macos/dmg_settings.py, needs dmgbuild).
# Run from the repository root on a Mac after the PyInstaller build.
set -e
v=$(tr -d '[:space:]' < VERSION)
app=${1:-dist/PixxelSpool.app}
rm -rf build/dmg macos/Output
mkdir -p build/dmg macos/Output
# one TIFF with the normal and the Retina picture, so the background is sharp on both kinds of screen
tiffutil -cathidpicheck macos/dmg/background.png macos/dmg/background@2x.png -out build/dmg/background.tiff
dmgbuild -s macos/dmg_settings.py -D app="$app" -D background=build/dmg/background.tiff -D icon=macos/PixxelSpool.icns \
  "PixxelSpool $v" "macos/Output/PixxelSpool-$v-macos.dmg"
echo "macos/Output/PixxelSpool-$v-macos.dmg"

# Layout of the Mac disk image, read by dmgbuild (macos/make_dmg.sh passes app=, background= and icon= with -D).
# dmgbuild writes the Finder window layout straight into the image, so no Finder is needed (works on GitHub).
import os

app = defines["app"]  # noqa: F821 (given by dmgbuild)

format = "UDZO"
filesystem = "HFS+"
files = [app]
symlinks = {"Applications": "/Applications"}
icon = defines["icon"]  # noqa: F821  (the volume icon)

background = defines["background"]  # noqa: F821  (1x and 2x picture in one TIFF)
window_rect = ((200, 160), (600, 380))
default_view = "icon-view"
show_status_bar = False
show_tab_view = False
show_toolbar = False
show_pathbar = False
show_sidebar = False
include_icon_view_settings = True

icon_size = 128
text_size = 13
icon_locations = {
    os.path.basename(app): (150, 180),
    "Applications": (450, 180),
}

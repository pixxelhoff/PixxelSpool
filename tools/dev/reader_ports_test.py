#!/usr/bin/env python3
"""Offline test: which USB serial ports the reader probes for a PN532 in "auto" (no hardware, no pyserial needed).

    python3 tools/dev/reader_ports_test.py

Radio sticks for Zigbee, Thread and Z-Wave use the same USB-serial chips as PN532 boards. Probing them can reset the
stick and take Zigbee/Thread down in Home Assistant, so they must be skipped. The ports below are made-up list_ports
entries with the product strings real devices report (Sonoff ZBDongle-P/-E, Sonoff MG24, SkyConnect, ZBT-1, ConBee,
SMLIGHT, Zooz) and the /dev/serial/by-id names Linux gives them. A configured port is always used as it is.
"""
import os
import sys
import types
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))


class Port:
    def __init__(self, device, vid, description="n/a", manufacturer=None, product=None, by_id=None):
        self.device, self.vid, self.description = device, vid, description
        self.manufacturer, self.product, self.interface = manufacturer, product, None
        self.hwid = f"USB VID:PID={vid:04X}:0000"
        self.by_id = by_id


PROBE = [      # PN532 boards and plain adapters: must be probed
    Port("/dev/ttyUSB10", 0x1A86, "USB Serial", "QinHeng Electronics", "USB Serial", "usb-1a86_USB_Serial-if00-port0"),
    Port("/dev/ttyUSB11", 0x10C4, "CP2102 USB to UART Bridge Controller", "Silicon Labs",
         "CP2102 USB to UART Bridge Controller", "usb-Silicon_Labs_CP2102_USB_to_UART_Bridge_Controller_0001-if00-port0"),
    Port("/dev/ttyUSB12", 0x0403, "FT232R USB UART", "FTDI", "FT232R USB UART", "usb-FTDI_FT232R_USB_UART_A50285BI-if00-port0"),
    Port("/dev/ttyUSB13", 0x067B, "USB-Serial Controller", "Prolific Technology Inc.", "USB-Serial Controller"),
    Port("COM5", 0x10C4, "Silicon Labs CP210x USB to UART Bridge (COM5)", "Silicon Labs"),      # Windows
    Port("/dev/cu.usbserial-1420", 0x1A86, "USB2.0-Serial"),                                     # Mac
]
SKIP = [       # radio sticks: must never be probed
    Port("/dev/ttyUSB0", 0x10C4, "Sonoff Zigbee 3.0 USB Dongle Plus V2", "Itead", "Sonoff Zigbee 3.0 USB Dongle Plus V2",
         "usb-Itead_Sonoff_Zigbee_3.0_USB_Dongle_Plus_V2_0123456789abcdef0123456789abcdef-if00-port0"),
    Port("/dev/ttyUSB1", 0x10C4, "SONOFF Dongle Plus MG24", "SONOFF", "SONOFF Dongle Plus MG24",
         "usb-SONOFF_SONOFF_Dongle_Plus_MG24_fedcba9876543210fedcba9876543210-if00-port0"),
    Port("/dev/ttyUSB2", 0x1A86, "SONOFF Zigbee 3.0 USB Dongle Plus V2", "ITEAD", "SONOFF Zigbee 3.0 USB Dongle Plus V2",
         "usb-ITEAD_SONOFF_Zigbee_3.0_USB_Dongle_Plus_V2_20231025-if00"),
    Port("/dev/ttyUSB3", 0x10C4, "SkyConnect v1.0", "Nabu Casa", "SkyConnect v1.0", "usb-Nabu_Casa_SkyConnect_v1.0_8a36-if00-port0"),
    Port("/dev/ttyUSB4", 0x10C4, "Home Assistant Connect ZBT-1", "Nabu Casa", "Home Assistant Connect ZBT-1"),
    Port("/dev/ttyUSB5", 0x0403, "ConBee II", "dresden elektronik ingenieurtechnik GmbH", "ConBee II"),
    Port("/dev/ttyUSB6", 0x1A86, "USB Serial", None, None, "usb-SMLIGHT_SLZB-07_b2a5-if00-port0"),   # only by-id knows it
    Port("/dev/ttyUSB7", 0x10C4, "Zooz 800 Z-Wave Stick", "Zooz", "800 Z-Wave Stick"),
    Port("/dev/ttyUSB8", 0x10C4, "CP2102N", None, None, "usb-Silicon_Labs_Thread_RCP_01-if00-port0"),
    Port("/dev/ttyUSB9", 0x10C4, "zzh! CC2652R", "Electrolama", "zzh!"),
]
OTHER = [Port("/dev/ttyACM0", 0x2341, "Arduino Uno")]     # not a USB-UART chip of PN532 boards: never probed


def main() -> int:
    ports = PROBE + SKIP + OTHER
    list_ports = types.SimpleNamespace(comports=lambda: ports)       # stand-in for pyserial
    serial = types.ModuleType("serial")
    serial.tools = types.SimpleNamespace(list_ports=list_ports)
    sys.modules["serial"], sys.modules["serial.tools"] = serial, serial.tools
    sys.modules["serial.tools.list_ports"] = list_ports

    from filament_tool import reader
    by_id = {os.path.realpath(p.device): [p.by_id] for p in ports if p.by_id}
    reader._by_id_names = lambda: by_id

    found = reader.serial_ports()
    bad = [p.device for p in PROBE if p.device not in found] + [p.device for p in SKIP + OTHER if p.device in found]
    for p in PROBE + SKIP:
        print(("probe " if p.device in found else "skip  ") + f"{p.device:24} {p.product or p.description}")
    if reader.serial_ports("/dev/ttyUSB0") != ["/dev/ttyUSB0"]:
        bad.append("configured port")
    print("OK" if not bad else f"FAILED: {bad}")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())

#pragma once
// Is a computer connected over USB? The ESP32-C3's USB block counts the start-of-frame packets a host
// sends every millisecond; if the counter moves, a computer is on the cable (and charges the battery).
// A plain phone charger sends no frames, so charging from it is only seen through the battery voltage.
#include <cstdint>
#if __has_include("soc/usb_serial_jtag_struct.h")
#include "soc/usb_serial_jtag_struct.h"
inline uint32_t usb_sof_frame() { return USB_SERIAL_JTAG.fram_num.sof_frame_index; }
#else
inline uint32_t usb_sof_frame() { return 0; }
#endif

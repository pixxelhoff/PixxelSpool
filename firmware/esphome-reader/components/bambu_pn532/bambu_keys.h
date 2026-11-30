// Sector keys of Bambu Lab spool tags: HKDF-SHA256 over the 4-byte UID, the same as derive_keys() in
// filament_tool/bambu_tag.py (salt and context from https://github.com/Bambu-Research-Group/RFID-Tag-Guide).
#pragma once
#include <mbedtls/md.h>
#include <string.h>
#include <stdint.h>

namespace esphome {
namespace bambu_pn532 {

static const uint8_t BAMBU_MASTER[16] = {0x9A, 0x75, 0x9C, 0xF2, 0xC4, 0xF7, 0xCA, 0xFF,
                                         0x22, 0x2C, 0xB9, 0x76, 0x9B, 0x41, 0xBC, 0x96};
static const uint8_t BAMBU_CONTEXT[7] = {'R', 'F', 'I', 'D', '-', 'A', 0};

static void hmac_sha256(const uint8_t *key, size_t key_len, const uint8_t *msg, size_t msg_len, uint8_t out[32]) {
  mbedtls_md_hmac(mbedtls_md_info_from_type(MBEDTLS_MD_SHA256), key, key_len, msg, msg_len, out);
}

// keys[sector][0..5] = key A of each of the 16 sectors
static void bambu_keys(const uint8_t uid[4], uint8_t keys[16][6]) {
  uint8_t prk[32], t[32], msg[32 + sizeof BAMBU_CONTEXT + 1], okm[16 * 6 + 32];
  hmac_sha256(BAMBU_MASTER, sizeof BAMBU_MASTER, uid, 4, prk);
  size_t have = 0, t_len = 0;
  for (uint8_t i = 1; have < 16 * 6; i++) {
    memcpy(msg, t, t_len);
    memcpy(msg + t_len, BAMBU_CONTEXT, sizeof BAMBU_CONTEXT);
    msg[t_len + sizeof BAMBU_CONTEXT] = i;
    hmac_sha256(prk, 32, msg, t_len + sizeof BAMBU_CONTEXT + 1, t);
    t_len = 32;
    memcpy(okm + have, t, 32);
    have += 32;
  }
  for (int k = 0; k < 16; k++)
    memcpy(keys[k], okm + k * 6, 6);
}

}  // namespace bambu_pn532
}  // namespace esphome

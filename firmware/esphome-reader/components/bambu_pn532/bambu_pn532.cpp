#include "bambu_pn532.h"
#include "bambu_keys.h"
#include "esphome/core/hal.h"
#include "esphome/core/log.h"

namespace esphome {
namespace bambu_pn532 {

static const char *const TAG = "bambu_pn532";

static const uint8_t CMD_GET_FIRMWARE = 0x02;
static const uint8_t CMD_SAM_CONFIG = 0x14;
static const uint8_t CMD_RF_CONFIG = 0x32;
static const uint8_t CMD_POWER_DOWN = 0x16;
static const uint8_t CMD_IN_DATA_EXCHANGE = 0x40;
static const uint8_t CMD_IN_LIST_PASSIVE_TARGET = 0x4A;
static const uint8_t CMD_IN_RELEASE = 0x52;
static const uint8_t ACTIVATION_RETRIES = 0x02;  // as in filament_tool/reader.py, which asks the same module over USB
static const uint8_t MIFARE_AUTH_A = 0x60;
static const uint8_t MIFARE_READ = 0x30;

static std::string to_hex(const std::vector<uint8_t> &b) {
  static const char *d = "0123456789ABCDEF";
  std::string s;
  for (uint8_t c : b) {
    s += d[c >> 4];
    s += d[c & 15];
  }
  return s;
}

// ------------------------------------------------------------------------------------------------ frame protocol

bool BambuPN532::is_ready_() {
  uint8_t status = 0;
  if (this->read(&status, 1) != i2c::ERROR_OK)
    return false;
  return status & 0x01;
}

bool BambuPN532::wait_ready_(uint32_t timeout_ms) {
  uint32_t start = millis();
  while (millis() - start < timeout_ms) {
    if (this->is_ready_())
      return true;
    delay(2);
  }
  return false;
}

bool BambuPN532::send_command_(const std::vector<uint8_t> &cmd) {
  std::vector<uint8_t> f = {0x00, 0x00, 0xFF};
  uint8_t len = cmd.size() + 1;
  f.push_back(len);
  f.push_back(~len + 1);
  f.push_back(0xD4);
  uint8_t sum = 0xD4;
  for (uint8_t c : cmd) {
    f.push_back(c);
    sum += c;
  }
  f.push_back(~sum + 1);
  f.push_back(0x00);
  if (this->write(f.data(), f.size()) != i2c::ERROR_OK) {
    delay(2);  // the PN532 may need a first transfer to wake up
    if (this->write(f.data(), f.size()) != i2c::ERROR_OK)
      return false;
  }
  if (!this->wait_ready_(20))
    return false;
  uint8_t ack[7];  // status + 00 00 FF 00 FF 00
  if (this->read(ack, sizeof ack) != i2c::ERROR_OK)
    return false;
  return ack[1] == 0x00 && ack[2] == 0x00 && ack[3] == 0xFF && ack[4] == 0x00 && ack[5] == 0xFF;
}

bool BambuPN532::read_response_(uint8_t cmd, std::vector<uint8_t> &out) {
  uint8_t buf[64];
  if (this->read(buf, sizeof buf) != i2c::ERROR_OK)
    return false;
  // buf[0] = status; then (00) 00 FF LEN LCS D5 cmd+1 data... DCS 00
  size_t i = 1;
  while (i + 1 < sizeof buf && !(buf[i] == 0x00 && buf[i + 1] == 0xFF))
    i++;
  i += 2;
  if (i + 2 >= sizeof buf)
    return false;
  uint8_t len = buf[i], lcs = buf[i + 1];
  if (uint8_t(len + lcs) != 0 || len < 2 || i + 2 + len + 1 > sizeof buf)
    return false;
  const uint8_t *d = buf + i + 2;
  if (d[0] != 0xD5 || d[1] != cmd + 1)
    return false;
  uint8_t sum = 0;
  for (uint8_t k = 0; k < len; k++)
    sum += d[k];
  if (uint8_t(sum + d[len]) != 0)
    return false;
  out.assign(d + 2, d + len);
  return true;
}

bool BambuPN532::command_(const std::vector<uint8_t> &cmd, std::vector<uint8_t> &out, uint32_t timeout_ms) {
  if (!this->send_command_(cmd))
    return false;
  if (!this->wait_ready_(timeout_ms))
    return false;
  return this->read_response_(cmd[0], out);
}

// ------------------------------------------------------------------------------------------------ component

// A PN532 that is not found is not given up: a loose contact (wires, pin headers) can come back. update() looks for
// it again every few seconds, and a PN532 that stops answering is set up again. The reader reports the state to
// PixxelSpool (hello "nfc"), so it shows "NFC module not found" instead of "ready".
static const uint32_t RETRY_MS = 3000;
static const uint8_t MAX_POLL_FAILS = 3;    // polls in a row (about 2 s) the PN532 did not take or answer
static const uint32_t SHAKY_MS = 300000;    // this long after the last of three faults "loose contact" goes away

bool BambuPN532::init_() {
  std::vector<uint8_t> r;
  bool ok = false;
  for (int i = 0; i < 4 && !ok; i++) {
    ok = this->command_({CMD_GET_FIRMWARE}, r);
    if (!ok)
      delay(50);
  }
  if (!ok || r.size() < 4)
    return false;
  ESP_LOGI(TAG, "PN5%02X firmware %u.%u", r[0], r[1], r[2]);
  if (!this->command_({CMD_SAM_CONFIG, 0x01, 0x14, 0x00}, r)) {  // normal mode, no IRQ pin
    ESP_LOGW(TAG, "SAM configuration failed");
    return false;
  }
  // MaxRetries: the last byte is how often a poll tries again to wake a tag (0xFF: until one comes). Some PN532 boards
  // miss the first try; with two more an empty poll still answers long before update() calls it late
  this->command_({CMD_RF_CONFIG, 0x05, 0xFF, 0x01, ACTIVATION_RETRIES}, r);
  return true;
}

void BambuPN532::set_present_(bool on) {
  if (on == this->present_)
    return;
  this->present_ = on;
  this->waiting_ = false;
  this->poll_fails_ = 0;
  this->current_uid_.clear();
  if (on) {
    this->status_clear_warning();
  } else {
    this->status_set_warning();
  }
}

void BambuPN532::setup() {
  this->last_init_ = millis();
  if (this->init_()) {
    this->set_present_(true);
  } else {
    ESP_LOGE(TAG, "PN532 not found. Check wiring and the I2C switches (SW1 ON, SW2 OFF). Trying again.");
    this->status_set_warning();
  }
}

void BambuPN532::dump_config() {
  ESP_LOGCONFIG(TAG, "PN532 for Bambu Lab spools:");
  LOG_I2C_DEVICE(this);
  LOG_UPDATE_INTERVAL(this);
  ESP_LOGCONFIG(TAG, "  Retries: %u", this->retries_);
  if (!this->present_)
    ESP_LOGE(TAG, "  Not found (trying again every %u s)", (unsigned) (RETRY_MS / 1000));
}

void BambuPN532::update() {
  if (this->is_testing())
    return;
  if (!this->present_) {
    if (millis() - this->last_init_ < RETRY_MS)
      return;
    this->last_init_ = millis();
    if (this->init_()) {
      ESP_LOGI(TAG, "PN532 answers again");
      this->set_present_(true);
    }
    return;
  }
  this->loop();  // a slow web request may have held everything up: take an answer that is there before calling it late
  if (!this->present_)
    return;
  if (this->waiting_ && millis() - this->sent_at_ < 500)
    return;
  bool failed = this->waiting_;  // the last poll got no answer
  this->waiting_ = false;
  if (!failed && this->send_command_({CMD_IN_LIST_PASSIVE_TARGET, 0x01, 0x00})) {  // 1 tag, ISO14443A
    this->waiting_ = true;       // poll_fails_ goes back to 0 only with the answer: after a short power loss the
    this->sent_at_ = millis();   // PN532 still takes commands, but has lost its setup and never answers them
    return;
  }
  this->fault_();
}

void BambuPN532::fault_() {
  this->faults_[2] = this->faults_[1];
  this->faults_[1] = this->faults_[0];
  this->faults_[0] = millis() | 1;  // never 0 (= none)
  if (++this->poll_fails_ < MAX_POLL_FAILS)
    return;
  ESP_LOGW(TAG, "PN532 stopped answering (loose contact?). Setting it up again.");
  this->poll_fails_ = 0;
  this->last_init_ = millis();
  if (!this->init_())
    this->set_present_(false);
}

bool BambuPN532::is_shaky() const {
  return this->present_ && this->faults_[2] != 0 && millis() - this->faults_[0] < SHAKY_MS &&
         this->faults_[0] - this->faults_[2] < SHAKY_MS;
}

// ------------------------------------------------------------------------------------------------ wiring test

void BambuPN532::start_test(uint32_t ms) {
  this->waiting_ = false;
  this->test_drops_ = 0;
  this->test_contact_ = true;
  this->test_until_ = (millis() + ms) | 1;
  ESP_LOGI(TAG, "Wiring test started: move one wire after the other");
}

void BambuPN532::test_step_() {
  if (int32_t(millis() - this->test_until_) >= 0) {
    this->test_until_ = 0;
    for (uint32_t &f : this->faults_)
      f = 0;  // the test result counts now
    this->poll_fails_ = 0;
    this->last_init_ = millis();
    this->set_present_(this->init_());  // a dropout of the power wire has cleared its setup
    ESP_LOGI(TAG, "Wiring test done: %u dropouts", this->test_drops_);
    return;
  }
  if (millis() - this->test_last_ < 40)
    return;
  std::vector<uint8_t> r;
  bool ok = this->command_({CMD_GET_FIRMWARE}, r, 40) && r.size() >= 4;
  this->test_last_ = millis();
  if (ok == this->test_contact_)
    return;
  this->test_contact_ = ok;
  if (!ok) {
    this->test_drops_++;
    ESP_LOGW(TAG, "Dropout %u", this->test_drops_);
  }
  this->on_contact_.call(ok);
}

void BambuPN532::loop() {
  if (this->is_testing()) {
    this->test_step_();
    return;
  }
  if (!this->waiting_ || !this->is_ready_())
    return;
  this->waiting_ = false;
  std::vector<uint8_t> resp;
  if (this->read_response_(CMD_IN_LIST_PASSIVE_TARGET, resp)) {
    this->poll_fails_ = 0;
  } else {
    resp.clear();
    this->fault_();  // garbled
  }
  this->handle_target_(resp);
}

// resp: NbTg, Tg, SENS_RES(2), SEL_RES, NFCIDLength, NFCID...
void BambuPN532::handle_target_(const std::vector<uint8_t> &resp) {
  if (resp.size() < 6 || resp[0] != 1 || resp.size() < 6u + resp[5]) {
    if (this->missed_ < 255 && ++this->missed_ >= 5)
      this->current_uid_.clear();  // gone for ~1.5 s: the same spool may be scanned again
    return;
  }
  this->missed_ = 0;
  std::vector<uint8_t> uid(resp.begin() + 6, resp.begin() + 6 + resp[5]);
  if (uid == this->current_uid_)
    return;  // still on the reader
  std::string blocks;
  if (uid.size() == 4 && !this->read_bambu_(uid, blocks)) {
    if (uid != this->failed_uid_) {
      this->failed_uid_ = uid;
      this->fails_ = 0;
    }
    if (++this->fails_ == this->retries_) {
      ESP_LOGW(TAG, "Tag %s not readable", to_hex(uid).c_str());
      this->on_error_.call(to_hex(uid));
    }
    return;  // the next poll selects it again
  }
  std::vector<uint8_t> r;
  this->command_({CMD_IN_RELEASE, 0x01}, r);
  this->current_uid_ = uid;
  this->failed_uid_.clear();
  this->fails_ = 0;
  ESP_LOGI(TAG, "Tag %s%s", to_hex(uid).c_str(), blocks.empty() ? " (not a Bambu tag)" : " (Bambu spool)");
  this->on_spool_.call(to_hex(uid), blocks);
}

// ------------------------------------------------------------------------------------------------ MIFARE Classic

bool BambuPN532::auth_(const std::vector<uint8_t> &uid, uint8_t block, const uint8_t key[6]) {
  std::vector<uint8_t> cmd = {CMD_IN_DATA_EXCHANGE, 0x01, MIFARE_AUTH_A, block};
  cmd.insert(cmd.end(), key, key + 6);
  cmd.insert(cmd.end(), uid.begin(), uid.end());
  std::vector<uint8_t> r;
  return this->command_(cmd, r) && !r.empty() && r[0] == 0x00;
}

bool BambuPN532::read_block_(uint8_t block, std::vector<uint8_t> &data) {
  std::vector<uint8_t> r;
  if (!this->command_({CMD_IN_DATA_EXCHANGE, 0x01, MIFARE_READ, block}, r) || r.size() < 17 || r[0] != 0x00)
    return false;
  data.assign(r.begin() + 1, r.begin() + 17);
  return true;
}

bool BambuPN532::read_bambu_(const std::vector<uint8_t> &uid, std::string &json) {
  uint8_t keys[16][6];
  bambu_keys(uid.data(), keys);
  json = "{";
  for (uint8_t sector = 0; sector < 5; sector++) {
    uint8_t first = sector * 4;
    if (!this->auth_(uid, first, keys[sector])) {
      ESP_LOGD(TAG, "%s: sector %u does not open (not a Bambu tag, or moved)", to_hex(uid).c_str(), sector);
      return false;
    }
    for (uint8_t b = first; b < first + 3; b++) {
      std::vector<uint8_t> data;
      if (!this->read_block_(b, data)) {
        ESP_LOGD(TAG, "%s: block %u not readable", to_hex(uid).c_str(), b);
        return false;
      }
      if (json.size() > 1)
        json += ",";
      json += "\"" + std::to_string(b) + "\":\"" + to_hex(data) + "\"";
    }
  }
  json += "}";
  return true;
}

bool BambuPN532::power_down() {
  std::vector<uint8_t> r;
  this->waiting_ = false;
  return this->command_({CMD_POWER_DOWN, 0xA0}, r);  // wake up again on I2C
}

}  // namespace bambu_pn532
}  // namespace esphome

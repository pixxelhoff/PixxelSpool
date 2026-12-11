#pragma once

#include "esphome/core/automation.h"
#include "esphome/core/component.h"
#include "esphome/core/helpers.h"
#include "esphome/components/i2c/i2c.h"

#include <string>
#include <vector>

namespace esphome {
namespace bambu_pn532 {

class BambuPN532 : public PollingComponent, public i2c::I2CDevice {
 public:
  void setup() override;
  void update() override;
  void loop() override;
  void dump_config() override;
  float get_setup_priority() const override { return setup_priority::DATA; }

  void set_retries(uint8_t n) { this->retries_ = n; }
  void add_on_spool_callback(std::function<void(std::string, std::string)> &&cb) { this->on_spool_.add(std::move(cb)); }
  void add_on_read_error_callback(std::function<void(std::string)> &&cb) { this->on_error_.add(std::move(cb)); }
  // put the PN532 to sleep (before the ESP32 goes to deep sleep)
  bool power_down();
  // the PN532 answers (found at start, or again after a loose contact); the reader tells PixxelSpool
  bool is_present() const { return this->present_; }
  // it answers, but with dropouts: a loose contact (3 or more polls without an answer within 5 minutes)
  bool is_shaky() const;
  // wiring test: ask the PN532 many times a second, on_contact reports every dropout (false) and return (true)
  void start_test(uint32_t ms);
  bool is_testing() const { return this->test_until_ != 0; }
  uint32_t test_left_s() const { return this->is_testing() ? (this->test_until_ - millis()) / 1000 + 1 : 0; }
  uint16_t test_drops() const { return this->test_drops_; }
  bool test_contact() const { return this->test_contact_; }
  void add_on_contact_callback(std::function<void(bool)> &&cb) { this->on_contact_.add(std::move(cb)); }

 protected:
  // PN532 frame protocol over I2C (user manual UM0701-02, chapter 6.2)
  bool send_command_(const std::vector<uint8_t> &cmd);           // write frame + wait for ACK
  bool wait_ready_(uint32_t timeout_ms);
  bool is_ready_();
  bool read_response_(uint8_t cmd, std::vector<uint8_t> &out);    // data after D5 <cmd+1>
  bool command_(const std::vector<uint8_t> &cmd, std::vector<uint8_t> &out, uint32_t timeout_ms = 100);
  bool auth_(const std::vector<uint8_t> &uid, uint8_t block, const uint8_t key[6]);
  bool read_block_(uint8_t block, std::vector<uint8_t> &data);
  bool read_bambu_(const std::vector<uint8_t> &uid, std::string &json);
  void handle_target_(const std::vector<uint8_t> &resp);
  bool init_();                  // find the PN532 and set it up
  void set_present_(bool on);
  void fault_();                // a poll without a proper answer
  void test_step_();

  bool waiting_{false};          // InListPassiveTarget sent, answer pending
  uint32_t sent_at_{0};
  std::vector<uint8_t> current_uid_;   // tag that is on the reader and was reported
  std::vector<uint8_t> failed_uid_;
  uint8_t fails_{0};
  uint8_t retries_{4};
  uint8_t missed_{0};            // polls without a tag (the tag counts as gone after 5)
  bool present_{false};
  uint32_t last_init_{0};        // millis() of the last attempt to find the PN532
  uint8_t poll_fails_{0};        // polls in a row the PN532 did not take or answer
  uint32_t faults_[3]{0, 0, 0};  // millis() of the last three faults, newest first (0 = none)
  uint32_t test_until_{0}, test_last_{0};
  uint16_t test_drops_{0};
  bool test_contact_{true};
  CallbackManager<void(bool)> on_contact_;
  CallbackManager<void(std::string, std::string)> on_spool_;
  CallbackManager<void(std::string)> on_error_;
};

class SpoolTrigger : public Trigger<std::string, std::string> {
 public:
  explicit SpoolTrigger(BambuPN532 *parent) {
    parent->add_on_spool_callback([this](std::string uid, std::string blocks) { this->trigger(uid, blocks); });
  }
};

class ReadErrorTrigger : public Trigger<std::string> {
 public:
  explicit ReadErrorTrigger(BambuPN532 *parent) {
    parent->add_on_read_error_callback([this](std::string uid) { this->trigger(uid); });
  }
};

class ContactTrigger : public Trigger<bool> {
 public:
  explicit ContactTrigger(BambuPN532 *parent) {
    parent->add_on_contact_callback([this](bool ok) { this->trigger(ok); });
  }
};

}  // namespace bambu_pn532
}  // namespace esphome

"""PN532 over I2C that reads Bambu Lab spool tags (MIFARE Classic, keys derived from the UID).

Stand-alone on purpose: it only uses ESPHome's I2C bus, not the internals of the stock pn532 component (those
change between ESPHome releases). It looks for a tag every `update_interval`; a tag with a 4-byte UID is opened
with the Bambu keys and blocks 0-18 go to on_spool as JSON, so the receiver (PixxelSpool) decodes them. Other tags
(stickers, cards) come with an empty blocks string.
"""
from esphome import automation
import esphome.codegen as cg
from esphome.components import i2c
import esphome.config_validation as cv
from esphome.const import CONF_ID, CONF_TRIGGER_ID

DEPENDENCIES = ["i2c"]

CONF_ON_SPOOL = "on_spool"
CONF_ON_READ_ERROR = "on_read_error"
CONF_ON_CONTACT = "on_contact"
CONF_RETRIES = "retries"

bambu_ns = cg.esphome_ns.namespace("bambu_pn532")
BambuPN532 = bambu_ns.class_("BambuPN532", cg.PollingComponent, i2c.I2CDevice)
SpoolTrigger = bambu_ns.class_("SpoolTrigger", automation.Trigger.template(cg.std_string, cg.std_string))
ReadErrorTrigger = bambu_ns.class_("ReadErrorTrigger", automation.Trigger.template(cg.std_string))
ContactTrigger = bambu_ns.class_("ContactTrigger", automation.Trigger.template(cg.bool_))
PowerDownAction = bambu_ns.class_("PowerDownAction", automation.Action)

CONFIG_SCHEMA = (
    cv.Schema(
        {
            cv.GenerateID(): cv.declare_id(BambuPN532),
            cv.Optional(CONF_RETRIES, default=4): cv.int_range(min=1, max=20),
            cv.Optional(CONF_ON_SPOOL): automation.validate_automation(
                {cv.GenerateID(CONF_TRIGGER_ID): cv.declare_id(SpoolTrigger)}
            ),
            cv.Optional(CONF_ON_READ_ERROR): automation.validate_automation(
                {cv.GenerateID(CONF_TRIGGER_ID): cv.declare_id(ReadErrorTrigger)}
            ),
            cv.Optional(CONF_ON_CONTACT): automation.validate_automation(
                {cv.GenerateID(CONF_TRIGGER_ID): cv.declare_id(ContactTrigger)}
            ),
        }
    )
    .extend(cv.polling_component_schema("300ms"))
    .extend(i2c.i2c_device_schema(0x24))
)


async def to_code(config):
    var = cg.new_Pvariable(config[CONF_ID])
    await cg.register_component(var, config)
    await i2c.register_i2c_device(var, config)
    cg.add(var.set_retries(config[CONF_RETRIES]))
    for conf in config.get(CONF_ON_SPOOL, []):
        trigger = cg.new_Pvariable(conf[CONF_TRIGGER_ID], var)
        await automation.build_automation(trigger, [(cg.std_string, "uid"), (cg.std_string, "blocks")], conf)
    for conf in config.get(CONF_ON_READ_ERROR, []):
        trigger = cg.new_Pvariable(conf[CONF_TRIGGER_ID], var)
        await automation.build_automation(trigger, [(cg.std_string, "uid")], conf)
    for conf in config.get(CONF_ON_CONTACT, []):
        trigger = cg.new_Pvariable(conf[CONF_TRIGGER_ID], var)
        await automation.build_automation(trigger, [(cg.bool_, "ok")], conf)

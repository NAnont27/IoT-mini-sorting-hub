"""Pi directly reads AS5600 + BH1750, then publishes actual measurements via MQTT.

D028 (360-degree conveyor servo): the belt shaft turns more than one revolution between HOME
and the far bin, so the AS5600 is sampled fast (~100 Hz) and unwrapped into a multi-turn
`position_deg` (cumulative degrees). The turn count lives only in this process; it is saved
to gateway/data/position.json and restored on restart only if the magnet has not moved
(otherwise `position_restored=false` and the backend asks for a re-home).
"""
import json
import os
import time
import uuid
from pathlib import Path

import paho.mqtt.client as mqtt
from dotenv import load_dotenv
from smbus2 import SMBus, i2c_msg

load_dotenv(Path(__file__).with_name(".env"))

SAMPLE_S = 0.01        # AS5600 read period; the shaft must turn < 180 deg between reads
PUBLISH_S = 0.05       # 20 Hz to the backend closed loop
LIGHT_S = 0.5          # BH1750 is slow and not part of the loop
STATE_PATH = Path(__file__).with_name("data") / "position.json"
RESTORE_TOLERANCE_DEG = 20


def wrap(delta):
    return (delta + 180) % 360 - 180


def load_state(raw):
    """Return (position, restored). Restores only when the magnet is where it was left."""
    try:
        saved = json.loads(STATE_PATH.read_text(encoding="utf-8"))
        if abs(wrap(raw - saved["raw"])) <= RESTORE_TOLERANCE_DEG:
            return saved["position"] + wrap(raw - saved["raw"]), True
    except (OSError, ValueError, KeyError, TypeError):
        pass
    return raw, False


def save_state(raw, position):
    STATE_PATH.parent.mkdir(exist_ok=True)
    tmp = STATE_PATH.with_suffix(".tmp")
    tmp.write_text(json.dumps({"raw": raw, "position": position}), encoding="utf-8")
    tmp.replace(STATE_PATH)


def read_angle(bus):
    status = bus.read_byte_data(0x36, 0x0B)
    valid = bool(status & 0x20) and not bool(status & 0x18)
    if not valid:
        return status, None
    data = bus.read_i2c_block_data(0x36, 0x0C, 2)
    return status, (((data[0] << 8) | data[1]) & 0xFFF) * 360 / 4096


def main():
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="hub-pi-sensors")
    client.username_pw_set(os.environ["MQTT_USER"], os.environ["MQTT_PASSWORD"])
    zero_request = {"pending": False}

    def on_message(_client, _userdata, message):
        try:
            if json.loads(message.payload).get("action") == "zero":
                zero_request["pending"] = True
        except (ValueError, AttributeError):
            pass

    client.on_connect = lambda c, *_: c.subscribe("sorter/gateway/cmd", qos=1)
    client.on_message = on_message
    client.connect(os.getenv("MQTT_HOST", "127.0.0.1"), int(os.getenv("MQTT_PORT", "1883")))
    client.loop_start()
    session = uuid.uuid4().hex
    start = time.monotonic()
    seq = 0
    light_started = False
    light = {"light_valid": False}
    angle = {"angle_valid": False}
    raw = position = None
    restored = False
    last_publish = last_light = last_save = 0.0
    saved_position = None
    with SMBus(1) as bus:
        try:
            while True:
                now = time.monotonic()
                try:
                    status, value = read_angle(bus)
                    angle = {"magnet_status": status, "angle_valid": value is not None}
                    if value is not None:
                        if raw is None:
                            position, restored = load_state(value)
                        else:
                            position += wrap(value - raw)
                        raw = value
                        angle.update(angle_deg=value, position_deg=round(position, 2))
                except OSError as exc:
                    angle = {"angle_valid": False, "angle_error": str(exc)}
                if now - last_light >= LIGHT_S:
                    last_light = now
                    try:
                        if not light_started:
                            bus.write_byte(0x23, 0x01)
                            bus.write_byte(0x23, 0x10)
                            time.sleep(0.2)
                            light_started = True
                        message = i2c_msg.read(0x23, 2)
                        bus.i2c_rdwr(message)
                        data = list(message)
                        light = {"light_lux": ((data[0] << 8) | data[1]) / 1.2, "light_valid": True}
                    except OSError as exc:
                        light_started = False
                        light = {"light_valid": False, "light_error": str(exc)}
                if zero_request["pending"] and raw is not None:
                    zero_request["pending"] = False
                    position = 0.0  # web "ตั้งเป็น 0°"; backend already shifted saved points
                    angle["position_deg"] = 0.0
                    save_state(raw, position)
                    saved_position = position
                if now - last_publish >= PUBLISH_S:
                    last_publish = now
                    payload = {"schema_version": 1, "device_id": "gateway-01",
                               "session_id": session, "seq": seq,
                               "uptime_ms": int((now - start) * 1000),
                               "position_restored": restored, **angle, **light}
                    client.publish("sorter/gateway", json.dumps(payload), qos=1, retain=False)
                    seq += 1
                if raw is not None and now - last_save >= 1.0 and position != saved_position:
                    last_save = now
                    saved_position = position
                    save_state(raw, position)
                time.sleep(SAMPLE_S)
        finally:
            if raw is not None:
                save_state(raw, position)
            client.disconnect()
            client.loop_stop()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass

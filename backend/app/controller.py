"""Single-owner state machine. It never treats a command ACK as a parcel arrival.

D027 flow: weigh at a separate scale station -> operator lifts the parcel onto the conveyor
(E18 + SRF05 + camera at the conveyor pickup) -> decide A/B/HOLD -> conveyor (MG996R) to the
bin angle verified by AS5600 -> pusher (MG90S) diverts -> E18 clear -> conveyor returns HOME.

D028: the conveyor servo is a 360-degree (continuous) MG996R. It has no position of its own:
this controller closes the loop by streaming DRIVE speed commands (each with a short TTL the
ESP32 enforces) until the gateway's multi-turn AS5600 `position_deg` sits on the saved point.
Saved points (`target_angles_deg`) are therefore cumulative degrees, may exceed 360 or be < 0.
"""
import copy
import os
import time
import uuid

from .store import utc_now

BINS = ("A", "B", "HOLD")
ANGLE_POINTS = BINS + ("HOME",)  # D027: HOME = conveyor pickup position (fourth saved angle)
TRAY_IR = "tray"  # D027: the single E18 (GPIO11) now watches the conveyor pickup, not the scale.
TERMINAL = {"FAULT", "PAUSED_AI", "RESETTING"}


def circular_error(a, b):
    return abs((a - b + 180) % 360 - 180)


HOLD_BAND = 1.5  # stopped belt counts as "at the point" within 1.5x angle_tolerance_deg

DRIVE_DEFAULTS = {"drive_fast_speed": 60, "drive_slow_speed": 25, "drive_slow_zone_deg": 90,
                  "drive_sign": 1, "drive_ttl_ms": 400, "drive_resend_s": 0.15,
                  "drive_wrong_way_deg": 45}


# Fields of an AI result that may leave the controller (MQTT sorter/vision and jobs table).
# Recipient name, room, extraction excerpts and artifact paths are personal or raw and are dropped.
VISION_PUBLIC_FIELDS = ("job_id", "vision_attempt", "outcome", "target_bin", "reason_code",
                        "tracking_id", "registry_version", "a_max_floor", "resolved_floor")


def public_vision_result(result):
    return {key: result[key] for key in VISION_PUBLIC_FIELDS if key in result}


REMOVED_CONFIRM_S = 1.5  # scale must read empty this long before PARCEL_REMOVED_BEFORE_DECISION


class Controller:
    def __init__(self, config, store, publish, clock=time.monotonic):
        self.config, self.store, self.publish, self.clock = config, store, publish, clock
        self.latest, self.received = {}, {}
        self.sequences = {}
        self.pending = None
        self.job = None
        self.paused = True
        self.broker = False
        self.last_ping = 0
        self.angle_since = None
        self.removed_since = None
        self.events_seen = set()
        self.position_done = False
        self.resume_state = None
        self.drive = {"speed": 0, "sent": -1e9, "best": None, "point": None}
        self.manual_goto = None
        self.drive_error = None
        self.worker_seen = None  # clock() of the last vision-worker poll (/api/ai/pending)
        self.last_gateway_metric = -1e9
        # Restarting a controller never silently continues a previously open gate/job.
        for row in store.unfinished():
            import json
            old = json.loads(row[0])
            old.update(state="FAULT", result="INTERRUPTED", reason="BACKEND_RESTART")
            store.save_job(old)
            if self.job is None:
                self.job = old

    def data(self, topic):
        return self.latest.get(topic, {})

    def fresh(self, topic, seconds):
        return self.clock() - self.received.get(topic, -1e9) <= seconds

    def _save(self):
        if self.job:
            self.store.save_job(self.job)

    def state(self, state):
        self.job["state"] = state
        self.job["stage_started"] = self.clock()
        self._save()

    def _send(self, action, **extra):
        node = self.data("sorter/weight")
        if not self.broker or not self.fresh("sorter/weight", self.config["node_stale_s"]):
            raise ValueError("Node/broker not ready")
        message = {"schema_version": 1, "command_id": uuid.uuid4().hex,
                   "job_id": self.job["job_id"] if self.job else None,
                   "node_session_id": node.get("session_id"), "action": action,
                   "expires_uptime_ms": (int(node["uptime_ms"]) + 5000) & 0xFFFFFFFF,
                   **extra}
        if not self.publish("sorter/cmd", message):
            raise ValueError("MQTT publish failed")
        return message

    def command(self, action, **extra):
        if self.pending:
            raise ValueError("Another command is pending")
        message = self._send(action, **extra)
        self.pending = {"message": message, "at": self.clock()}

    def checks(self):
        errors = []
        c = self.config
        if not self.broker:
            errors.append("MQTT disconnected")
        for topic in ("sorter/weight", "sorter/height", "sorter/passage"):
            if not self.fresh(topic, c["node_stale_s"]):
                errors.append(topic + " stale")
        if not self.fresh("sorter/gateway", c["gateway_stale_s"]):
            errors.append("Pi sensors stale")
        weight = self.data("sorter/weight")
        height = self.data("sorter/height")
        gateway = self.data("sorter/gateway")
        if not weight.get("valid"):
            errors.append("HX711 unavailable or not calibrated")
        if weight.get("node_fault"):
            errors.append("Node fault; clear route then reset")
        if not height.get("valid"):
            errors.append("Height sensor (SRF05) unavailable or empty distance not calibrated")
        if not gateway.get("angle_valid"):
            errors.append("AS5600 angle/magnet invalid")
        if not gateway.get("light_valid"):
            errors.append("BH1750 unavailable")
        if c["max_weight_g"] is None or c["max_height_mm"] is None:
            errors.append("Set bench weight/height limits first")
        if not self.job:
            # Limits describe the next parcel; mid-job weight/height were already checked once.
            if (weight.get("valid") and c["max_weight_g"] is not None
                    and weight.get("weight_g", 0) > c["max_weight_g"]):
                errors.append("Weight exceeds bench limit")
            if (height.get("valid") and c["max_height_mm"] is not None
                    and height.get("height_mm", 0) > c["max_height_mm"]):
                errors.append("Height exceeds bench limit")
        if gateway.get("angle_valid") and not isinstance(gateway.get("position_deg"), (int, float)):
            errors.append("Gateway has no multi-turn position_deg; update gateway_sensors.py (D028)")
        if (gateway.get("position_restored") is False
                and c.get("rehomed_gateway_session") != gateway.get("session_id")):
            errors.append("AS5600 turn count lost (gateway restarted); jog to HOME then press Re-home")
        if any(c["target_angles_deg"].get(b) is None for b in ANGLE_POINTS):
            errors.append("Save measured angle for A/B/HOLD/HOME first")
        # TEMPORARY front/back connection test only. Set BENCH_SKIP_SENSOR_CHECKS=1
        # in backend/.env to ignore sensor/calibration readiness; MQTT must still be up.
        # Remove/unset before any real BENCH run: servos can move without valid feedback.
        if os.environ.get("BENCH_SKIP_SENSOR_CHECKS") == "1":
            # A latched ESP32 fault would reject every command, so it is never skipped.
            return [e for e in errors if e in ("MQTT disconnected", "Node fault; clear route then reset")]
        return errors

    def _tray_ir(self):
        """E18 at the conveyor pickup (D027): True=parcel seen, False=clear, None=stale/missing."""
        if not self.fresh("sorter/passage", self.config["node_stale_s"]):
            return None
        value = self.data("sorter/passage").get("active", {}).get(TRAY_IR)
        return value if isinstance(value, bool) else None

    def tray_present(self):
        return self._tray_ir() is True

    def route_clear(self):
        # Only the pickup IR exists; destination bins are not sensed.
        return self._tray_ir() is False

    def empty(self):
        """Scale station is empty (separate base from the conveyor, D027)."""
        weight = self.data("sorter/weight")
        return (self.fresh("sorter/weight", self.config["node_stale_s"])
                and weight.get("valid") and abs(weight["weight_g"]) < self.config["min_weight_g"])

    def ingest(self, topic, payload):
        if not isinstance(payload, dict) or payload.get("schema_version") != 1:
            return
        if topic == "sorter/ack":
            self._ack(payload)
            return
        if topic not in {"sorter/weight", "sorter/height", "sorter/passage",
                         "sorter/gateway", "sorter/actuator", "sorter/status"}:
            return
        key = (topic, payload.get("device_id"), payload.get("session_id"))
        seq = payload.get("seq")
        if not isinstance(seq, int) or seq <= self.sequences.get(key, -1):
            return
        self.sequences[key] = seq
        old_session = self.data("sorter/weight").get("session_id")
        self.latest[topic] = payload
        self.received[topic] = self.clock()
        if (topic == "sorter/weight" and self.job and old_session
                and old_session != payload.get("session_id")):
            self.fail("NODE_REBOOT")
        if topic == "sorter/status" and payload.get("event") == "PAUSE_BUTTON":
            try:
                self.operator("pause" if not self.paused else "resume")
            except ValueError as exc:
                self.store.event("operator/button_rejected", {"reason": str(exc)})
        metrics = {"sorter/weight": ("weight_g", "valid"),
                   "sorter/height": ("height_mm", "valid")}
        if topic in metrics:
            name, valid = metrics[topic]
            if payload.get(valid) and isinstance(payload.get(name), (int, float)):
                self.store.metric(name, payload[name])
        if topic == "sorter/gateway":
            # Gateway now publishes at 20 Hz for the drive loop; store history at 2 Hz.
            if self.clock() - self.last_gateway_metric < 0.5:
                return
            self.last_gateway_metric = self.clock()
            if payload.get("angle_valid") and isinstance(payload.get("position_deg"), (int, float)):
                self.store.metric("position_deg", payload["position_deg"])
            for name, valid in (("angle_deg", "angle_valid"), ("light_lux", "light_valid")):
                if payload.get(valid):
                    self.store.metric(name, payload[name])
        if topic == "sorter/passage":
            for event in payload.get("events", []):
                self._passage(event, payload.get("session_id"))

    def _ack(self, ack):
        if not self.pending or not self.job:
            return
        command = self.pending["message"]
        if (ack.get("command_id") != command["command_id"]
                or ack.get("session_id") != command["node_session_id"]):
            return
        if ack.get("status") == "REJECTED":
            self.pending = None
            self.fail("COMMAND_REJECTED:" + str(ack.get("reason")))
            return
        if ack.get("status") != "DONE":
            return
        action = command["action"]
        self.pending = None
        if self.job["state"] == "FAULT" and action != "RESET":
            return
        if action == "POSITION":
            self.position_done = True
        elif action == "RELEASE":
            # Passage events may already have arrived; flags are never reset here.
            self.state("VERIFY_EXIT")
        elif action == "COMPLETE":
            # Pusher back + conveyor to HOME applied; the job ends when AS5600 confirms HOME.
            self.angle_since = None
            self.state("RETURN")
        elif action == "RESET":
            self.job.update(result=self.job.get("result") or "ABORTED", reason="OPERATOR_CLEARED")
            self.state("CLOSED_AFTER_FAULT")
            self.job = None
            self.paused = True

    def _passage(self, event, session):
        key = (session, event.get("id"))
        if key in self.events_seen:
            return
        self.events_seen.add(key)
        if len(self.events_seen) > 4096:
            # Events are also filtered by job_id; retained duplicates remain harmless.
            self.events_seen = {key}
        if (not self.job or self.job["state"] not in {"RELEASE", "VERIFY_EXIT"}
                or event.get("job_id") != self.job["job_id"]
                or not event.get("after_release")):
            return
        if event.get("sensor") == TRAY_IR:
            # Informational only; completion is decided from the current IR + weight state.
            self.job["tray_seen"] = True
            self._save()

    def fail(self, reason, result="FAULT"):
        if not self.job or self.job["state"] == "FAULT":
            return
        self.pending = None
        self.stop_drive()
        self.job.update(reason=reason, result=result)
        self.state("FAULT")
        self.paused = True
        try:
            self._send("FAULT")
        except ValueError:
            pass

    def operator(self, action, **values):
        if action == "pause":
            self.paused = True
            self.manual_goto = None
            self.stop_drive()
        elif action == "resume":
            if self.job and self.job["state"] in TERMINAL:
                raise ValueError("Resolve AI/fault first")
            if self.checks():
                raise ValueError("; ".join(self.checks()))
            self.paused = False
        elif action == "target":
            if (self.config["mode"] != "bench" or not self.job
                    or self.job["state"] != "WAIT_DECISION" or self.paused):
                raise ValueError("Need an active BENCH job in WAIT_DECISION")
            target = values.get("target_bin")
            if target not in BINS:
                raise ValueError("Choose A/B/HOLD")
            self.choose(target, "MANUAL_BENCH_SELECTION")
        elif action == "reset":
            if not self.job or self.job["state"] not in {"FAULT", "PAUSED_AI"}:
                raise ValueError("No fault/AI pause to clear")
            if not self.route_clear():  # user 29 Nov: scale need not be empty to clear
                raise ValueError("Remove parcels; conveyor IR must be clear")
            self.pending = None
            self.state("RESETTING")
            try:
                self.command("RESET")
            except ValueError:
                self.state("FAULT")
                raise
        elif action == "reset_node":
            # ESP32 still latched a fault but the backend has no job for it (e.g. backend
            # restarted). Same safety rule as clearing a job fault: the conveyor IR must be clear.
            if self.job or not self.paused:
                raise ValueError("reset_node needs PAUSED_OPERATOR and no active job")
            if not self.route_clear():
                raise ValueError("Remove parcels; conveyor IR must be clear")
            self._send("RESET")
        elif action == "stop":
            # D028 web STOP: always allowed. Pauses intake, cancels go-to, and sends a stop
            # even if the controller believes the belt is already still (it may be wrong).
            self.paused = True
            self.manual_goto = None
            self.drive["speed"] = 1  # force stop_drive() to publish
            self.stop_drive()
        elif action == "jog":
            # D028 hold-to-run: the web resends every ~150 ms; the ESP32 stops on its own
            # when the TTL runs out (button released, tab closed, network lost).
            if self.job or not self.paused:
                raise ValueError("Jog needs PAUSED_OPERATOR and no active job")
            direction = values.get("direction")
            if direction not in (-1, 0, 1):
                raise ValueError("direction must be -1, 0 or 1")
            self.manual_goto = None
            speed = direction * int(self._drive_cfg("drive_slow_speed" if values.get("slow") else "drive_fast_speed"))
            self._send("DRIVE", speed=speed, ttl_ms=int(self._drive_cfg("drive_ttl_ms")))
            self.drive["speed"] = speed
        elif action == "goto":
            if self.job or not self.paused:
                raise ValueError("Go-to needs PAUSED_OPERATOR and no active job")
            point = values.get("target_bin")
            if point not in ANGLE_POINTS or self.config["target_angles_deg"].get(point) is None:
                raise ValueError("Save that position first")
            self.manual_goto = point
            self.drive_error = None
            self._reset_drive(point)
        elif action == "servo_test":
            # Manual bench test only: never while a job exists or the machine accepts parcels.
            if self.job or not self.paused:
                raise ValueError("Servo test needs PAUSED_OPERATOR and no active job")
            servo, angle = values.get("servo"), values.get("angle")
            if servo != "gate":
                raise ValueError("servo_test is for the pusher (gate) only; jog the conveyor")
            if isinstance(angle, bool) or not isinstance(angle, int) or not 0 <= angle <= 180:
                raise ValueError("angle must be an integer 0-180")
            # Fire-and-forget: ACK only means the command was applied, not a verified angle.
            self._send("SERVO_TEST", servo=servo, angle=angle)
            self.store.event("operator/servo_test", {"servo": servo, "angle": angle})
        elif action == "retry_ai":
            if not self.job or self.job["state"] != "PAUSED_AI":
                raise ValueError("No AI pause")
            self.paused = False
            self.job["vision_attempt"] += 1
            self.state("WAIT_VISION")
        else:
            raise ValueError("Unknown action")

    def choose(self, target, reason):
        # D029: decided at the scale; the belt starts once the parcel is lifted onto it.
        self.job.update(target_bin=target, reason=reason)
        self.state("WAIT_TRANSFER")

    def vision(self, result):
        if (self.config["mode"] != "ai" or not self.job or self.job["state"] != "WAIT_VISION"
                or result.get("job_id") != self.job["job_id"]
                or result.get("vision_attempt") != self.job["vision_attempt"]):
            raise ValueError("Stale/non-active AI result")
        outcome, target = result.get("outcome"), result.get("target_bin")
        if not result.get("reason_code"):
            raise ValueError("reason_code required")
        if self.paused and outcome not in {"SERVICE_ERROR", "PIPELINE_ERROR"}:
            raise ValueError("Resume before submitting the result")
        public = public_vision_result(result)
        self.job["vision_result"] = public
        self.publish("sorter/vision", {"schema_version": 1, **public})
        if outcome in {"SERVICE_ERROR", "PIPELINE_ERROR"}:
            self.job["reason"] = result["reason_code"]
            self.paused = True
            self.state("PAUSED_AI" if outcome == "SERVICE_ERROR" else "FAULT")
        elif outcome == "RETRY_CAPTURE":
            if self.job["vision_attempt"] < self.config["capture_retry_limit"]:
                self.job["vision_attempt"] += 1
                self.state("WAIT_VISION")
            else:
                self.choose("HOLD", "CAPTURE_RETRIES_EXHAUSTED")
        elif (outcome == "RESOLVED" and target in {"A", "B"}) or (outcome == "HOLD" and target == "HOLD"):
            if self.paused:
                raise ValueError("Resume before submitting the result")
            self.choose(target, result["reason_code"])
        else:
            raise ValueError("Invalid outcome/target_bin")

    def tick(self):
        now = self.clock()
        if self.broker and self.fresh("sorter/weight", self.config["node_stale_s"]) and now - self.last_ping > 1:
            self.last_ping = now
            try:
                self._send("PING", display_state=self.display_state())
            except ValueError:
                pass
        if self.pending and now - self.pending["at"] > self.config["command_timeout_s"]:
            # Never retry a movement automatically after an ambiguous timeout.
            self.pending = None
            if self.job and self.job["state"] == "RESETTING":
                self.state("FAULT")
            else:
                self.fail("COMMAND_TIMEOUT")
        errors = self.checks()
        if not self.job:
            if self.manual_goto:
                self._manual_goto_tick(now, errors)
            if self.paused or errors or self._tray_ir() is None:
                return
            w, h = self.data("sorter/weight"), self.data("sorter/height")
            # D027: a job starts from a stable weight on the scale while the conveyor is clear.
            if (not self.route_clear() or w.get("weight_g", 0) < self.config["min_weight_g"]
                    or not w.get("stable")):
                return
            if w["weight_g"] > self.config["max_weight_g"] or not h.get("valid"):
                return  # Visible blocked reason in snapshot; overweight parcels never start.
            # D029: height (SRF05), light (BH1750) and camera are at the scale station, so all
            # three are recorded here once, and the decision is made while the parcel is weighed.
            # A too-tall parcel never starts: checks() lists "Height exceeds bench limit".
            light = self.data("sorter/gateway").get("light_lux")
            min_lux = self.config.get("min_light_lux")
            self.job = {"job_id": "JOB-" + uuid.uuid4().hex[:12], "created": utc_now(),
                        "mode": self.config["mode"], "passage_simulated": True,
                        "weight_g": w["weight_g"], "height_mm": h["height_mm"],
                        "light_lux": light,
                        "light_low": isinstance(light, (int, float)) and min_lux is not None
                        and light < min_lux,
                        "vision_attempt": 1, "tray_seen": False, "destination_sensed": False,
                        "result": None, "config_snapshot": copy.deepcopy(self.config)}
            self.events_seen.clear()
            self.state("WAIT_DECISION" if self.config["mode"] == "bench" else "WAIT_VISION")
            return
        state = self.job["state"]
        if state in TERMINAL:
            return
        if errors:
            self.fail("READINESS_LOST: " + "; ".join(errors))
            return
        age = now - self.job["stage_started"]
        if state in {"RELEASE", "VERIFY_EXIT", "CLOSING"}:
            # After release, operator pause only affects the NEXT parcel.
            # No bin sensor: pickup IR clear after the push ends delivery (destination_sensed=false).
            if state == "VERIFY_EXIT" and self.route_clear() and not self.pending:
                self.state("CLOSING")
                self.command("COMPLETE")
            elif age > self.config["exit_timeout_s"]:
                self.fail("PASSAGE_OR_CLEAR_TIMEOUT")
            return
        if state == "RETURN":
            if self.drive["point"] != "HOME":
                self._reset_drive("HOME")
            if age > self.config["position_timeout_s"]:
                self.fail("RETURN_ANGLE_TIMEOUT")
            elif self._drive_to("HOME", now) is None:
                self.fail("DRIVE_WRONG_DIRECTION")
            elif self._angle_held("HOME", now):
                self.stop_drive()
                target = self.job["target_bin"]
                self.job.update(result="HOLD_DELIVERED" if target == "HOLD" else "SORTED_" + target,
                                reason="BENCH_PASSAGE_SIMULATED" if self.config["mode"] == "bench"
                                else "AI_WITH_PASSAGE_SIMULATED")
                self.state("COMPLETE")
                self.job = None
            return
        if self.paused:
            self.angle_since = None
            self.stop_drive()
            return
        if state in {"WAIT_DECISION", "WAIT_VISION"} and self.empty():
            # D029: the camera sees the parcel on the scale; lifting it before A/B/HOLD is known
            # would leave the decision without its parcel. Must stay empty REMOVED_CONFIRM_S so a
            # single HX711 glitch or a hand nudging the parcel does not fault the job.
            if self.removed_since is None:
                self.removed_since = self.clock()
            if self.clock() - self.removed_since >= REMOVED_CONFIRM_S:
                self.removed_since = None
                self.fail("PARCEL_REMOVED_BEFORE_DECISION")
                return
        else:
            self.removed_since = None
        if state == "WAIT_TRANSFER":
            # Decision made: operator lifts the parcel from the scale onto the conveyor pickup.
            if self.tray_present():  # user 29 Nov: E18 alone; scale need not read empty
                self.position_done = False
                self.angle_since = None
                self._reset_drive(self.job["target_bin"])
                self.state("POSITION")
                self.command("POSITION", target_bin=self.job["target_bin"])
            elif age > self.config.get("transfer_timeout_s", 60):
                self.fail("TRANSFER_TIMEOUT")
            return
        if state == "WAIT_VISION" and age > self.config["vision_timeout_s"]:
            self.job["reason"] = "AI_RESULT_TIMEOUT"
            self.paused = True
            self.state("PAUSED_AI")
        elif state == "POSITION":
            if age > self.config["position_timeout_s"]:
                self.fail("ANGLE_TIMEOUT")
                return
            # The parcel rides the belt away from the pickup IR, so IR clear here is normal (D027).
            if not self.position_done:
                self.angle_since = None
            elif self._drive_to(self.job["target_bin"], now) is None:
                self.fail("DRIVE_WRONG_DIRECTION")
            elif self._angle_held(self.job["target_bin"], now) and not self.pending:
                self.stop_drive()
                self.state("RELEASE")
                self.command("RELEASE", target_bin=self.job["target_bin"], angle_verified=True)

    # ---- D028 conveyor drive loop -------------------------------------------------------
    def _drive_cfg(self, name):
        return self.config.get(name, DRIVE_DEFAULTS[name])

    def _position(self):
        return self.data("sorter/gateway").get("position_deg")

    def _reset_drive(self, point):
        self.drive.update(point=point, best=None)
        self.angle_since = None

    def stop_drive(self):
        if self.drive["speed"] != 0:
            try:
                self._send("DRIVE", speed=0, ttl_ms=0)
            except ValueError:
                pass  # the ESP32 TTL stops it anyway
        self.drive["speed"] = 0
        self.drive["sent"] = -1e9

    def _drive_to(self, point, now):
        """One loop step toward `point`. Returns True when inside tolerance, False while
        moving, None when the belt runs the wrong way (drive_sign wrong or slipping)."""
        position = self._position()
        if not isinstance(position, (int, float)):
            self.stop_drive()
            return False
        error = self.config["target_angles_deg"][point] - position
        distance = abs(error)
        best = self.drive["best"]
        if best is None or distance < best:
            self.drive["best"] = distance
        elif distance > best + self._drive_cfg("drive_wrong_way_deg"):
            self.stop_drive()
            return None
        # Hysteresis: stop inside the tolerance, but once stopped only restart when the belt
        # coasted beyond 1.5x tolerance; otherwise the belt hunts back and forth.
        limit = self.config["angle_tolerance_deg"] * (HOLD_BAND if self.drive["speed"] == 0 else 1)
        if distance <= limit:
            self.stop_drive()
            return True
        level = "drive_fast_speed" if distance > self._drive_cfg("drive_slow_zone_deg") else "drive_slow_speed"
        speed = int(self._drive_cfg(level)) * (1 if error > 0 else -1) * int(self._drive_cfg("drive_sign"))
        if speed != self.drive["speed"] or now - self.drive["sent"] >= self._drive_cfg("drive_resend_s"):
            try:
                self._send("DRIVE", speed=speed, ttl_ms=int(self._drive_cfg("drive_ttl_ms")))
                self.drive.update(speed=speed, sent=now)
            except ValueError:
                pass
        return False

    def _manual_goto_tick(self, now, errors):
        point = self.manual_goto
        if not self.paused or [e for e in errors if not e.startswith(("Set bench", "Save measured"))]:
            self.manual_goto = None
            self.stop_drive()
            return
        result = self._drive_to(point, now)
        if result is None:
            self.manual_goto = None
            self.drive_error = "Belt moved away from " + point + ": flip drive direction in Settings"
        elif result and self._angle_held(point, now):
            self.manual_goto = None
            self.stop_drive()

    def _angle_held(self, point, now):
        """AS5600 multi-turn position within tolerance of the saved point for angle_dwell_s."""
        measured = self._position()
        target = self.config["target_angles_deg"][point]
        if not isinstance(measured, (int, float)) or abs(measured - target) > self.config["angle_tolerance_deg"] * HOLD_BAND:
            self.angle_since = None
            return False
        if self.angle_since is None:
            self.angle_since = now
        return now - self.angle_since >= self.config["angle_dwell_s"]

    def display_state(self):
        if self.job and self.job["state"] in {"FAULT", "RESETTING"}:
            return "FAULT"
        if self.job and self.job["state"] == "PAUSED_AI":
            return "PAUSED_AI"
        if self.paused:
            return "PAUSED_OPERATOR"
        return self.job["state"] if self.job else ("BLOCKED" if self.checks() or self._tray_ir() is None else "IDLE")

    def snapshot(self):
        errors = self.checks()
        w, h = self.data("sorter/weight"), self.data("sorter/height")
        if not self.job and w.get("valid") and self.config["max_weight_g"] is not None and w["weight_g"] > self.config["max_weight_g"]:
            errors.append("Weight exceeds bench limit")
        if not self.job and h.get("valid") and self.config["max_height_mm"] is not None and h["height_mm"] > self.config["max_height_mm"]:
            errors.append("Height exceeds bench limit")
        return {"state": self.display_state(), "paused": self.paused,
                "job": copy.deepcopy(self.job), "readiness_errors": errors,
                "latest": copy.deepcopy(self.latest), "config": copy.deepcopy(self.config),
                "influx_status": self.store.influx_status,
                "pending_command": self.pending["message"] if self.pending else None,
                "drive": {"speed": self.drive["speed"], "point": self.drive["point"],
                          "manual_goto": self.manual_goto, "error": self.drive_error},
                # D032 web UI: countdown for the current stage, test-flag banner, worker liveness.
                "stage": self._stage_info(),
                "ages_s": {topic: round(self.clock() - at, 1) for topic, at in self.received.items()},
                "skip_sensor_checks": os.environ.get("BENCH_SKIP_SENSOR_CHECKS") == "1",
                "worker_seen_s": (None if self.worker_seen is None
                                  else round(self.clock() - self.worker_seen, 1))}

    STAGE_TIMEOUTS = {"WAIT_TRANSFER": "transfer_timeout_s", "WAIT_VISION": "vision_timeout_s",
                      "POSITION": "position_timeout_s", "RETURN": "position_timeout_s",
                      "RELEASE": "exit_timeout_s", "VERIFY_EXIT": "exit_timeout_s",
                      "CLOSING": "exit_timeout_s"}

    def _stage_info(self):
        if not self.job or "stage_started" not in self.job:
            return None
        key = self.STAGE_TIMEOUTS.get(self.job["state"])
        return {"age_s": round(self.clock() - self.job["stage_started"], 1),
                "timeout_s": self.config.get(key) if key else None}

import copy
import json
import unittest
from pathlib import Path

from backend.app.controller import Controller, circular_error


class FakeStore:
    influx_status = "TEST"

    def __init__(self):
        self.saved = []

    def unfinished(self): return []
    def save_job(self, job): self.saved.append(copy.deepcopy(job))
    def metric(self, name, value): pass
    def event(self, name, value): pass


class ControllerTests(unittest.TestCase):
    def setUp(self):
        self.now = 100.0
        self.sent = []
        config = json.loads((Path(__file__).resolve().parents[1] / "config.example.json").read_text())
        config.update(max_weight_g=500, max_height_mm=200,
                      target_angles_deg={"A": 30, "B": 90, "HOLD": 150, "HOME": 330})
        self.store = FakeStore()
        self.c = Controller(config, self.store, lambda t, p: self.sent.append((t, p)) or True,
                            clock=lambda: self.now)
        self.c.broker = True
        self.seq = 0
        self.refresh()

    def feed(self, topic, **fields):
        self.seq += 1
        self.c.ingest(topic, {"schema_version": 1, "session_id": "boot1", "device_id": "node-01",
                             "seq": self.seq, "uptime_ms": 100000, **fields})

    def refresh(self, weight=0, tray=False, height=50, angle=30):
        # D027/D029: weight, height, light = scale station; tray = E18 at the conveyor pickup.
        self.feed("sorter/weight", valid=True, weight_g=weight, stable=True, node_fault=False)
        self.feed("sorter/height", valid=True, height_mm=height)
        self.feed("sorter/passage", active={"tray": tray}, events=[])
        self.feed("sorter/gateway", angle_valid=True, angle_deg=angle % 360, position_deg=angle,
                  position_restored=True, light_valid=True, light_lux=300)

    def place(self):
        """D029: weigh + height + light + photo on the scale; the decision comes next."""
        self.c.operator("resume")
        self.refresh(weight=100)
        self.c.tick()
        self.assertEqual(self.c.job["weight_g"], 100)
        self.assertEqual(self.c.job["height_mm"], 50)
        self.assertEqual(self.c.job["light_lux"], 300)

    def transfer(self):
        self.assertEqual(self.c.job["state"], "WAIT_TRANSFER")
        self.refresh(weight=0, tray=True)
        self.c.tick()

    def start(self):
        self.place()
        self.assertEqual(self.c.job["state"], "WAIT_DECISION")
        self.c.operator("target", target_bin="A")
        self.transfer()

    def done(self):
        command = self.c.pending["message"]
        self.c.ingest("sorter/ack", {"schema_version": 1, "session_id": "boot1",
                      "command_id": command["command_id"], "status": "DONE"})

    def release(self):
        self.start()
        self.done()  # POSITION acknowledgement alone must not release.
        self.c.tick()
        self.now += 0.6
        self.refresh()  # parcel rode the belt away from the pickup IR: normal in D027
        self.c.tick()
        self.assertEqual(self.c.job["state"], "RELEASE")
        self.done()

    def passage(self, *names, tray=False):
        job_id = self.c.job["job_id"]
        events = [{"id": i+1, "sensor": name, "job_id": job_id, "after_release": True}
                  for i, name in enumerate(names)]
        self.feed("sorter/passage", active={"tray": tray}, events=events)

    def test_no_auto_start_before_operator_resume(self):
        self.refresh(weight=100)
        self.c.tick()
        self.assertIsNone(self.c.job)

    def test_uncalibrated_weight_blocks_resume(self):
        self.feed("sorter/weight", valid=False)
        with self.assertRaises(ValueError): self.c.operator("resume")

    def test_stale_magnet_never_releases(self):
        self.start()
        self.done()
        self.now += 4
        self.c.tick()
        self.assertEqual(self.c.job["state"], "FAULT")
        self.assertFalse(any(p["action"] == "RELEASE" for _, p in self.sent))

    def test_ack_is_not_arrival(self):
        self.release()
        self.assertEqual(self.c.job["state"], "VERIFY_EXIT")
        self.assertIsNone(self.c.job["result"])

    def finish(self):
        self.refresh()
        self.c.tick()
        self.assertEqual(self.c.pending["message"]["action"], "COMPLETE")
        self.done()
        self.assertEqual(self.c.job["state"], "RETURN")
        self.refresh(angle=330)
        self.c.tick()
        self.now += 0.6
        self.refresh(angle=330)
        self.c.tick()

    def test_no_job_while_conveyor_occupied(self):
        self.c.operator("resume")
        self.refresh(weight=100, tray=True)
        self.c.tick()
        self.assertIsNone(self.c.job)

    def test_belt_starts_when_e18_sees_parcel_even_if_scale_not_empty(self):
        self.place()
        self.c.operator("target", target_bin="A")
        self.refresh(weight=100, tray=False)
        self.c.tick()
        self.assertEqual(self.c.job["state"], "WAIT_TRANSFER")
        self.refresh(weight=100, tray=True)  # scale reading ignored (user 29 Nov)
        self.c.tick()
        self.assertIn("POSITION", [p.get("action") for _, p in self.sent])

    def test_transfer_timeout_faults(self):
        self.place()
        self.c.operator("target", target_bin="A")
        self.now += 61
        self.refresh(weight=100)
        self.c.tick()
        self.assertEqual(self.c.job["reason"], "TRANSFER_TIMEOUT")

    def test_lifting_before_decision_faults(self):
        self.place()
        self.refresh(weight=0, tray=True)
        self.c.tick()
        self.assertIn(self.c.job["state"], {"WAIT_DECISION", "WAIT_VISION"})  # one empty sample is not enough
        self.refresh(weight=100)
        self.c.tick()
        self.now += 2
        self.refresh(weight=100)
        self.c.tick()
        self.assertIn(self.c.job["state"], {"WAIT_DECISION", "WAIT_VISION"})  # glitch recovered
        self.refresh(weight=0, tray=True)
        self.c.tick()
        self.now += 1.6
        self.refresh(weight=0, tray=True)
        self.c.tick()
        self.assertEqual(self.c.job["reason"], "PARCEL_REMOVED_BEFORE_DECISION")
        self.assertNotIn("POSITION", [p.get("action") for _, p in self.sent])

    def test_too_tall_on_scale_never_starts(self):
        self.c.operator("resume")
        self.refresh(weight=100, height=250)
        self.c.tick()
        self.assertIsNone(self.c.job)
        self.assertIn("Height exceeds bench limit", self.c.checks())

    def test_low_light_is_only_a_warning(self):
        self.c.config["min_light_lux"] = 500
        self.place()
        self.assertTrue(self.c.job["light_low"])
        self.assertEqual(self.c.job["state"], "WAIT_DECISION")

    def test_parcel_still_at_pickup_does_not_complete(self):
        self.release()
        self.refresh(tray=True)
        self.c.tick()
        self.assertEqual(self.c.job["state"], "VERIFY_EXIT")
        self.assertIsNone(self.c.job["result"])

    def test_parcel_left_conveyor_completes_after_home_verified(self):
        self.release()
        self.finish()
        self.assertIsNone(self.c.job)
        self.assertEqual(self.store.saved[-1]["result"], "SORTED_A")
        self.assertFalse(self.store.saved[-1]["destination_sensed"])

    def test_return_without_home_angle_times_out(self):
        self.release()
        self.refresh()
        self.c.tick()
        self.done()
        self.now += 31
        self.refresh()
        self.c.tick()
        self.assertEqual(self.c.job["reason"], "RETURN_ANGLE_TIMEOUT")

    def test_next_parcel_on_scale_does_not_fault_running_job(self):
        self.release()
        self.refresh(weight=600)  # over the limit, but it is the NEXT parcel
        self.c.tick()
        self.assertNotEqual(self.c.job["state"], "FAULT")

    def test_pending_command_timeout_faults_without_retry(self):
        self.start()
        self.now += 6
        self.refresh()
        self.c.tick()
        self.assertEqual(self.c.job["reason"], "COMMAND_TIMEOUT")
        self.assertEqual(sum(p["action"] == "POSITION" for _, p in self.sent), 1)

    def test_pause_after_release_does_not_switch_route(self):
        self.release()
        self.c.operator("pause")
        self.passage("tray")
        self.refresh()
        self.c.tick()
        self.assertEqual(self.c.pending["message"]["action"], "COMPLETE")

    def test_paused_before_release_never_opens(self):
        self.start()
        self.done()
        self.c.operator("pause")
        self.now += 1
        self.refresh()
        self.c.tick()
        self.assertFalse(any(p["action"] == "RELEASE" for _, p in self.sent))

    def test_ai_outage_pauses_instead_of_hold(self):
        self.c.config["mode"] = "ai"
        self.place()
        self.assertEqual(self.c.job["state"], "WAIT_VISION")
        self.c.vision({"job_id": self.c.job["job_id"], "vision_attempt": 1,
                       "outcome": "SERVICE_ERROR", "target_bin": None, "reason_code": "API_TIMEOUT"})
        self.assertEqual(self.c.job["state"], "PAUSED_AI")
        self.assertNotIn("POSITION", [p.get("action") for _, p in self.sent])

    def test_ai_result_leaves_controller_without_recipient_data(self):
        self.c.config["mode"] = "ai"
        self.place()
        self.c.vision({"job_id": self.c.job["job_id"], "vision_attempt": 1,
                       "outcome": "RESOLVED", "target_bin": "A", "reason_code": "RESOLVED_ROOM_AND_NAME",
                       "tracking_id": None, "registry_version": "demo-v1", "a_max_floor": 3,
                       "resolved_room": "202", "resolved_floor": 2,
                       "extraction": {"recipient_name_raw": "คุณธนา ใจดี", "source_excerpt": "ผู้รับ: คุณธนา"},
                       "evidence": ["recipient name matches R001"], "artifacts": {"image_path": "x.jpg"},
                       "extraction_source": "gemini", "grounding_issues": []})
        payload = next(p for t, p in self.sent if t == "sorter/vision")
        self.assertEqual(payload["outcome"], "RESOLVED")
        for key in ("extraction", "resolved_room", "evidence", "artifacts", "extraction_source"):
            self.assertNotIn(key, payload)
        self.assertNotIn("คุณธนา", json.dumps(payload, ensure_ascii=False))
        self.assertNotIn("คุณธนา", json.dumps(self.c.job["vision_result"], ensure_ascii=False))

    def test_old_ai_result_rejected(self):
        with self.assertRaises(ValueError):
            self.c.vision({"job_id": "old", "outcome": "RESOLVED", "target_bin": "A"})

    def test_circular_angle(self):
        self.assertEqual(circular_error(359, 1), 2)

    def test_overweight_blocks_resume(self):
        self.refresh(weight=600)
        with self.assertRaises(ValueError): self.c.operator("resume")

    def test_invalid_angle_never_releases(self):
        self.start()
        self.done()
        self.feed("sorter/gateway", angle_valid=False, light_valid=True, light_lux=300)
        self.c.tick()
        self.assertEqual(self.c.job["state"], "FAULT")

    def test_node_reboot_during_job_faults(self):
        self.start()
        self.c.ingest("sorter/weight", {"schema_version": 1, "session_id": "boot2",
                      "device_id": "node-01", "seq": 0, "uptime_ms": 100,
                      "valid": True, "weight_g": 100})
        self.assertEqual(self.c.job["reason"], "NODE_REBOOT")

    def test_repeated_passage_cannot_double_count(self):
        self.release()
        self.passage("tray")
        self.passage("tray")
        self.finish()
        self.assertEqual(sum(j.get("state") == "COMPLETE" for j in self.store.saved), 1)

    def test_reset_requires_physical_clear_and_empty(self):
        self.release()
        self.c.fail("TEST")
        self.refresh(tray=True)
        with self.assertRaises(ValueError): self.c.operator("reset")

    def test_out_of_window_angle_does_not_release(self):
        self.start()
        self.done()
        self.refresh(angle=90)
        self.now += 0.6
        self.c.tick()
        self.assertEqual(self.c.job["state"], "POSITION")
        self.assertFalse(any(p.get("action") == "RELEASE" for _, p in self.sent))

    def test_hold_requires_actual_passage_too(self):
        self.place()
        self.c.operator("target", target_bin="HOLD")
        self.transfer()
        self.assertIsNone(self.c.job["result"])
        self.assertEqual(self.c.job["state"], "POSITION")


    def test_servo_test_sends_when_paused_without_job(self):
        self.c.operator("servo_test", servo="gate", angle=120)
        self.assertEqual(self.sent[-1][1]["action"], "SERVO_TEST")
        self.assertEqual(self.sent[-1][1]["angle"], 120)
        self.assertIsNone(self.c.pending)

    def test_servo_test_rejected_during_job_or_bad_input(self):
        with self.assertRaises(ValueError): self.c.operator("servo_test", servo="gate", angle=200)
        with self.assertRaises(ValueError): self.c.operator("servo_test", servo="chute", angle=90)
        with self.assertRaises(ValueError): self.c.operator("servo_test", servo="arm", angle=90)
        self.start()
        self.c.operator("pause")
        with self.assertRaises(ValueError): self.c.operator("servo_test", servo="gate", angle=60)

    # ---- D028: 360-degree conveyor servo, closed loop on multi-turn AS5600 ------------
    def drives(self):
        return [p["speed"] for _, p in self.sent if p.get("action") == "DRIVE"]

    def test_position_streams_drive_until_target_then_stops(self):
        self.c.config["target_angles_deg"]["A"] = 900  # 2.5 turns from HOME
        self.start()
        self.done()
        self.refresh(angle=330)
        self.c.tick()
        self.assertEqual(self.drives()[-1], 60)  # far: fast, toward larger position
        self.refresh(angle=850)
        self.now += 0.05
        self.c.tick()
        self.assertEqual(self.drives()[-1], 25)  # inside slow zone
        self.refresh(angle=902)
        self.c.tick()
        self.assertEqual(self.drives()[-1], 0)
        self.now += 0.6
        self.refresh(angle=902)
        self.c.tick()
        self.assertEqual(self.c.job["state"], "RELEASE")

    def test_drive_sign_flips_direction(self):
        self.c.config["drive_sign"] = -1
        self.c.config["target_angles_deg"]["A"] = 900
        self.start()
        self.done()
        self.refresh(angle=330)
        self.c.tick()
        self.assertEqual(self.drives()[-1], -60)

    def test_belt_running_away_faults(self):
        self.c.config["target_angles_deg"]["A"] = 900
        self.start()
        self.done()
        self.refresh(angle=330)
        self.c.tick()
        self.refresh(angle=200)
        self.c.tick()
        self.assertEqual(self.c.job["reason"], "DRIVE_WRONG_DIRECTION")

    def test_return_drives_back_home(self):
        self.release()
        self.refresh()
        self.c.tick()
        self.done()
        self.refresh(angle=30)
        self.c.tick()
        self.assertGreater(self.drives()[-1], 0)  # HOME 330 is above A 30

    def test_jog_only_when_paused_without_job(self):
        self.c.operator("jog", direction=1)
        self.assertEqual(self.drives()[-1], 60)
        self.c.operator("jog", direction=0)
        self.assertEqual(self.drives()[-1], 0)
        with self.assertRaises(ValueError): self.c.operator("jog", direction=2)
        self.start()
        self.c.operator("pause")
        with self.assertRaises(ValueError): self.c.operator("jog", direction=1)

    def test_manual_goto_reaches_saved_point(self):
        self.refresh(angle=30)
        self.c.operator("goto", target_bin="HOME")
        self.c.tick()
        self.assertEqual(self.drives()[-1], 60)
        self.refresh(angle=330)
        self.c.tick()
        self.now += 0.6
        self.refresh(angle=330)
        self.c.tick()
        self.assertIsNone(self.c.manual_goto)
        self.assertEqual(self.drives()[-1], 0)

    def test_stop_always_sends_drive_zero_and_pauses(self):
        self.c.operator("resume")
        self.c.operator("stop")
        self.assertEqual(self.drives()[-1], 0)
        self.assertTrue(self.c.paused)

    def test_snapshot_reports_stage_countdown_and_worker(self):
        self.assertIsNone(self.c.snapshot()["stage"])
        self.place()
        self.c.operator("target", target_bin="A")
        self.now += 12
        stage = self.c.snapshot()["stage"]
        self.assertEqual(stage["timeout_s"], 60)
        self.assertEqual(stage["age_s"], 12)
        self.assertIsNone(self.c.snapshot()["worker_seen_s"])
        self.assertEqual(self.c.snapshot()["ages_s"]["sorter/weight"], 12)
        self.c.worker_seen = self.now - 3
        self.assertEqual(self.c.snapshot()["worker_seen_s"], 3)

    def test_lost_turn_count_blocks_until_rehome(self):
        self.feed("sorter/gateway", angle_valid=True, angle_deg=30, position_deg=30,
                  position_restored=False, light_valid=True, light_lux=300)
        self.assertTrue(any("turn count lost" in e for e in self.c.checks()))


if __name__ == "__main__":
    unittest.main()

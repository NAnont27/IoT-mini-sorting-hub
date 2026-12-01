"""Local bench coordinator/API. Start only one process; no Flask reloader."""
import copy
import json
import logging
import math
import os
import queue
import re
import threading
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import paho.mqtt.client as mqtt
from dotenv import load_dotenv
from flask import Flask, Response, jsonify, request

from .ai_test import AiTester, AiTestUnavailable
from .camera import Camera, CameraUnavailable
from .controller import ANGLE_POINTS, Controller
from .store import Store

ROOT = Path(__file__).resolve().parents[1]
# Controller job ids are "JOB-" + 12 hex chars; also blocks path traversal in image routes.
JOB_ID_PATTERN = re.compile(r"JOB-[0-9a-f]{12}")
load_dotenv(ROOT / ".env")
logging.basicConfig(level=logging.INFO)


def _json_object():
    """Return a JSON object or a traceable 400 error for every write endpoint."""
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ValueError("Request body must be a JSON object")
    return data


def build_app():
    config_path = ROOT / "config.json"
    config = json.loads(config_path.read_text(encoding="utf-8"))
    if config.get("mode") not in {"bench", "ai"}:
        raise ValueError("mode must be bench or ai")
    store = Store(ROOT, os.environ)
    incoming = queue.Queue(maxsize=10000)
    lock = threading.RLock()
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="hub-controller")
    client.username_pw_set(os.environ["MQTT_USER"], os.environ["MQTT_PASSWORD"])
    client.reconnect_delay_set(1, 5)

    def publish(topic, payload):
        info = client.publish(topic, json.dumps(payload, ensure_ascii=False), qos=1, retain=False)
        return info.rc == mqtt.MQTT_ERR_SUCCESS

    controller = Controller(config, store, publish)

    def on_connect(client, userdata, flags, reason_code, properties):
        incoming.put(("_broker", not reason_code.is_failure))
        if not reason_code.is_failure:
            client.subscribe("sorter/#", qos=1)

    def on_disconnect(client, userdata, disconnect_flags, reason_code, properties):
        incoming.put(("_broker", False))

    def on_message(client, userdata, message):
        if message.topic in {"sorter/cmd", "sorter/vision"}:
            return
        try:
            if len(message.payload) > 16384:
                return
            payload = json.loads(message.payload)
            incoming.put_nowait((message.topic, payload))
        except (ValueError, queue.Full):
            logging.warning("Invalid MQTT payload or incoming queue full")

    client.on_connect, client.on_disconnect, client.on_message = on_connect, on_disconnect, on_message

    def run_controller():
        while True:
            with lock:
                try:
                    for _ in range(100):
                        try:
                            topic, payload = incoming.get_nowait()
                        except queue.Empty:
                            break
                        if topic == "_broker":
                            controller.broker = payload
                        else:
                            store.event(topic, payload)
                            controller.ingest(topic, payload)
                    controller.tick()
                except Exception:
                    logging.exception("Controller error")
                    controller.fail("INTERNAL_CONTROLLER_ERROR")
                    controller.paused = True
            time.sleep(0.05)

    app = Flask(__name__)
    app.config["MAX_CONTENT_LENGTH"] = 10 * 1024 * 1024  # OCR test uploads phone photos
    camera = Camera()
    ai_tester = AiTester()

    @app.get("/")
    def index():
        return jsonify(
            service="mini-sorting-hub-backend",
            api_version=1,
            status_url="/api/status",
            dashboard="Next.js frontend runs separately on port 3000",
        )

    @app.get("/api/status")
    def status():
        with lock:
            return jsonify(controller.snapshot())

    @app.post("/api/control")
    def control():
        data = _json_object()
        if not isinstance(data.get("action"), str):
            raise ValueError("action is required")
        with lock:
            controller.operator(data.get("action"), target_bin=data.get("target_bin"),
                                servo=data.get("servo"), angle=data.get("angle"),
                                direction=data.get("direction"), slow=data.get("slow"))
            return jsonify(controller.snapshot())

    @app.post("/api/settings")
    def settings():
        data = _json_object()
        allowed = {"max_weight_g", "max_height_mm", "min_light_lux", "save_angle_for", "mode", "drive_sign", "rehome", "zero_position"}
        unknown = sorted(set(data) - allowed)
        if unknown:
            raise ValueError("Unknown settings: " + ", ".join(unknown))
        if not data:
            raise ValueError("At least one setting is required")
        with lock:
            if not controller.paused or controller.job:
                raise ValueError("Pause and finish/clear the active job before changing settings")
            updated = copy.deepcopy(controller.config)
            for name in ("max_weight_g", "max_height_mm", "min_light_lux"):
                if name in data:
                    value = float(data[name])
                    if not math.isfinite(value) or value <= 0:
                        raise ValueError(name + " must be positive and finite")
                    updated[name] = value
            if "mode" in data:
                if data["mode"] not in {"bench", "ai"}:
                    raise ValueError("mode must be bench or ai")
                updated["mode"] = data["mode"]
            if updated["max_weight_g"] is not None and updated["max_weight_g"] <= updated["min_weight_g"]:
                raise ValueError("max_weight_g must exceed min_weight_g")
            if "drive_sign" in data:
                if data["drive_sign"] not in (1, -1):
                    raise ValueError("drive_sign must be 1 or -1")
                updated["drive_sign"] = data["drive_sign"]
            gateway = controller.data("sorter/gateway")
            position = gateway.get("position_deg")
            position_ok = (controller.fresh("sorter/gateway", 3) and gateway.get("angle_valid")
                           and isinstance(position, (int, float)))
            if data.get("rehome"):
                # D028: gateway lost its turn count; the belt was jogged back to HOME by eye.
                # Shift every saved point so HOME = current position (spacing is kept).
                home = updated["target_angles_deg"].get("HOME")
                if not position_ok or home is None:
                    raise ValueError("Need a fresh multi-turn position and a saved HOME")
                shift = float(position) - home
                updated["target_angles_deg"] = {k: (v + shift if v is not None else None)
                                                for k, v in updated["target_angles_deg"].items()}
                updated["rehomed_gateway_session"] = gateway.get("session_id")
            zero_from = None
            if data.get("zero_position"):
                # Gateway resets its multi-turn count to 0; saved points shift by the same
                # amount so they still mean the same physical belt positions.
                if not position_ok:
                    raise ValueError("Need a fresh valid multi-turn AS5600 position")
                zero_from = float(position)
                updated["target_angles_deg"] = {k: (v - zero_from if v is not None else None)
                                                for k, v in updated["target_angles_deg"].items()}
            if "save_angle_for" in data:
                name = data["save_angle_for"]
                if name not in ANGLE_POINTS or not position_ok:
                    raise ValueError("Need a fresh valid multi-turn AS5600 position and A/B/HOLD/HOME")
                angle = float(position)
                if any(value is not None and other != name and
                       abs(angle - value) <= 2 * updated["angle_tolerance_deg"]
                       for other, value in updated["target_angles_deg"].items()):
                    raise ValueError("Target positions must not overlap")
                updated["target_angles_deg"][name] = angle
            temporary = config_path.with_suffix(".json.tmp")
            temporary.write_text(json.dumps(updated, indent=2, ensure_ascii=False), encoding="utf-8")
            temporary.replace(config_path)
            controller.config = updated
            if zero_from is not None and not publish("sorter/gateway/cmd", {"action": "zero"}):
                raise ValueError("Saved points shifted but MQTT is down; restart gateway and re-save points")
            return jsonify(controller.snapshot())

    @app.get("/api/jobs/summary")
    def jobs_summary():
        # "Today" is the Asia/Bangkok calendar day (UTC+7, no DST), expressed in UTC.
        local = datetime.now(timezone.utc) + timedelta(hours=7)
        start = (local.replace(hour=0, minute=0, second=0, microsecond=0)
                 - timedelta(hours=7)).isoformat()
        return jsonify(store.summary(start))

    @app.get("/api/jobs")
    def jobs():
        query = request.args.get("q", "").strip()
        if len(query) > 120:
            raise ValueError("Search query is too long")
        try:
            page = int(request.args.get("page", "1"))
            page_size = int(request.args.get("page_size", "20"))
        except ValueError:
            raise ValueError("page and page_size must be integers") from None
        if page < 1 or not 1 <= page_size <= 100:
            raise ValueError("page must be >= 1 and page_size 1-100")
        return jsonify(store.jobs(query, page, page_size))

    @app.get("/api/history")
    def history():
        try:
            return jsonify(store.history(request.args.get("metric", "weight_g")))
        except ValueError:
            raise
        except Exception as exc:
            return jsonify(error="InfluxDB query failed: " + type(exc).__name__, points=[]), 503

    @app.get("/api/ai/pending")
    def pending_ai():
        with lock:
            controller.worker_seen = controller.clock()
            job = controller.job
            if not job or job["state"] != "WAIT_VISION":
                return jsonify(job=None)
            return jsonify(job={"job_id": job["job_id"], "vision_attempt": job["vision_attempt"],
                                "weight_g": job["weight_g"], "height_mm": job["height_mm"],
                                "capture_required": True})

    @app.post("/api/ai/result")
    def ai_result():
        data = _json_object()
        with lock:
            controller.vision(data)
            return jsonify(controller.snapshot())

    @app.get("/api/camera/snapshot.jpg")
    def camera_snapshot():
        try:
            # ?full=1: full-resolution fresh frame (OCR test page on the PC); default = small preview
            jpeg = camera.full_jpeg() if request.args.get("full") == "1" else camera.preview_jpeg()
        except CameraUnavailable as exc:
            return jsonify(error="Camera unavailable: " + str(exc)), 503
        return Response(jpeg, mimetype="image/jpeg")

    image_dir = ROOT / "data" / "images"

    def job_image_path(job_id, attempt):
        if not JOB_ID_PATTERN.fullmatch(str(job_id)) or not isinstance(attempt, int) or attempt < 1:
            raise ValueError("Invalid job_id/vision_attempt")
        return image_dir / f"{job_id}_a{attempt}.jpg"

    @app.post("/api/camera/capture")
    def camera_capture():
        """Vision worker: take a fresh label image for the job/attempt that is waiting for AI."""
        data = _json_object()
        job_id, attempt = data.get("job_id"), data.get("vision_attempt")
        with lock:
            job = controller.job
            if (not job or job["state"] != "WAIT_VISION" or job["job_id"] != job_id
                    or job["vision_attempt"] != attempt):
                raise ValueError("No matching job waiting for vision")
        path = job_image_path(job_id, attempt)
        try:
            jpeg = camera.full_jpeg()
        except CameraUnavailable as exc:
            return jsonify(error="Camera unavailable: " + str(exc)), 503
        image_dir.mkdir(parents=True, exist_ok=True)
        path.write_bytes(jpeg)
        response = Response(jpeg, mimetype="image/jpeg")
        response.headers["X-Image-Path"] = str(path)
        return response

    @app.get("/api/camera/job/<job_id>/<int:attempt>.jpg")
    def camera_job_image(job_id, attempt):
        path = job_image_path(job_id, attempt)
        if not path.is_file():
            return jsonify(error="No image for this job/attempt"), 404
        return Response(path.read_bytes(), mimetype="image/jpeg")

    @app.post("/api/ai/test")
    def ai_test():
        """OCR/extraction test page: body = JPEG/PNG upload, or empty with ?capture=1."""
        use_ai = request.args.get("ai", "1") == "1"
        if request.args.get("capture") == "1":
            try:
                image = camera.full_jpeg()
            except CameraUnavailable as exc:
                return jsonify(error="Camera unavailable: " + str(exc)), 503
        else:
            image = request.get_data()
            if not image:
                raise ValueError("Send an image body or use ?capture=1")
        try:
            return jsonify(ai_tester.run(image, use_ai=use_ai))
        except AiTestUnavailable as exc:
            return jsonify(error="OCR/AI test unavailable: " + str(exc)), 503

    @app.get("/api/camera/status")
    def camera_status():
        return jsonify(camera.status())

    @app.after_request
    def api_headers(response):
        if request.path == "/" or request.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
            response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    @app.errorhandler(ValueError)
    def bad_request(error):
        return jsonify(error=str(error)), 400

    client.connect_async(os.getenv("MQTT_HOST", "127.0.0.1"), int(os.getenv("MQTT_PORT", "1883")), 10)
    client.loop_start()
    threading.Thread(target=run_controller, daemon=True).start()
    return app


if __name__ == "__main__":
    build_app().run(host=os.getenv("WEB_HOST", "0.0.0.0"),
                    port=int(os.getenv("WEB_PORT", "5000")), debug=False, use_reloader=False,
                    threaded=True)

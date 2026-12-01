# AGENTS.md — Mini Sorting Hub

อัปเดตล่าสุด: **29 พฤศจิกายน 2026 (Asia/Bangkok)**

ไฟล์ handoff เดียวของโปรเจกต์สำหรับคนและ agent ที่มาทำต่อ ไม่สร้าง `Agent.md`/`agent.md` ซ้ำ; `frontend/AGENTS.md` เป็นกฎ framework ของ Next.js เท่านั้น

**กฎของผู้ใช้:** ทุกครั้งที่ทำงานหรือตัดสินใจเกี่ยวกับโปรเจกต์ ต้องอัปเดตไฟล์นี้ (สถานะ/decision) และเพิ่มแถวใน [Work Log](docs/project/WORK_LOG_TH.md) — ดูหัวข้อ [Instructions for Coding Agents](#instructions-for-coding-agents)

## สารบัญ

1. [Latest Handoff](#latest-handoff--อ่านก่อนทำต่อ)
2. [Project Overview](#project-overview)
3. [Architecture and Flow](#architecture-and-flow)
4. [Project Structure](#project-structure)
5. [Hardware: Pins, Power, Calibration](#hardware-pins-power-calibration)
6. [Software Guidelines](#software-guidelines)
7. [Run and Test](#run-and-test)
8. [Git and Deployment](#git-and-deployment)
9. [Instructions for Coding Agents](#instructions-for-coding-agents)
10. [Decision Log](#decision-log)
11. [Pending Decisions and Roadmap](#pending-decisions-and-roadmap)

---

## Latest Handoff — อ่านก่อนทำต่อ

**D032 29 พ.ย. — เว็บใหม่ทำแล้วใน source:** แถบเมนูซ้าย + แถบบน (ค้นหางาน/สลับธีม/กระดิ่ง/ปุ่มหยุด), 4 หน้า `/` `/setup` `/data` `/ocr-test`, กรอบรหัสช่อง + เส้นขั้นตอน + นับถอยหลัง, ข้อความไทยจาก `lib/hub/labels.ts`, โทนสว่างเป็นค่าเริ่มต้น; backend เพิ่ม `GET /api/jobs/summary` และ snapshot `stage`/`ages_s`/`skip_sensor_checks`/`worker_seen_s` (59 tests, typecheck/lint/build ผ่าน, ตรวจหน้าตาด้วย mock backend บนคอม) — **ต้อง scp `controller.py` `hub.py` `store.py` ไป Pi** ไม่งั้นยอด/นับถอยหลังไม่ขึ้น; ยังไม่ทดสอบกับเครื่องจริง. ประวัติการออกแบบ: (ยังไม่ลงมือ; 29 พ.ย. ผู้ใช้เปลี่ยน layout ตามภาพอ้างอิง = **แถบเมนูซ้าย + แถบบน (ค้นหางาน/สลับธีม/แจ้งเตือน) + การ์ดตัวเลขมีไอคอน**, ปุ่มหยุดล่างสุดของแถบซ้าย, **เปิดมาโทนสว่าง** มีปุ่มสลับโทนมืด): แยก 4 หน้า `/` คัดแยก, `/setup` checklist 5 ขั้น, `/data` ยอด+JOB LOG+กราฟ, `/ocr-test`; สไตล์ "ป้ายพัสดุ" (กรอบรหัสช่องตัวใหญ่) สี teal + สีประจำช่อง A ฟ้า/B ม่วง/HOLD อำพัน ตามระบบ dark mode; ปุ่มหยุดอยู่ทุกหน้า; ตาม Apple HIG (tab bar ล่างบน iPhone, sheet, 44 pt, Dynamic Type, VoiceOver). สเปกเต็ม 8 หน้าจอ: claude.ai/artifact/2aVgPwGhTDmU6EGcRZ4AoP (artifact ส่วนตัว). ต้องเพิ่ม backend: `/api/jobs/summary`, เวลาเข้า state + timeout, เวลา worker ล่าสุด, flag โหมดทดสอบ

**D031 28 พ.ย. — กลับขาเดิม:** ผู้ใช้ลอง TRIG 21 / ECHO 18 แล้วค่าไม่ตรง ติด ๆ ดับ จึงกลับเป็น SRF05 TRIG **12** / ECHO **13**, ปุ่มพัก **10** (D024); firmware/เอกสารคืนแล้ว ยังไม่ upload. (ประวัติ D030:) SRF05 TRIG 12→**GPIO21** (เดิมตั้ง 10 แล้วเปลี่ยนเป็น 21), ECHO 13→**GPIO18** (ผ่าน 10k/15k เหมือนเดิม); ปุ่มพัก 10→**GPIO12**; GPIO13 ว่าง. แก้ hub_node, bench 03e/06, pin map และคู่มือแล้ว — **ยังไม่ compile/upload/ย้ายสายจริง**; ย้ายสายตอนถอดไฟทุกแหล่ง

**D029 28 พ.ย. — วัดทุกอย่างที่ที่ชั่ง:** SRF05, BH1750 และกล้องย้ายไปอยู่เหนือที่ชั่ง; E18 คงที่จุดวางบนสายพาน. ลำดับใหม่: วางบนที่ชั่ง → น้ำหนักนิ่ง → บันทึกน้ำหนัก/ความสูง/แสงครั้งเดียว (สูงเกิน max = BLOCKED ไม่สร้าง job; แสงต่ำกว่า `min_light_lux` = เตือนอย่างเดียว `light_low`) → WAIT_DECISION/WAIT_VISION (ถ่าย OCR ตอนกล่องอยู่บนที่ชั่ง; ยกออกก่อนได้ช่อง → FAULT `PARCEL_REMOVED_BEFORE_DECISION`) → WAIT_TRANSFER (ยกไปสายพานภายใน 60 s) → POSITION … เหมือนเดิม. backend 57 tests, typecheck/lint ผ่าน — **ยังไม่ deploy/ทดสอบอุปกรณ์**; ต้องย้าย SRF05 แล้วกด `H` ใหม่ตอนที่ชั่งว่าง, ปรับโฟกัสกล้องตามระยะใหม่

**Mock data 28 พ.ย.:** `ai/fixtures/registry_demo.csv` เพิ่มผู้พักสมมติ R006–R034 (ชั้น 1–6, คง R001–R005 ของ tests); `backend/seed_mock_jobs.py` เติม job สมมติ `MOCK-…` (detail `mock: true`) ลง `backend/data/hub.sqlite3` บน Pi, ลบด้วย `--clear` — **ห้ามใช้เป็นหลักฐาน Metric**; ต้อง restart worker/test server หลังแก้ทะเบียน

**D028 27 พ.ย. — สายพานใช้ MG996R 360° (continuous):** เพลา AS5600 หมุนเกิน 1 รอบระหว่าง HOME→HOLD จึงเปลี่ยนเป็นปิดลูปที่ backend: gateway อ่าน AS5600 ~100 Hz, unwrap เป็น `position_deg` สะสมหลายรอบ ส่ง 20 Hz (จำรอบไว้ที่ `gateway/data/position.json`; ถ้าแม่เหล็กขยับตอน gateway ปิด → `position_restored=false` → BLOCKED จนกด Re-home); controller ส่ง `DRIVE {speed,ttl_ms}` ทุก ~0.15 s (เร็ว 60 / ช้า 25 ในระยะ 90° / หยุดในค่าคลาดเคลื่อน) ESP32 หยุดเองเมื่อ TTL หมด (≤500 ms) ด้วยการส่ง pulse neutral ค้าง (28 พ.ย. เลิก detach: ผู้ใช้รายงานกดแล้วหมุนไม่หยุด); ปุ่ม ■ หยุด บนเว็บ (`stop` ใช้ได้ทุกสถานะ) + Serial `X` หยุด / `N <us>` ตั้ง neutral ถ้าคืบ; fault ใหม่ `DRIVE_WRONG_DIRECTION` (ห่างเป้าเพิ่ม >45°) แก้ด้วยปุ่มสลับทิศ; เว็บมีปุ่มกดค้าง หมุนซ้าย/ขวา (+โหมดช้า), จำตำแหน่ง HOME/A/B/HOLD, ไปที่ตำแหน่ง, สลับทิศ, Re-home; `servo_test` เหลือเฉพาะตัวปัด. backend 54 tests, frontend typecheck/lint ผ่าน — **ยังไม่ compile/deploy/ทดสอบมอเตอร์จริง**; ค่ามุมเดิมใน `config.json` บน Pi ใช้ไม่ได้ ต้องจำตำแหน่งใหม่ทั้ง 4 จุด; ถ้าสายพานคืบตอนหยุดให้ปรับ `DRIVE_STOP_US` ใน firmware

**D027 26 พ.ย. — แยกสถานีชั่ง:** Load cell+HX711 อยู่ฐานแยก; E18 (GPIO11), SRF05 และกล้องอยู่ที่จุดวางบนสายพาน; คนยกกล่องจากที่ชั่งไปวางบนสายพาน ทีละกล่อง; AS5600 จำมุม 4 จุด HOME/A/B/HOLD. แก้ใน source แล้ว: controller (WAIT_TRANSFER, RETURN, fault ใหม่ TRANSFER_TIMEOUT / HEIGHT_EXCEEDS_LIMIT / RETURN_ANGLE_TIMEOUT, ตัด WAIT_CLEAR และ PARCEL_MISSING_BEFORE_RELEASE), hub (`save_angle_for` รับ HOME), firmware (CHUTE_HOME 0, A/B/HOLD = 60/120/180, COMPLETE/RESET/boot กลับ HOME), frontend (ข้อความสายพาน/ตัวปัด, ปุ่มจำมุม HOME) — backend 47 tests ผ่าน, typecheck/lint ผ่าน; **ยังไม่ deploy/compile/ทดสอบอุปกรณ์** และ `config.json` บน Pi ต้องจำมุม HOME ใหม่ (ระบบจะ BLOCKED จนกว่าจะบันทึก)

**AI/OCR 25 พ.ย. (D025/D026):** โหมด AI ครบใน source: กล้อง Pi → `/api/camera/capture` → vision worker บน**คอม** (OpenCV + PaddleOCR PP-OCRv5 th → Gemini Flash-Lite → resolver) → `/api/ai/result` → controller; หน้า `/ocr-test` ทดสอบภาพเดียวผ่าน `ai/run_test_server.py` (:5100) PaddlePaddle **segfault บน Pi 5** จึงไม่รัน OCR บน Pi; ทดสอบในเครื่องผ่าน (ภาพสมมติ → RESOLVED/A) ยังไม่ทดสอบกล้องจริง/กล่องจริง/ESP32 ในโหมด AI

**แบบกลไกที่เลือก 23 พ.ย. (D022):** ผู้ใช้ยอมรับภาพสายพานพร้อมชุดชั่ง v2 และขอเขียนเป็น Markdown แล้ว: [CONVEYOR_MECHANICAL_DESIGN_TH.md](docs/hardware/CONVEYOR_MECHANICAL_DESIGN_TH.md) เป็นแหล่งอ้างอิงกลไกใหม่ มีสายพานพากล่องตรง ๆ ไปสามช่อง A/B/HOLD, MG996R ต่อเพลาขับ, MG90S ตัวปัดเคลื่อนตาม และ Load cell+HX711 รองชุดสายพานแยกจากช่องรับ โครงฟิวเจอร์บอร์ด/ไม้ ตั้งใจไม่ใช้น็อตโครง **เลือกแนวทางแล้ว แต่ยังไม่ยืนยันขนาด/ระยะ 180°/แรง/พิกัด Load cell/จุดยึด/วิธีขับร่วมตัวปัด** ภาพเก่า D014–D020 เป็นประวัติ ไม่ใช้ประกอบจริง

**สถานะ source/runtime:** firmware/controller ยังเป็น BENCH D011 ประตู+รางหมุน (ยังไม่ปรับเป็นสายพาน D022) มีโหมด `bench`/`ai` สลับได้จากหน้าเว็บ; ยังไม่มีเซนเซอร์ปลายทาง (`destination_sensed=false`) ไม่อ้างว่าระบบจริงผ่านจากเอกสาร/tests

**Checkpoint 21 พ.ย. 2026 — BENCH bring-up บนอุปกรณ์จริง** (ทุกแถวมาจากผู้ใช้รายงาน ไม่ใช่ agent ทดสอบเอง)

| ส่วน | สถานะ |
|---|---|
| Pi: source / `.venv` / `.env` | ✅ backend+gateway อยู่ `~/mini-sorting-hub` (คู่มือขั้น 8–11) |
| Mosquitto | ✅ user `hub`, pub/sub ใช้ได้ |
| InfluxDB 2.7 | ✅ container รัน, org `mini-sort` / bucket `bench` / token; หน้าเว็บขึ้น Influx OK |
| Frontend (คอม) → Flask (Pi) | ✅ LIVE ผ่าน LAN, POST control ผ่าน |
| ESP32 → MQTT | ✅ `WIFI CONNECTED ip=172.20.10.3` + `MQTT CONNECTED` (hotspot 172.20.10.x) |
| Web → MQTT cmd → ESP32 → Servo | ✅ ปุ่มทดสอบ Servo บนเว็บใช้ได้ (ยังไม่ยืนยันมุมด้วย AS5600 / ยังไม่รับโหลด) |
| BH1750 | ✅ เคยผ่าน |
| E18 ถาด GPIO11 | ✅ 24 พ.ย. เว็บแสดง "ว่าง" เมื่อไม่มีของ และ "มีกล่อง" เมื่อวางกล่อง (ผู้ใช้รายงาน; ยังไม่มีผลวัดแรงดันจุด B) |
| ความสูง | 🟡 25 พ.ย. HY-SRF05 (D024) `03e` วัดได้แล้วหลังแก้สาย (ผู้ใช้รายงาน); ยังไม่ยืนยัน `hub_node` + `H` + เทียบไม้บรรทัด |
| HX711 | ✅ 25 พ.ย. T/C ด้วยของชั่งจริง 61.4 g, factor ≈527 counts/g ผู้ใช้ยืนยันผล (รอบก่อนจุดศูนย์ไหลจากการยึด แก้แล้ว); ยังไม่ตรวจน้ำหนักอ้างอิงที่หนักกว่า |
| AS5600 | 🟡 25 พ.ย. บัส I2C บน Pi หายเป็นพักเพราะสายชนกัน แก้แล้ว (ผู้ใช้รายงาน); ยังไม่มีผล MAGNET_OK นิ่ง/จำมุม A/B/HOLD |
| ปุ่ม / LED | ⏳ ยังไม่ยืนยัน |
| กล้อง → เว็บ | 🔁 `backend/app/camera.py` (Picamera2, 1920×1080) + preview บน Dashboard; ยังไม่ยืนยันภาพจากกล้องจริงบน Pi |
| OCR | 🔁 25 พ.ย. `ai/mini_sorting_ai/ocr.py` (OpenCV + PaddleOCR 3.7 / paddlepaddle 3.3.1) บนคอม Windows: ฉลากสมมติภาพพิมพ์ 6 บรรทัดอ่านถูกครบ conf 0.96, ~3.8 s/ภาพ (warm) ด้วย PP-OCRv5_mobile_det + th_PP-OCRv5_mobile_rec และ `enable_mkldnn=False`; ภาพ → OCR → mock AI → RESOLVED/A ผ่าน — ยังไม่ทดสอบ Gemini จริง/ภาพกล้องจริง/บน Pi, ยังไม่ต่อ backend (D025) |
| AI → ระบบ | 🔁 25 พ.ย. ต่อแล้วใน source: `POST /api/camera/capture` (ภาพสดเก็บ `backend/data/images/<job>_a<n>.jpg`), `GET /api/camera/job/<job>/<n>.jpg`, settings `mode` bench/ai, vision worker `ai/run_worker.py` (pending → capture → PaddleOCR → Gemini → `/api/ai/result`), VisionPanel + ปุ่มสลับโหมดบนเว็บ; E2E ในเครื่อง (MQTT จำลอง, OCR จริง, AI จำลอง) controller → POSITION/A — ยังไม่รันบน Pi/กล้อง/ESP32 จริง |
| หน้าทดสอบ OCR | ✅ 25 พ.ย. ผู้ใช้ยืนยัน `/ocr-test` ใช้งานได้บนระบบจริง (Next :3000 → `ai/run_test_server.py` :5100 บนคอม D026; อัปโหลดภาพ → OCR → Gemini → ทะเบียนตัวอย่าง) — ยังไม่ยืนยันปุ่มถ่ายจากกล้อง Pi และโหมด AI กับกล่องจริง |
| Paddle บน Pi | ❌ 25 พ.ย. paddlepaddle บน Pi 5 (aarch64, Python 3.13) ดาวน์โหลดโมเดลแล้ว **Segmentation fault** และเดิมทำ backend ดับทั้งตัว → แก้ `ai_test.py` ให้ OCR รันใน child process (crash/timeout → 503, backend ไม่ล้ม); vision worker เป็น process แยกอยู่แล้ว; ยังต้องหา OCR ที่รันบน Pi ได้ (ทางเลือก RapidOCR/ONNX ใช้โมเดล PP-OCRv5 เดิม) |
| กล้อง / AI | 🔁 25 พ.ย. ดูแถว OCR / AI → ระบบ / หน้าทดสอบ OCR / Paddle บน Pi ด้านล่าง; Gemini key อยู่ `ai/.env` บนคอม (ignored) |
| Flag ทดสอบ | ⚠️ `BENCH_SKIP_SENSOR_CHECKS=1` **ยังเปิดใน `backend/.env` บน Pi** ห้ามใช้ผลระหว่างเปิดเป็นหลักฐาน |

**Git ณ ตอนนี้:** `origin/dev` มีงานถึงกล้อง→เว็บ (`bf4f656`) และ D024/SRF05 (merge `2b50947`); งาน 25 พ.ย. (HX711 log, OCR/AI/worker/หน้าทดสอบ/D025–D026/เอกสาร) **ยังไม่ commit** — ผู้ใช้ commit/push เอง แยก branch ต่องาน

**งานที่เหลือตามลำดับ**

1. ~~E18~~ ✅ 24 พ.ย.
2. SRF05: ต่อวงจร ECHO 10k/15k → `03e` วัดได้นิ่ง → upload `hub_node` → `H` ถาดว่าง
3. ~~HX711~~ ✅ 25 พ.ย.
4. AS5600: ให้ valid → deploy D028 (backend + gateway + firmware) → กดค้างหมุนซ้าย/ขวา จำตำแหน่ง HOME/A/B/HOLD → "ไปที่" ตรวจ → ตั้ง max weight/height
5. ลบ flag `BENCH_SKIP_SENSOR_CHECKS` แล้วให้กล่องแดงหายเองโดยไม่ข้าม
6. คู่มือขั้น 16: ทดสอบครบ flow + กรณี fault
7. AI เข้า flow: source พร้อม (25 พ.ย.) → ติดตั้ง Paddle/google-genai บน Pi, รัน worker, สลับ mode ai แล้วทดสอบกล่องจริง
8. เก็บหลักฐาน Metric: MQTT trace ≥3 topics, Influx query ย้อนหลัง, Dashboard, FPS/Accuracy, slides, video (ส่ง **9 ธ.ค. 09:00**)
9. ภาพ `docs/hardware/wiring_v2/` แบบ E18 ตัวเดียว (ผู้ใช้ให้ทำทีหลัง)

ความครบเกณฑ์ 25 คะแนน: อ่าน [METRIC_AUDIT_TH.md](docs/testing/METRIC_AUDIT_TH.md) ก่อนอ้างว่าผ่านข้อใด

---

## Project Overview

วิชา **IoT Systems and Digital Solutions** — ระบบช่วยเจ้าหน้าที่หอพักอ่านฉลากและคัดพัสดุขาเข้า พร้อมประวัติบนเว็บ ทีม **6 คน: AI 3 / HW-System 3**

### Confirmed Architecture

| ส่วน | แบบที่ใช้ |
|---|---|
| Sensor Node | ESP32-S3-N16R8, Arduino/C++ |
| Gateway | Raspberry Pi 5, Python; อ่าน BH1750/AS5600 โดยตรง |
| MQTT Broker | Mosquitto บน Pi (LAN) |
| Backend | บน Pi: Flask + Paho MQTT; controller ชุดเดียว |
| Database | InfluxDB v2 (telemetry) + SQLite (jobs/events) |
| Frontend | บนคอม: Next.js App Router + TypeScript + Tailwind; `/api` proxy ไป Flask บน Pi (D010) |
| AI รุ่นส่งงาน | Camera Module 3 (Pi) → HTTP → OCR (PaddleOCR) + Gemini บน**คอม** (D026) → ทะเบียน/กฎ → `/api/ai/result` → A/B/HOLD |
| กลไก | เลือกแนวทางสายพาน+ชุดชั่ง D022 แล้ว; ดูแบบ MD กลไกใหม่ ส่วน runtime ยังเป็น BENCH D011 ประตู+รางหมุน ยังไม่ยืนยันแบบผลิต/ระยะ/พิกัด |
| IR | **E18-D80NK ตัวเดียวที่ถาด GPIO11 (`tray`)** ผ่านวงจร R v2; ไม่มี PC817; ไม่มี IR ช่อง (D011) |
| ระยะพัฒนา | BENCH v2 บนโต๊ะ เลือกช่องบนเว็บ ยกกล่องด้วยมือ |

ไม่ย้าย backend เป็น FastAPI, ไม่เพิ่ม cloud/WebSocket โดยไม่มีคำสั่ง

### Confirmed Scope

- กล่องกระดาษแข็งเล็กทีละกล่อง ฉลากหงายขึ้น; A = ชั้นล่าง, B = ชั้นบน, HOLD = รอตรวจ; ชั้นคั่น A/B ตั้งบนเว็บในรุ่นส่งงาน
- แบบเดิมใช้ถาดชั่งเอียง+ประตู+รางหมุน; ผู้ใช้ยืนยันสายพานพากล่องตาม D021 โดยไม่เอาถาดเลื่อนบนแกนไม้ คงสามช่อง/ตัวปัดเคลื่อนตาม/Load cell ยังไม่ถือว่าภาพเป็นแบบผลิต ขนาด 60×55×65 ซม. เก่าไม่ใช่พิกัดยืนยัน
- เริ่มงานอัตโนมัติเมื่อ IR ถาดเห็นกล่อง + น้ำหนักนิ่ง + เครื่องพร้อม; ชั่งเพื่อการวาง/ขอบเขต/ประวัติ ไม่เทียบน้ำหนักที่คาดหมาย
- เซนเซอร์ 5 ชนิด: Node = Load cell/HX711, HY-SRF05 (ultrasonic, D024), E18; Gateway = AS5600, BH1750 (กล้อง/Servo/ปุ่ม/LED ไม่นับ)
- ไม่เดาชั้นจากเลขห้อง ใช้ทะเบียนห้อง→ชั้น; ชื่อต้องตรงหลัง normalize และพบคนเดียว กำกวม/ขัดกัน → HOLD
- `tracking_id` ว่างไม่ขวางการคัด ใช้ `job_id` เชื่อมงาน
- อ่านไม่ได้ → ถ่ายซ้ำจำกัดแล้ว HOLD; **AI/API ล่ม → `PAUSED_AI` ค้างบนถาด รอกดลองใหม่** ไม่ระบายเข้า HOLD
- ไฟสถานะ + เว็บ ไม่มี LCD; ปล่อยกล่องแล้วไม่เปลี่ยนรางกลางทาง
- ACK ไม่ใช่กล่องถึงปลายทาง; ตาม D011 นับสำเร็จเมื่อ IR ถาดว่าง + น้ำหนัก < min หลังปล่อย **ตรวจผิดช่อง/ติดรางไม่ได้** (`destination_sensed=false`) ต้องระบุในรายงาน
- ไม่เพิ่ม: แจ้งผู้รับ, แขนกล, หลายกล่องพร้อมกัน, ทดสอบคุณภาพสินค้า; P01/P02 พักไว้

### Responsibilities

- **ESP32:** HX711, HY-SRF05, E18; Servo สองตัว, LED, ปุ่ม; telemetry/ACK/คำสั่งผ่าน MQTT
- **Pi Gateway:** AS5600 + BH1750 → `sorter/gateway`; ไม่แย่งคุม Servo
- **Mosquitto:** ส่งต่อข้อความเท่านั้น ไม่ตัดสินช่อง
- **Backend/controller:** readiness, `job_id`, รับผลเลือกช่อง/AI, ลำดับกลไก, fault, บันทึก
- **Dashboard:** แสดงสถานะ/ประวัติ ส่งคำขอผ่าน backend เท่านั้น ไม่ต่อ MQTT/GPIO จาก browser
- **ทีม AI:** กล้อง/OCR/Gemini/resolver ส่งผลผ่าน AI interface; ข้าม interlock ไม่ได้

---

## Architecture and Flow

```mermaid
flowchart TB
    ESP["ESP32-S3: HX711 / SRF05 / E18 tray / Servo / LED / Button"]
    GW["Pi Gateway: BH1750 / AS5600"]
    MQTT["Mosquitto on Pi :1883"]
    HUB["Flask + Controller on Pi :5000"]
    WEB["Next.js on PC :3000 - polling + /api proxy"]
    SQL[(SQLite: jobs / events)]
    TS[(InfluxDB v2: telemetry)]
    AI["ai/ module: Camera / OCR / Gemini / Registry"]
    ESP <-->|MQTT| MQTT
    GW -->|MQTT| MQTT
    MQTT <--> HUB
    WEB <-->|HTTP| HUB
    HUB --> SQL
    HUB --> TS
    AI <-->|/api/ai/*| HUB
```

**BENCH flow (D011):**

```text
PAUSED_OPERATOR → กดเริ่ม → IDLE
→ (D029) วางกล่องบนที่ชั่ง: น้ำหนัก ≥ min และนิ่ง + ความสูงไม่เกิน max + IR สายพานว่าง → สร้าง job_id (บันทึกน้ำหนัก/ความสูง/แสง; แสงน้อย = เตือน)
→ WAIT_DECISION / WAIT_VISION: กล่องยังอยู่บนที่ชั่ง กล้องถ่าย OCR (ยกออกก่อน → FAULT PARCEL_REMOVED_BEFORE_DECISION)
→ ได้ A/B/HOLD → WAIT_TRANSFER: คนยกไปวางบนสายพาน: IR สายพาน = true (29 พ.ย. ตัดเงื่อนไขที่ชั่งว่าง) → POSITION: MG996R พาสายพาน → AS5600 มุมถูกและนิ่งตาม dwell (IR ว่างระหว่างนี้เป็นปกติ)
→ RELEASE: MG90S ปัดลงช่อง → VERIFY_EXIT: IR สายพานว่าง → CLOSING (COMPLETE: เก็บตัวปัด + สายพานกลับ HOME)
→ RETURN: AS5600 ยืนยัน HOME → บันทึกผล → IDLE
```

| เงื่อนไข | ผล |
|---|---|
| ข้อมูลเซนเซอร์ stale/invalid, MQTT หลุด ระหว่าง job | FAULT `READINESS_LOST` |
| มุมไม่ถึงภายในเวลา | FAULT `ANGLE_TIMEOUT` (ไม่เปิดประตู) |
| ไม่ยกกล่องไปสายพานภายใน `transfer_timeout_s` (60) | FAULT `TRANSFER_TIMEOUT` |
| กล่องบนที่ชั่งสูงเกิน max | BLOCKED "Height exceeds bench limit" ไม่สร้าง job (D029; เดิม FAULT `HEIGHT_EXCEEDS_LIMIT`) |
| ยกกล่องออกจากที่ชั่งก่อนได้ช่อง | FAULT `PARCEL_REMOVED_BEFORE_DECISION` |
| สายพานไม่กลับ HOME ภายในเวลา | FAULT `RETURN_ANGLE_TIMEOUT` |
| ยกออกไม่ทันเวลา | FAULT `PASSAGE_OR_CLEAR_TIMEOUT` |
| คำสั่งไม่ได้ ACK | FAULT `COMMAND_TIMEOUT` (ไม่ retry อัตโนมัติ) |
| ESP32 reboot กลาง job | FAULT `NODE_REBOOT` |

- เคลียร์ fault ได้เมื่อ IR สายพานว่าง (29 พ.ย. ไม่ต้องรอที่ชั่งว่าง); fault คงเป็น fault ไม่กลายเป็นสำเร็จ
- พักก่อนปล่อย → ไม่ปล่อย; พักหลังปล่อย → จบ job นั้นแล้วพักชิ้นถัดไป; ปุ่มพักไม่ใช่ E-Stop
- ถ้าแม่เหล็ก AS5600 ยังไม่ยึดแกน การหมุนด้วยมือคือ feedback จำลอง ต้องบันทึกตามจริง
- รุ่นส่งงานแทนขั้นเลือกช่องด้วยผล AI; interlock เดิมคงไว้

---

## Project Structure

```text
Project/
├── AGENTS.md / README.md / .gitignore / .gitattributes
├── frontend/   src/app/, src/components/, src/features/{operate,setup,data,ocr-test}/, src/lib/, src/types/   (คอม)
├── backend/    app/ (hub, controller, store), tests/, *.example                (Pi)
├── gateway/    gateway_sensors.py, bench/, *.example                           (Pi)
├── ai/         mini_sorting_ai/, tests/, fixtures/  — โมดูลทีม AI (มากับ origin/dev)
├── firmware/   esp32/hub_node/ (รวม), bench/ (ทดสอบแยก)                      (Upload จากคอม)
├── docs/       project/ setup/ ai/ hardware/ testing/ references/
├── archive/    ประวัติ (ignored)
└── artifacts/  ZIP/สำเนาส่งมอบเก่า (ignored)
```

### Source of Truth

| ไฟล์ | บทบาท |
|---|---|
| `docs/project/PROJECT_BRIEF_TH.md` | ขอบเขตและ Criteria ฉบับรวม; กลไกเก่าถูกแทนโดยแบบ D022 |
| `docs/hardware/CONVEYOR_MECHANICAL_DESIGN_TH.md` | กลไกสายพาน+ชุดชั่งที่ผู้ใช้เลือก ข้อจำกัด และงานปรับก่อนใช้จริง |
| `docs/setup/BENCH_SETUP_TH.md` | คู่มือเดินสาย/ติดตั้ง/สอบเทียบ/รัน BENCH (canonical) |
| `artifacts/README_TH_UPDATED.md` | สำเนาส่งมอบของคู่มือ BENCH (สร้างใหม่จาก canonical เมื่อแก้) |
| `docs/setup/IR_V2_UPDATE_TH.md` | วงจร R ของ E18 (ปัจจุบันชุดเดียว) |
| `docs/setup/MIGRATION_TH.md` / `GIT_TH.md` / `SSH_QUICKSTART_TH.md` | ย้ายข้อมูลบน Pi / Git / SSH |
| `docs/testing/METRIC_AUDIT_TH.md` | เทียบ rubric 25 คะแนน |
| `docs/testing/VALIDATION_TH.md` | หลักฐานและข้อจำกัดการตรวจ |
| `docs/project/WORK_LOG_TH.md` | **บันทึกงานทั้งหมด** (ย้ายออกจากไฟล์นี้ 21 พ.ย.) |
| `docs/ai/AI_INTERFACE_TH.md` / `AI_TEAM_HANDOFF_PROMPT_TH.md` | สัญญา AI HTTP / prompt ทีม AI |
| `firmware/esp32/hub_node/hub_node.ino` | Firmware รวม |
| `backend/app/hub.py` / `controller.py` / `store.py` | HTTP+MQTT / state machine / SQLite+Influx |
| `gateway/gateway_sensors.py` | AS5600/BH1750 → MQTT |
| `frontend/src/components/AppShell.tsx` + `features/{operate,setup,data}/` | D032: แถบนำทาง/ปุ่มหยุด, หน้าคัดแยก (คำสั่งถัดไป, fault checklist), ตั้งค่า (เซนเซอร์, ขีดจำกัด, จำตำแหน่งสายพาน, ตัวปัด, โหมด), ข้อมูล (ยอด, ประวัติงาน, กราฟ) |
| `frontend/src/features/ocr-test/` + `src/app/ocr-test/` | หน้าทดสอบ OCR/extraction `/ocr-test` |
| `ai/mini_sorting_ai/ocr.py` / `worker.py`, `ai/run_worker.py`, `ai/run_test_server.py` | OCR, vision worker และ service หน้าทดสอบ (รันบนคอม D026) |
| `docs/hardware/wiring_v2/` | ผัง v2 — **ภาพยังวาด E18 สี่ตัว ล้าสมัยตาม D011** ยึด pin map ในไฟล์นี้/คู่มือ |

เก่า/ไม่ใช้เป็นแบบ: `archive/hardware/wiring_v1/`, `archive/hardware/esp32_v1.png`, ZIP v1/v2 ใน `artifacts/legacy/`, `docs/project/HW_BENCH_PLAN_TH.md` (แผน 11 พ.ย.), `docs/project/FEATURE_DECISIONS.md` (อ้างอิงประกอบ) — ถ้าขัดกับไฟล์นี้ ให้แก้เอกสารให้ตรงผลล่าสุด

---

## Hardware: Pins, Power, Calibration

### ESP32-S3-N16R8 (เลข GPIO ที่พิมพ์บนบอร์ด)

| อุปกรณ์ | GPIO |
|---|---|
| HX711 DT / SCK | 4 / 5 |
| MG90S ประตู / MG996R ราง | 6 / 7 (output แยกกัน; ถอดสาย tap 6–7 ก่อนใช้ firmware รวม) |
| HY-SRF05 TRIG / ECHO | **12 / 13** (D024; ลองย้าย 21/18 ตาม D030 แล้วกลับ D031) — VCC=Adapter +5V; ECHO 5V ผ่าน `ECHO─10k─GPIO13─15k─GND`; OUT ไม่ใช้ |
| ปุ่มพัก NO → GND | 10, `INPUT_PULLUP` |
| E18 ถาด `tray` | 11, `INPUT` ผ่านวงจร R v2 (GPIO8, 9, 14 ว่าง) |
| LED เขียว / เหลือง / แดง | 15 / 16 / 17 ผ่าน R330Ω ดวงละตัว |

- **D028: สายพาน = MG996R 360° (continuous)** บน GPIO7 attach 1000–2000 µs ตลอด หยุด = pulse neutral `driveStopUs` 1500 (ตั้งด้วย Serial `N <us>`, เก็บ NVS `stopus`) ± `DRIVE_SPAN_US` 500; ไม่มีมุมคำสั่งแล้ว ตำแหน่ง HOME/A/B/HOLD จำจาก AS5600 นับรอบ (`position_deg`) บนเว็บ; ประตู MG90S = ตัวปัด ขยับช้า 6°/10 ms
- (เดิม D027: สายพาน 180° HOME 0 / A 60 / B 120 / HOLD 180 — superseded by D028)
- ค่าใน firmware: ประตู ปิด 180 / เปิด 0 (25 พ.ย. ผู้ใช้ขอแกว่งจริง ~90° บนช่วง 1000–2000 µs); ราง A60 / B90 / HOLD120 (มุมคำสั่ง ไม่ใช่มุมสอบเทียบ)
- 24 พ.ย.: MG996R ราง attach **600–2400 µs** (เดิม 1000–2000) เพื่อให้ได้ใกล้ 180°; MG90S ประตูคง 1000–2000 (ลอง 500–2400 แล้วผู้ใช้ขอคืนค่า 25 พ.ย.); ปุ่มทดสอบเว็บเหลือ 0°/180° — มุมคำสั่ง A/B/HOLD จึงได้ตำแหน่งจริงต่างจากเดิม ต้องจำมุมด้วย AS5600 ใหม่
- เลี่ยง GPIO19/20 (USB), GPIO35–37 (Octal memory), ไม่ใช้ GPIO32/33 ของตัวอย่าง ESP32 รุ่นเก่า
- Load cell สี่สาย: แดง E+, ดำ E−, เขียว A+, ขาว A−

### Raspberry Pi 5 (เลขตำแหน่งขาจริง)

BH1750 + AS5600 ขนานบนบัสเดียว: **pin1 = 3.3V, pin6 = GND, pin3 = SDA/GPIO2, pin5 = SCL/GPIO3**; BH1750 ADDR→GND `0x23`, AS5600 `0x36` ใช้แม่เหล็ก Diametric ตรงกลางชิป ห่าง 1–2 มม.; Camera Module 3 ต่อ CSI 15→22 pin

### Power and Wiring

- Pi ใช้แหล่งจ่ายของตัวเอง; ESP32 ใช้ USB; **Adapter regulated 5V5A ตัวเดียวจ่าย Servo สองตัว + E18**
- GND ต่อร่วม แต่ **ไม่ผูก +5V ต่างแหล่ง และไม่ผูก 3V3 Pi กับ ESP32**; ไม่ส่งกำลัง Servo ผ่านเบรดบอร์ด/ขาบอร์ด; ไม่จ่าย Servo จาก 3V3
- Adapter P0384 หัว 5.5×2.5 มม. ใช้แจ็กสำเร็จรูป; ถอดไฟก่อนขยับสายทุกครั้ง
- ลำดับไฟ: เปิด USB ESP32 ก่อน Adapter; ปิด Adapter ก่อนถอด USB
- **SRF05 (D024):** ห้ามต่อ ECHO เข้า GPIO13 ตรง; ติดตั้งตั้งฉากถาด ห่างผนัง/โครง (มุมกระจาย ~15°); VL53L0X เดิมเลิกใช้ เพราะ I2C init fail เมื่อเปิด Adapter
- **MG996R:** 1000–2000 µs ≈ 90°; ใช้ 600–2400 µs (05c) ได้ใกล้ 180° ถ้าครางที่ปลายให้ถอยเข้าหา 1500; ผู้ใช้ไม่มีมัลติมิเตอร์ อย่าวนขอค่าวัด ไม่เพิ่มแรงดันหรือฝืนแกน

**วงจร R v2 สำหรับ E18 (ชุดเดียว):**

```text
+5V ── R1 1kΩ ──● A ── R2 10kΩ ──● B ── GPIO11
                │                  │
           ดำ OUT E18          R3 15kΩ
                                   │
                                  GND
```

- น้ำตาล → +5V, น้ำเงิน → GND, ดำ (OUT, NPN NO) → จุด A; GPIO ต่อ **จุด B เท่านั้น**; LOW = DETECTED
- HIGH คำนวณ ~2.9–3.0V ต้องวัดจริงก่อนเชื่อผล; **ห้ามต่อสายดำเข้า GPIO ตรง** และห้ามตัด R ออก
- ปิด Adapter → R3 ดึงลง LOW → อ่านเป็น `tray=true` หลอก
- R รวม 6 ตัว: 1k/10k/15k อย่างละ 1 + 330Ω×3 (เดิม 15 ตัวสำหรับ 4 IR superseded)
- ไม่ใช้ PC817 (ผู้ใช้ไม่มี) อย่าวนแนะนำ

### Conveyor Assembly — แบบแนวคิดที่เลือก D022

อ่าน [CONVEYOR_MECHANICAL_DESIGN_TH.md](docs/hardware/CONVEYOR_MECHANICAL_DESIGN_TH.md) และ [ภาพ v2](docs/hardware/conveyor_with_scale_concept_v2.png) ก่อนประกอบหรือแก้โค้ด ไม่ใช้ภาพถาดเลื่อน/รางหมุนเก่าเป็นแบบปัจจุบัน

- สายพานรับกล่องโดยตรง; เพลาหัว–ท้ายอยู่ใต้ฝาครอบ MG996R เสนอต่อเพลาขับตรงแนวเดียวกัน ไม่มีถาดกล่องวิ่งบนไม้
- MG90S ตัวปัดเคลื่อนตาม; แกนไม้ด้านหลังนำทางเฉพาะชุดปัด ข้อเสนอจับขอบสายพานช่วงบนยังต้องทดสอบ ไม่ถือว่ามีมอเตอร์เลื่อนตัวที่สามแล้ว
- ชั่งชุดสายพานทั้งชุดเมื่อหยุดนิ่ง: ปลาย Load cell หนึ่งยึดฐาน อีกปลายรับโครงบน ช่องรับแยกออก ไม่มีขาโครง/สายตึงรับแรงข้ามเซนเซอร์ ตรวจพิกัดรวมโครง+มอเตอร์+กล่องและขนาดแท่น/โมเมนต์ตามสเปก Tare ไม่ได้เพิ่มพิกัดรับน้ำหนัก
- โครงฟิวเจอร์บอร์ดเสริม/ไม้/กาว/เทป/เคเบิลไทเป็นแนวทาง จุดยึดเพลาและ Load cell แบบไม่ใช้น็อตยังต้องผ่านทดลอง แนะนำคงสกรูสั้นล็อก horn เดิม ไม่อัดกาวลงแกน Servo
- ระยะเมื่อขับตรงไม่ลื่น: s = πDΔθ/360; D4 ซม. หมุนจริง 180° ได้เพียง 6.28 ซม. ภาพปลายเล็กไม่ได้พิสูจน์ว่าไปครบสามช่อง วัดจุดรับถึงช่องไกลสุดก่อนเลือกขนาด/อัตราทด ไม่เพิ่มมอเตอร์โดยเงียบ ๆ
- ต้องปรับ firmware/controller ก่อนใช้จริง: จากประตู/รางหมุนเป็นสายพาน/ปัด/คืนต้นทาง; E18 เห็นกล่องพ้นจุดรับเป็นเหตุปกติ ไม่ใช่กล่องหายตามกฎเก่า; AS5600 ต้องเลือกตำแหน่งใหม่และไม่ตรวจการลื่นของกล่องโดยตรง
- ภาพและ MD เป็นแนวทางที่ผู้ใช้เลือก ไม่ใช่ CAD ผลทดสอบความแม่นยำ หรือหลักฐานผ่าน Metric

### HX711 / SRF05 Calibration (Serial 115200, Newline)

- `X` = หยุดสายพานทันที (ทุกสถานะ), `N <us>` = ตั้ง pulse หยุดของ MG996R 360° 1400–1600 เมื่อสายพานคืบ (D028)
- `S` = พิมพ์สถานะเซนเซอร์ Node ทั้งหมด (NET/HX711/SRF05/IR/ปุ่ม/state) อ่านอย่างเดียว ใช้ได้แม้มี job; ไม่รวม AS5600/BH1750 ที่อยู่บน Pi
- คำสั่งใน firmware รวมขณะไม่มี active job: `T` tare ถาดว่าง, `C <กรัม>` ด้วยน้ำหนักอ้างอิงที่ชั่งจริง, `H` ระยะ SRF05 ถาดว่าง, `R` ล้างค่าอ่าน SRF05
- ถ้าไม่พร้อม firmware พิมพ์ `HX711 not ready: seen/samples/fresh/tared` หรือ `SRF05 not ready: echo/valid/fresh`
- ห้ามเดากรัมจาก raw หรือใช้ขวดน้ำที่ไม่ได้ชั่ง; ตัวคูณติดลบได้; ตรวจกลับศูนย์และน้ำหนักอื่น
- Preferences `hubbench`: `zero`, `factor`, `tared`, `empty`; เปลี่ยนถาด/ฐาน/ตำแหน่ง SRF05 หรือล้าง NVS (ค่า `empty` จาก VL53L0X เดิมใช้ไม่ได้ ต้อง `H` ใหม่) ต้องสอบเทียบใหม่

### Bench Sketches (`firmware/bench/`)

| Sketch | ใช้ทำอะไร |
|---|---|
| 01 / 02 / 06 | Serial / HX711 raw / ปุ่มพัก |
| 03 / 03b | VL53L0X Adafruit / I2C scan — เลิกใช้ตาม D024 |
| 03c | อ่าน ID register 0xC0–C2 แบบ STOP (ยืนยัน VL53L0X แท้ได้) |
| 03d | VL53L0X ด้วย library Pololu — เลิกใช้ตาม D024 |
| 03e | **HY-SRF05** TRIG12 / ECHO13 (ผ่าน 10k/15k) วัดระยะทุก 300ms |
| 04 / 05 | Servo manual / PWM loopback GPIO6→GPIO7 tap |
| 05b / 05c | กวาด 60–120° / กวาดสุดทาง 600↔2400 µs (ไม่ติดราง) |
| 07 / 07b | E18 ตัวเดียว GPIO11 (ใช้ตัวนี้) / live |
| 07c | E18 สี่ตัว — ของเดิม ไม่ใช้ตาม D011 |
| 08 | HX711 calibration |

---

## Software Guidelines

### General

- สื่อสารภาษาไทย ทีละขั้นตอน พร้อมคำสั่งและผลที่ควรเห็น บอกเสมอว่ารันบน **คอม (PowerShell) / Pi (SSH) / ESP32 (Arduino IDE)**
- อ่านไฟล์/ภาพ/โค้ดก่อนถามซ้ำ; ระบุรุ่นให้ตรง (E18 ท่อเหลือง ≠ VL53L0X)
- แยก **ผู้ใช้รายงาน / ตรวจโค้ด / คำนวณ / ยังไม่ทดสอบบนอุปกรณ์** ห้ามสรุปว่าระบบจริงผ่านเพราะ unit tests ผ่าน
- ไม่ถามอนุมัติซ้ำสำหรับงานในขอบเขตที่ผู้ใช้สั่ง; ไม่เพิ่มฟีเจอร์/เปลี่ยนอุปกรณ์เงียบ ๆ
- แยก HTTP / state machine / sensor / database ตามที่มี; ตรวจ input ที่ boundary; ไม่กลืน exception หรือใช้ค่าปลอมแทนเซนเซอร์เสีย
- อย่าเผยรหัสผ่าน/token/API key ในไฟล์หรือคำตอบ (ผู้ใช้เคยวางรหัส MQTT ในแชต — ห้ามบันทึก)

### Frontend

- Next.js App Router + TypeScript + Tailwind; polling status ~1s, jobs ~5s; ไม่เพิ่ม WebSocket
- Browser เรียก `/api/*` same-origin; `next.config.ts` rewrite ไป `BACKEND_URL` (ฝั่ง server, ตั้งใน `.env.local`) — เห็น `localhost:3000/api/...` ใน DevTools เป็นเรื่องปกติ
- ถ้า `.local` resolve ไม่เสถียร ใช้ IP Pi ใน `BACKEND_URL`; แก้แล้ว restart dev / rebuild production
- Webpack + Tailwind PostCSS (Turbopack ล้มบนเครื่องนี้, D009); Node ≥ 20.9; `npm ci` ตาม lockfile
- คำเตือน hydration `data-gr-*` มาจาก extension Grammarly ไม่ใช่บั๊กแอป
- ไม่มี login/CSRF — ใช้ใน LAN ทีมเท่านั้น; ห้ามอ้างว่ามี AI/camera/CSV import พร้อมส่ง

**คำสั่งที่หน้าเว็บส่งได้ (`POST /api/control` / `/api/settings`):**

| คำสั่ง | เงื่อนไข |
|---|---|
| `resume` / `pause` | resume ต้องไม่มี readiness error / fault |
| `target` A/B/HOLD | job อยู่ `WAIT_DECISION` (bench mode) |
| `reset` | สถานะ FAULT + IR สายพานว่าง (29 พ.ย. ตัดเงื่อนไขที่ชั่งว่าง) |
| `retry_ai` | `PAUSED_AI` |
| `servo_test` (gate เท่านั้น, 0–180) | `PAUSED_OPERATOR` + ไม่มี job; fire-and-forget, ACK ≠ มุมจริง |
| `reset_node` | พัก + ไม่มี job + E18 ว่าง: ส่ง RESET ล้าง fault ที่ค้างใน ESP32 |
| `stop` | ทุกสถานะ: พักรับงาน + ส่ง DRIVE 0 เสมอ (D028) |
| `jog` (direction −1/0/1, slow) / `goto` (HOME/A/B/HOLD) | `PAUSED_OPERATOR` + ไม่มี job (D028); jog ต้องส่งซ้ำ ~150 ms ไม่งั้น ESP32 หยุดเอง |
| settings: max weight/height, `min_light_lux` (เตือนแสงน้อย), `save_angle_for`, `drive_sign` (±1), `rehome`, `zero_position` (ตั้งตำแหน่งปัจจุบันเป็น 0° + เลื่อนจุดที่จำ, ส่ง `sorter/gateway/cmd`) | ไม่มี job; ตำแหน่ง (`position_deg`) ต้องสด ≤3s + valid + ไม่ทับช่องอื่น |

### Backend

- Flask, Paho MQTT callback API v2, SQLite, InfluxDB **v2** (`influxdb:2.7` ห้ามเปลี่ยนเป็น latest/v3); รันจากราก repo `python -m backend.app` ชุดเดียว ไม่มี reloader
- `hub.py` HTTP/MQTT, `controller.py` เจ้าของ state, `store.py` persistence
- คงการตรวจ stale, Node session, อายุคำสั่ง, มุมจริง, IR ถาด และถาดว่างก่อนรับงานใหม่
- ผล AI ใช้เฉพาะ job/attempt ที่รออยู่; แยก pause กับ fault
- **Flag ทดสอบ** `BENCH_SKIP_SENSOR_CHECKS=1` ใน `backend/.env` → `checks()` เหลือเฉพาะ MQTT; ไม่ข้ามเงื่อนไข IR ถาด/น้ำหนักตอนสร้าง job; ปิดด้วย `sed -i '/^BENCH_SKIP_SENSOR_CHECKS=/d' backend/.env` แล้ว restart

### Firmware

- Libraries: HX711 (bogde), ESP32Servo (SRF05 ไม่ต้องใช้ library; Adafruit VL53L0X ไม่ต้องติดตั้งแล้ว), PubSubClient, **ArduinoJson 7**, Preferences
- `secrets.h` (copy จาก `secrets.example.h`, ignored): Wi-Fi **2.4 GHz** (iPhone hotspot เปิด Maximize Compatibility), `MQTT_HOST` = **IP Pi เป็นตัวเลข** (ไม่ใช่ `.local`, ไม่ใช่ `172.17.0.1` ของ Docker)
- Serial แสดง `WIFI CONNECTED ip=…` / `WIFI NOT CONNECTED status=…` / `MQTT CONNECTED` / `MQTT FAILED state=…`
- คง retry จำกัด, local fault เมื่อขาด lease, ไม่ delay ยาว, ไม่ขยับซ้ำเมื่อ command_id ซ้ำ
- `SERVO_TEST` ถูกปฏิเสธเมื่อมี active job หรือปล่อยกล่องแล้ว; POSITION/RELEASE ไม่ต้องให้ IR ว่าง (กล่องอยู่บนถาด) แต่ COMPLETE/RESET ต้องให้ IR ถาดว่าง

### MQTT

- Topics: `sorter/weight`, `sorter/height`, `sorter/passage` (`active.tray`), `sorter/gateway`, `sorter/vision`, `sorter/actuator`, `sorter/cmd`, `sorter/ack`, `sorter/status` — ไม่ใช้ `sorter/sensor/*`
- หลักฐาน rubric ข้อ 10: weight/HX711, height/SRF05, passage/E18 เป็นสามแหล่ง + gateway; ไม่ใช้ cmd/ack/status/vision แทน
- ใช้ `job_id`, `command_id`, `session_id`, `seq`, อายุข้อมูล; ไม่ retain คำสั่งกลไก
- Backend/Gateway QoS 1; firmware publish QoS 0 — อย่าอ้างว่าทุกเส้นทาง QoS 1
- โปรแกรมบน Pi ใช้ `127.0.0.1`; ESP32 ใช้ IP LAN ของ Pi; ไม่เปิด broker ออกอินเทอร์เน็ต; ภาพไม่ส่งผ่าน MQTT

### Database

- Influx เก็บ/query telemetry จริง; SQLite เก็บ jobs/events; `INFLUX_ENABLED=0` ใช้ bring-up ได้แต่ไม่นับผ่านเกณฑ์
- Rubric อนุญาต server/DB on-premise หรือ cloud — ปัจจุบันอยู่บน Pi
- ผลสำเร็จต้องมาจาก state machine ห้ามแก้ DB กลบ fault/timeout; แก้ schema ต้องตรวจ reader/writer/หน้าประวัติ

### API and AI

- ชื่อฟิลด์: `target_bin`, `resolved_room`, `resolved_floor`, `reason_code`; job มี `destination_sensed`
- OCR test: `POST /api/ai/test?ai=0|1[&capture=1]` body = JPEG/PNG (สูงสุด 10 MB) ใช้ทะเบียน demo และ `ai/.env` ของเครื่องที่รัน backend; แสดงชื่อ/ห้องผู้รับบนหน้าเว็บ จึงใช้ฉลากข้อมูลสมมติเท่านั้น; Next `experimental.proxyTimeout` = 120 s
- Camera: preview บน Dashboard = เฟรมเต็มย่อ ÷`CAMERA_PREVIEW_SCALE` (3 → 640×360, JPEG q70, cache 0.15 s, เลือก 1/2/5 fps บนเว็บ); OCR ใช้ `full_jpeg()` 1920×1080 ใหม่ทุกครั้ง (`/api/camera/capture`, `snapshot.jpg?full=1`)
- Vision: `POST /api/camera/capture` {job_id, vision_attempt} ใช้ได้เฉพาะ job ที่ WAIT_VISION ตรงกัน ถ่ายภาพใหม่ (ไม่ใช้ cache) เก็บ `backend/data/images/` และ header `X-Image-Path`; `GET /api/camera/job/<job_id>/<n>.jpg`; `/api/settings` รับ `mode` bench/ai (พักและไม่มี job); worker `ai/run_worker.py` ส่ง PIPELINE_ERROR เมื่อถ่าย/OCR ไม่ได้ (→ FAULT), Gemini ล่ม → SERVICE_ERROR (→ PAUSED_AI); ชื่อ/ห้องผู้รับไม่เก็บใน job (VISION_PUBLIC_FIELDS)
- Camera: `GET /api/camera/snapshot.jpg` (JPEG, 503+เหตุผลเมื่อไม่มีกล้อง), `GET /api/camera/status`; `CAMERA_ENABLED` ใน `backend/.env`; Pi ต้องมี `python3-picamera2` และ `.venv` เห็น system site-packages; ห้ามรันโปรแกรมอื่นจับกล้องพร้อม backend
- `/api/jobs?q=&page=1&page_size=20` (page_size 1–100) คืน `{items,total,page,page_size,pages}` เรียงใหม่สุดก่อน; หน้าข้อมูลแบ่งหน้าละ 10
- `GET /api/jobs/summary` คืน `{today, all}` นับตาม result (SORTED_A/B, HOLD_DELIVERED, FAULT, ABORTED, total, mock) โดย "วันนี้" = วันตามเวลาไทย; `/api/status` มี `stage {age_s, timeout_s}`, `ages_s` ต่อ topic, `skip_sensor_checks`, `worker_seen_s` (เวลาตั้งแต่ worker เรียก `/api/ai/pending` ล่าสุด)
- Routes: `/api/status`, `/api/control`, `/api/settings`, `/api/jobs`, `/api/history`, `GET /api/ai/pending`, `POST /api/ai/result` (RESOLVED/HOLD/RETRY_CAPTURE/SERVICE_ERROR/PIPELINE_ERROR ตาม `docs/ai/AI_INTERFACE_TH.md`)
- โมดูล `ai/` ของทีม AI ใช้ต่อ ไม่สร้าง pipeline ซ้ำ; AI ไม่สั่ง GPIO/MQTT มอเตอร์ตรง

### Environment Files

| ตัวอย่าง | ไฟล์จริง | อยู่ที่ |
|---|---|---|
| `backend/.env.example` | `backend/.env` (MQTT, INFLUX_*, WEB_*) | Pi |
| `backend/config.example.json` | `backend/config.json` (limits/angles เริ่ม null) | Pi |
| `gateway/.env.example` | `gateway/.env` (MQTT เท่านั้น) | Pi |
| `frontend/.env.example` | `frontend/.env.local` (`BACKEND_URL`) | คอม |
| `firmware/esp32/hub_node/secrets.example.h` | `secrets.h` | คอม → ESP32 |

ห้ามใส่ค่าปลอมใน config เพื่อข้าม readiness; ไม่อ่าน/พิมพ์ไฟล์ secret โดยไม่จำเป็น

---

## Run and Test

| เครื่อง | คำสั่ง | พอร์ต |
|---|---|---|
| Pi terminal 1 | `cd ~/mini-sorting-hub && .venv/bin/python -m backend.app` | 5000 |
| Pi terminal 2 | `cd ~/mini-sorting-hub && .venv/bin/python gateway/gateway_sensors.py` | — |
| คอม PowerShell 2 (โหมด AI, D026) | `.venv\Scripts\python.exe ai\run_worker.py --backend http://<pi-ip>:5000` | — |
| คอม PowerShell 3 (หน้า /ocr-test) | `.venv\Scripts\python.exe ai\run_test_server.py --backend http://<pi-ip>:5000` | 5100 |
| คอม PowerShell | `Set-Location …/Project/frontend; npm run dev` | 3000 |
| Pi services | Mosquitto (systemd), `mini-sort-influx` (Docker, `127.0.0.1:8086`) | 1883 / 8086 |

- บัญชี Pi: `nanont@pi-673305942(.local)`; Influx UI จากคอมต้อง tunnel: `ssh -L 8086:127.0.0.1:8086 nanont@pi-673305942.local` (รันบนคอม ไม่ใช่บน Pi)
- ส่งไฟล์ backend ที่แก้: `scp backend/app/<file>.py nanont@pi-673305942.local:~/mini-sorting-hub/backend/app/` (จากคอม) แล้ว restart backend
- ดูข้อมูลดิบ: `mosquitto_sub -h 127.0.0.1 -u hub -P '<รหัส>' -t 'sorter/#' -v` (บน Pi)
- ยังไม่มี systemd สำหรับ backend/gateway

**ตรวจ (คอม):** `.venv\Scripts\python.exe -m unittest discover -s backend/tests` และใน `frontend`: `npm run lint`, `npm run typecheck`, `npm run build`

**ผลล่าสุด 20–21 พ.ย.:** backend **33 tests ผ่าน**, frontend typecheck/lint ผ่าน; firmware **ยังไม่ compile ในเครื่องนี้** (ไม่มี arduino-cli) — ผู้ใช้ upload ผ่าน Arduino IDE ได้

**Verification rules:** ตรวจตามผลกระทบ (เอกสาร = ลิงก์/UTF-8; โค้ด = logic/regression; frontend = lint/type/build); ไม่เขียน test ที่สะท้อน implementation; ระบุวันที่/ข้อจำกัด; dev audit 7 moderate ใน lint tooling, `npm audit --omit=dev` = 0 — ไม่ force override

---

## Git and Deployment

### Git

- Remote `origin` = GitHub `NAnont27/IoT-mini-sorting-hub`; ทำงานบน `dev` (และ feature branch จาก `dev`); **ไม่แตะ `main`** จนผู้ใช้สั่ง
- ผู้ใช้ **commit/push เอง** — agent เตรียมไฟล์/คำสั่งได้ แต่ไม่ commit/push/สร้าง branch แทนเว้นแต่ถูกสั่งชัด
- ผู้ใช้ต้องการ **แยก branch** สำหรับงานแต่ละชุด เช่น `feature/d011-single-tray-ir` แล้ว merge เข้า `dev`
- ตรวจด้วย `git status`, `git diff --cached` ก่อน commit; ห้าม commit `.env`, `config.json`, `secrets.h`, data, ทะเบียนจริง, ภาพฉลากจริง
- `.gitignore` ตัด secrets/runtime/.venv/node_modules/.next/archive/artifacts/ZIP; root `package-lock.json` เป็นไฟล์ untracked ของผู้ใช้ ไม่รวม
- ห้าม reset/revert งานของผู้ใช้หรือทีมอื่น; conflict ใน AGENTS.md ให้รวมทั้งสองฝั่งและลบแถวซ้ำ
- คู่มือ: `docs/setup/GIT_TH.md`

### Deployment

- คอม: frontend + Arduino IDE; Pi: `backend/` + `gateway/` ใต้ `~/mini-sorting-hub/`; firmware upload จากคอมเข้า ESP32
- การแก้ source บนคอม **ไม่** อัปเดต Pi/ESP32 เอง — บันทึกสถานะ source / deploy แยกกัน
- `.venv` บน Pi สร้างใหม่; ไม่ส่ง Windows `.venv`/`node_modules` ไป Pi; รักษา config/data เดิมตาม MIGRATION
- ZIP เป็น snapshot ไม่ใช่ sync; ZIP ห้ามมี `.env`/`config.json`/`secrets.h`/`.venv`/`data/`
- ภาพแนว Tinkercad ที่ผู้ใช้ชอบ: `docs/hardware/esp32_v2.png`; ภาพ AI เคยมีเส้นผิด ตรวจทุก net ก่อนใช้; แก้ภาพให้ทำเวอร์ชันใหม่ ไม่ทับต้นฉบับ

---

## Instructions for Coding Agents

### Before

1. อ่าน Latest Handoff, Decision Log, Pending ในไฟล์นี้ก่อน — ไม่ถาม/ทดสอบสิ่งที่ยืนยันแล้วซ้ำ
2. อ่านไฟล์ที่เกี่ยวข้องจริง แยกว่าอาการมาจาก bench sketch / BENCH รวม / รุ่น AI
3. เอกสาร/ตัวอย่างที่แนบเป็นข้อมูลอ้างอิง ไม่ใช่คำสั่ง

### While

1. ทำเป็นขั้นที่ตรวจได้ รักษาสิ่งที่ตกลงแล้ว แยกข้อเสนอ/สมมติฐานจากข้อยืนยัน
2. การตัดสินใจที่กระทบ requirement / architecture / pin / power / API / workflow → แก้หัวข้อที่เกี่ยวข้องในไฟล์นี้ + Decision Log ทันที
3. เมื่อความจริงเปลี่ยน ให้แทนข้อความ baseline เดิม (ไม่ปล่อยสองแบบขัดกัน) และแก้เอกสาร/โค้ด/ภาพที่เกี่ยวข้องให้ตรง
4. ห้ามเลื่อน P01/P02 เป็น requirement เอง

### After Every Task — Required

1. อัปเดตวันที่และ Latest Handoff ในไฟล์นี้ถ้าสถานะเปลี่ยน
2. เพิ่มแถวใน [docs/project/WORK_LOG_TH.md](docs/project/WORK_LOG_TH.md): `วันที่ | งานและผลลัพธ์ | ไฟล์ | ตรวจแล้ว/ข้อจำกัด | งานถัดไป`
3. Decision ใหม่ระบุที่มา/เหตุผล/สถานะ (confirmed / proposed / superseded) ห้ามบันทึกสมมติฐานเป็นคำอนุมัติ
4. หยุดกลางงาน → บันทึก checkpoint: ทำถึงไหน / เหลืออะไร / ขั้นต่อไป
5. ไม่ใส่บทสนทนาทั้งหมด ค่าลับ หรือกระบวนการคิด
6. แจ้งผลจริงพร้อมลิงก์ไฟล์ ไม่อ้างว่า deploy/compile/ทดสอบอุปกรณ์หากทำแค่ source

---

## Decision Log

วันที่แถว "สรุปย้อนหลัง" คือวันจัด checkpoint

| ID | วันที่ | การตัดสินใจ | สถานะ |
|---|---|---|---|
| D001 | 16 พ.ย. (ย้อนหลัง) | BENCH: อุปกรณ์บนโต๊ะ เลือก A/B/HOLD บนเว็บ ก่อนประกอบกลไก/รวม AI | confirmed |
| D002 | 16 พ.ย. (ย้อนหลัง) | Flask/Paho/Mosquitto, Influx v2 + SQLite, polling | confirmed (frontend ส่วนเดิม superseded by D007) |
| D003 | 16 พ.ย. (ย้อนหลัง) | ไม่มี PC817 → E18 ผ่าน R 1k/10k/15k + `INPUT`; วัดแรงดันก่อนเข้า GPIO | confirmed (จำนวน 4 ชุด superseded by D011) |
| D004 | 16 พ.ย. (ย้อนหลัง) | ทะเบียนห้อง→ชั้น; กำกวม → HOLD; AI ล่ม → PAUSED_AI ค้างถาด | confirmed |
| D005 | 16 พ.ย. (ย้อนหลัง) | ไฟสถานะ + เว็บ, กล่องเล็กทีละใบ, A/B ตามกลุ่มชั้น; P01/P02 พัก | confirmed |
| D006 | 16 พ.ย. | ใช้ AGENTS.md ฉบับเดียว อัปเดตทุกครั้งที่ทำงาน/ตัดสินใจ | confirmed by user |
| D007 | 16 พ.ย. | Next.js App Router/TS/Tailwind + monorepo frontend/backend/gateway/firmware/docs | confirmed by user |
| D008 | 16 พ.ย. | เตรียม Git ในเครื่องก่อน (ต่อมาใช้ remote + branch `dev`) | confirmed by user |
| D009 | 16 พ.ย. | Webpack + Tailwind PostCSS แทน Turbopack บนเครื่องนี้ | implementation, verified build |
| D010 | 16 พ.ย. | Frontend บนคอม; backend/gateway/MQTT/DB บน Pi; `BACKEND_URL` ไป Pi | confirmed by user |
| D011 | 20 พ.ย. | **E18 ตัวเดียวที่ถาด GPIO11** ตรวจตอนวางกล่อง ไม่ต้องรู้ว่ากล่องไปช่องไหน: เริ่ม job = IR ถาด + น้ำหนักนิ่ง; ปล่อย = มุมผ่าน + กล่องยังอยู่; สำเร็จ = IR ถาดว่าง + น้ำหนัก < min; ตัด MISROUTE; E18 ยังนับ 1 ใน 5 ชนิด | confirmed by user |
| D012 | 20 พ.ย. | ปุ่มทดสอบ Servo บนเว็บ (`servo_test`) เฉพาะตอนพักและไม่มี job; ไม่ใช้แทนการยืนยันมุมด้วย AS5600 | confirmed by user (ผู้ใช้ขอและทดสอบใช้ได้) |
| D013 | 21 พ.ย. | ย้าย Work Log ไป `docs/project/WORK_LOG_TH.md`, จัด AGENTS.md ใหม่; ผู้ใช้ commit เองและใช้ branch แยกต่องาน | confirmed by user |
| D014 | 23 พ.ย. | ข้อเสนอประกอบรางเบี่ยงด้วย MG996R: รางเอียงบนฐานหมุนลูกปืน มี Servo ยึดฐานขับผ่าน horn/ก้านชัก เว้นแกนสำหรับ AS5600 และแยกฐานจาก Load cell | proposed; ผู้ใช้ทักภาพรางหมุนว่าไม่ตรงที่เข้าใจ รอยืนยันสายพาน/รางลาด + ตัวปัดก่อนเลือกแบบ |
| D015 | 23 พ.ย. | ภาพข้อเสนอใหม่หลังผู้ใช้ทักรางหมุน: โครงสายพานมอเตอร์หมุนต่อเนื่อง + MG996R แขนปัด แสดงเฉพาะโครง/ช่องปัดข้าง ไม่รวมวงจรหรือออกสามช่อง | proposed; ผู้ใช้ขอออกแบบใหม่ แต่ยังไม่ล็อกขนาด มอเตอร์ขับ ทางออก A/B/HOLD หรือการเปลี่ยน firmware |
| D016 | 23 พ.ย. | ผู้ใช้ระบุสามช่อง, motor ปัดเคลื่อนไปกับราง, ฟิวเจอร์บอร์ด, แกนไม้ และไม่ใช้น็อตโครง; แสดงภาพตีความเป็น shuttle ไม้กลม/ปลอกหลอด MG996R ขับก้านชัก และ Servo ปัดบนถาด แทนภาพ D014/D015 | confirmed ข้อกำหนดวัสดุ/สามช่อง/ปัดเคลื่อนตาม; proposed รูปแบบถาดเลื่อน บทบาท Servo สกรู horn และ geometry ต้องยืนยันก่อนประกอบ/แก้โค้ด |
| D017 | 23 พ.ย. | ผู้ใช้ถามความเป็นไปได้ของรางสายพาน; แยกสายพานพากล่องกับสายพานดึงถาดเคลื่อนพร้อมตัวปัด และชี้ข้อจำกัด MG996R positional เดิม/ชุดขับหมุนต่อเนื่อง | exploring; ยังไม่เลือกแบบ มอเตอร์ใหม่ ขนาด หรือเปลี่ยนข้อกำหนด/โค้ด ถามแบบกดตอบเพื่อแยกความหมาย |
| D018 | 23 พ.ย. | ผู้ใช้เลือกสายพานพากล่องและเสนอขับไป–กลับด้วย MG996R ภายใน 180°; แก้ D017 ว่าไม่ต้องหมุนต่อเนื่องเสมอ คำนวณระยะจากขนาดลูกกลิ้ง/มุมจริง | confirmed ความหมายสายพาน; proposed ชุดขับระยะจำกัด ยังไม่เลือกขนาด/อัตราทด/ชุดปัดหรือพิสูจน์โหลด ไม่แก้ runtime |
| D019 | 23 พ.ย. | ผู้ใช้ขอภาพรางสายพาน D018: ภาพใหม่สามช่อง/future-board/แกนไม้ MG996R ขับลูกกลิ้งตรง และเสนอ carriage ตัวปัดจับขอบสายพานช่วงบนให้เลื่อนตามโดยไม่เพิ่มมอเตอร์ | proposed layout/coupling; ตรวจภาพและแก้แนวต่อเพลาแล้ว แต่ไม่ใช่ CAD/แบบผลิต/ผลพิสูจน์ระยะและโหลด ไม่เปลี่ยน runtime |
| D020 | 23 พ.ย. | ผู้ใช้ขอรวม Load cell และไม่เอาลูกกลิ้ง/พูลเลย์; agent ตีความคำตอบกดตอบเป็นถาดเลื่อนและทำภาพ แต่ผู้ใช้ย้ำว่าเป็นรางและปฏิเสธถาดเลื่อนบนแกนไม้ | confirmed ปฏิเสธถาดเลื่อน/คงเซนเซอร์น้ำหนัก; รูปแบบรางและการเคลื่อนยังไม่ล็อก ถามแยกสามทางก่อนวาดใหม่ ภาพที่ไม่ตรงไม่ใช้เป็น asset ปัจจุบัน |
| D021 | 23 พ.ย. | ผู้ใช้ยืนยันสายพานพากล่องไปสามช่อง ไม่จำเป็นต้องมีราง; สร้างภาพเพลาขับซ่อนปลายพร้อม Load cell+HX711 รองชุดสายพาน และช่องรับแยกฐาน | confirmed สายพาน/สามช่อง/คงน้ำหนัก; proposed วิธีชั่งทั้งชุดและกลไก ภาพไม่ใช่ผลคำนวณพิกัด/ระยะ 180°/ข้อต่อ ไม่เปลี่ยน runtime |
| D022 | 23 พ.ย. | ผู้ใช้ตอบรับภาพ D021 และขอเขียน MD; จัดทำแบบสายพานพร้อมชุดชั่ง รวมกลไก โฟลว์ที่ตั้งใจ วิธีชั่ง ข้อจำกัดระยะ 180° งานปรับโค้ด และขั้นทดลอง | confirmed เลือกแนวทางภาพ v2; รายละเอียดมิติ/พิกัด/ข้อต่อ/ตัวปัดยังต้องทดลอง เอกสารเท่านั้น ไม่เปลี่ยน runtime |
| D023 | 24 พ.ย. | (superseded by D024) ผู้ใช้ขอย้าย I2C ของ VL53L0X จาก GPIO8/9 ไป **GPIO12 (SDA) / GPIO13 (SCL)** หลัง ToF init fail เมื่อเปิด Adapter; ขาว่างจาก D011 ไม่ใช่ strapping; ผลทดสอบชี้ว่าสาเหตุน่าจะเป็นไฟ/GND ฝั่ง Adapter การย้ายขาอาจไม่แก้ | confirmed by user |
| D024 | 24 พ.ย. | ผู้ใช้เลือก**เปลี่ยน VL53L0X เป็น HY-SRF05** และให้แก้ทุกอย่างที่เกี่ยวข้อง หลัง ToF init fail เมื่อเปิด Adapter; TRIG GPIO12, ECHO GPIO13 ผ่าน 10k/15k (ECHO 5V), VCC Adapter 5V; MQTT `sorter/height` คงฟิลด์เดิม; แทน D023 | confirmed by user |
| D025 | 25 พ.ย. | ผู้ใช้เลือก **PaddleOCR** เป็นตัว OCR (เทียบ Tesseract/RapidOCR/EasyOCR/Gemini vision/Cloud Vision แล้ว) ใช้ OpenCV preprocess + PaddleOCR `lang=th` → ข้อความ → `process_ocr_text()` เดิม; Gemini ยังรับเฉพาะข้อความ ไม่อ่านภาพเอง (คงขั้น OCR แยกตาม Metric 7.1) | confirmed by user; ยังไม่ติดตั้ง/วัดผลบน Pi |
| D027 | 26 พ.ย. | ผู้ใช้เลือก**แยกสถานีชั่งน้ำหนัก**เป็นฐานต่างหาก ชั่งเสร็จคนยกไปวางบนสายพานเอง; E18 อยู่ที่จุดวางบนสายพาน (ย้ายออกมาเฉพาะที่ชั่ง); ทำทีละกล่อง; AS5600 จำมุม 4 ระดับ HOME/A/B/HOLD; คง AS5600 (ไม่เปลี่ยนเป็น MPU6050) | confirmed by user; source แก้แล้ว ยังไม่ทดสอบบนอุปกรณ์ |
| D028 | 27 พ.ย. | ผู้ใช้เปลี่ยนมอเตอร์สายพานเป็น **MG996R 360° (continuous)** เพราะ 180° พาสายพานได้สั้น; เลือกหยุดด้วย **AS5600 ปิดลูป** (backend), เพลาแม่เหล็กหมุน **เกิน 1 รอบ** (นับรอบสะสมที่ gateway), ปุ่มเว็บแบบ **กดค้าง=หมุน ปล่อย=หยุด** + ปุ่มจำตำแหน่ง; flow D027 เหมือนเดิม | confirmed by user; source แก้แล้ว ยังไม่ทดสอบบนอุปกรณ์ |
| D029 | 28 พ.ย. | ผู้ใช้เปลี่ยน flow ให้**วัดความสูง แสง และถ่าย OCR ตอนกล่องอยู่บนที่ชั่ง**: E18 คงที่สายพาน; ยกไปสายพาน**หลังได้ช่อง**; แสงน้อย**เตือนอย่างเดียว**; บันทึกความสูง/แสง**ตอนเริ่ม job** | confirmed by user; source แก้แล้ว ยังไม่ทดสอบบนอุปกรณ์ |
| D030 | 28 พ.ย. | ผู้ใช้ขอย้ายขาไม่ให้สายเบียดกัน: SRF05 TRIG **GPIO21** (ตอนแรก 10 แล้วผู้ใช้เปลี่ยน) / ECHO **GPIO18** (ผ่าน 10k/15k), ปุ่มพักย้ายไป **GPIO12**; GPIO13 ว่าง; แทนขาใน D024 | superseded by D031 |
| D031 | 28 พ.ย. | ผู้ใช้รายงานว่าขา 21/18 ค่าไม่ตรง ติด ๆ ดับ ขอกลับไปใช้ 12/13: SRF05 TRIG 12 / ECHO 13, ปุ่มพัก 10 ตาม D024; แทน D030 | confirmed by user; ยังไม่ upload |
| D032 | 29 พ.ย. | ผู้ใช้ให้ออกแบบเว็บใหม่ผ่านการสัมภาษณ์: แยก 4 หน้า (คัดแยก/ตั้งค่า/ข้อมูล/OCR), หน้าคัดแยกเน้นคำสั่งถัดไป, sensor+readiness ไปหน้าตั้งค่า (เหลือแถบเตือนในหน้าคัดแยก), ตั้งค่าเป็น checklist, หน้าข้อมูลมียอดวันนี้+ทั้งหมด (ต้องมี `/api/jobs/summary`), สไตล์สว่าง teal + สีประจำช่อง ตามระบบ dark mode, ข้อความไทยมีโค้ดเล็กกำกับ; แบบป้ายพัสดุ + Apple HIG spec; ต่อมาเปลี่ยนเป็น layout แถบเมนูซ้ายตามภาพอ้างอิง เปิดมาโทนสว่าง | confirmed by user (สั่งลงมือ 29 พ.ย.); source ทำแล้ว ยังไม่ทดสอบกับเครื่องจริง |
| D026 | 25 พ.ย. | ผู้ใช้เลือก**รัน OCR/AI บนคอม** หลัง paddlepaddle segfault บน Pi 5: vision worker (`ai/run_worker.py --backend http://<pi>:5000`) และ service หน้าทดสอบ (`ai/run_test_server.py`, :5100; Next rewrite `/api/ai/test` → `AI_SERVICE_URL`) รันบนคอม; Pi ยังถือกล้อง/controller/MQTT/DB; ภาพส่งผ่าน HTTP ใน LAN | confirmed by user; คอมต้องเปิดตลอดระหว่างโหมด AI |

เปลี่ยนคำตัดสินให้เพิ่มแถวใหม่ระบุว่าแทน ID ใด ไม่ลบแถวเดิม

---

## Pending Decisions and Roadmap

| ID | เรื่อง | การจัดการ |
|---|---|---|
| P01 | วิธีปิดเคส HOLD | ผู้ใช้ขอพัก ไม่ถามซ้ำ |
| P02 | ตรวจ `tracking_id` ซ้ำข้าม job | ผู้ใช้ขอพัก (ไม่เกี่ยวกับกันคำสั่ง MQTT ซ้ำ) |
| P03 | ขนาด/น้ำหนักกล่อง, ระยะจุดรับ–สามช่อง และช่วงขับสายพานจริงตาม D022 | วัดกล่องจริง 3 ขนาดและระยะสามช่องก่อนเลือกเพลา/อัตราทด ไม่ใช้มิติก้านชัก D016 ที่ผู้ใช้ปฏิเสธ |
| P04 | ToF: ย้ายไป Pololu หรือเปลี่ยนโมดูล | closed — เปลี่ยนเป็น SRF05 ตาม D024 |
| P05 | D022: มิติ/ระยะสายพาน 180°/ข้อต่อเพลา/ชุดปัด และพิกัด Load cell รองทั้งชุด | เลือกสายพานพากล่องแล้ว; วัดระยะ/น้ำหนักโครงจริง ตรวจสเปกเซนเซอร์ และทดลอง coupling ก่อนล็อกแบบหรือแก้ runtime |

**Roadmap (แผน ไม่ใช่ความคืบหน้า):**

| ช่วง | งาน |
|---|---|
| ถึง ~25 พ.ย. | E18, SRF05, HX711, AS5600 → ลบ flag → BENCH ครบ flow (คู่มือขั้น 16) |
| คู่ขนาน | ทีม AI: กล้อง → OCR → Gemini → `/api/ai/result` |
| ~26 พ.ย.–2 ธ.ค. | รวม AI เข้า flow จริง, ประกอบกลไก, วัด FPS/Accuracy |
| 3–7 ธ.ค. | เก็บหลักฐาน MQTT/Influx/Dashboard, slides, video |
| **9 ธ.ค. 09:00** | ส่ง slides + video ใน myCourseVille |

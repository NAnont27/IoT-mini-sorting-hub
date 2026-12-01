# Mini Sorting Hub

โปรเจกต์ IoT Systems and Digital Solutions สำหรับคัดพัสดุขาเข้าหอพัก ทีม 6 คน แบ่ง AI 3 คน และ HW/System 3 คน

**สถานะ: BENCH v2 + โหมด AI ใน source** — โหมด BENCH เลือก A/B/HOLD บนเว็บ; โหมด AI (25 พ.ย.) ใช้กล้องบน Pi → PaddleOCR + Gemini บน**คอม** (D026) → ช่อง ทดสอบในเครื่องผ่านแล้ว แต่ยังไม่ยืนยันกับกล้อง/ESP32/กลไกจริงครบวงจร

## โครงสร้าง

```text
Project/
├── frontend/          # Next.js App Router + TypeScript + Tailwind
│   └── src/           # app, components, features/{operate,setup,data,ocr-test}, lib, types
├── backend/           # Flask API, controller, SQLite/InfluxDB
│   ├── app/
│   └── tests/
├── gateway/           # Pi อ่าน BH1750/AS5600 + standalone tests
├── ai/                # ทีม AI: OCR (PaddleOCR), Gemini extraction, resolver, vision worker (รันบนคอม)
├── firmware/          # ESP32-S3: โปรแกรมรวมและทดสอบแยกชิ้น
│   ├── esp32/hub_node/
│   └── bench/
├── docs/              # project, setup, ai, hardware, testing, references
├── archive/           # ของเดิมเก็บไว้ในเครื่อง ไม่เข้า Git
├── artifacts/         # ZIP เก่า/ไฟล์ส่งมอบ ไม่เข้า Git
├── AGENTS.md          # บริบท สถานะ การตัดสินใจ และบันทึกงาน
├── .gitignore
└── .gitattributes
```

## เริ่มอ่าน

- [แบบสายพานพร้อมชุดชั่งที่เลือก — 23 พ.ย.](docs/hardware/CONVEYOR_MECHANICAL_DESIGN_TH.md) (แนวคิดกลไกใหม่; โค้ด BENCH ยังต้องปรับ)
- [ขอบเขตและ Criteria](docs/project/PROJECT_BRIEF_TH.md)
- [คู่มือต่อสายและติดตั้งบน Pi](docs/setup/BENCH_SETUP_TH.md)
- [ย้ายจากโครง bench_hub เดิม](docs/setup/MIGRATION_TH.md)
- [ผังวงจรปัจจุบัน](docs/hardware/wiring_v2/README_TH.md)
- [จุดเชื่อมทีม AI](docs/ai/AI_INTERFACE_TH.md)
- [ผลตรวจและข้อจำกัด](docs/testing/VALIDATION_TH.md)
- [ตรวจครบทุกข้อของ Metric และ MQTT](docs/testing/METRIC_AUDIT_TH.md)
- [คู่มือ Git สำหรับทีม](docs/setup/GIT_TH.md)

## รันตามแบบที่เลือก — คอม + Pi

| เครื่อง | ส่วนที่รัน |
|---|---|
| คอม Windows | frontend: Next.js / Node.js / npm; OCR/AI: `ai/run_worker.py` (โหมด AI) และ `ai/run_test_server.py` (หน้า /ocr-test) — D026 |
| Raspberry Pi | backend, gateway, Mosquitto, InfluxDB, SQLite และกล้อง (Picamera2) — ไม่รัน PaddleOCR เพราะ segfault บน Pi 5 |
| ESP32 | firmware ที่ Upload จากคอม |

Pi รับ source backend/ และ gateway/ ใต้ ~/mini-sorting-hub/; ไม่ต้องส่ง frontend/node_modules/.next ไป Pi อ่าน [คู่มือ Pi](docs/setup/BENCH_SETUP_TH.md)

บน Pi เปิด SSH สอง terminal จากราก repo:

```bash
cd ~/mini-sorting-hub
.venv/bin/python -m backend.app
```

```bash
cd ~/mini-sorting-hub
.venv/bin/python gateway/gateway_sensors.py
```

บนคอม เปิด PowerShell:

```powershell
Set-Location C:/Users/nanon/Desktop/CU/IoT/Project/frontend
npm ci
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
npm run dev
```

ตั้ง frontend/.env.local ให้ BACKEND_URL=http://pi-673305942.local:5000 หาก .local ไม่ resolve ให้ใช้ IP LAN จริงของ Pi แล้ว restart dev; production ต้อง build ใหม่เมื่อเปลี่ยน target

โหมด AI และหน้าทดสอบ OCR (D026) — PowerShell บนคอมที่ราก Project ต้องมี `ai/.env` (Gemini key/model):

```powershell
.venv\Scripts\python.exe -m pip install paddlepaddle paddleocr opencv-python-headless google-genai
.venv\Scripts\python.exe ai\run_test_server.py --backend http://<IP Pi>:5000
.venv\Scripts\python.exe ai\run_worker.py --backend http://<IP Pi>:5000
```

`run_test_server.py` ให้บริการ `/api/ai/test` ที่พอร์ต 5100 (Next.js ส่งต่อให้ตาม `AI_SERVICE_URL`); `run_worker.py` ใช้เมื่อสลับเป็นโหมด AI ที่หน้าเว็บ → ตั้งค่า ดู [โมดูล AI](ai/README.md) และ [จุดเชื่อม AI](docs/ai/AI_INTERFACE_TH.md)

เปิด http://localhost:3000 บนคอม (หน้าทดสอบ OCR: /ocr-test) Browser ส่ง /api ผ่าน Next.js proxy ไป Flask บน Pi :5000; Pi ไม่ต้องมี Node.js หรือ Next.js ทั้งสองเครื่องต้องอยู่เครือข่ายที่ติดต่อกันได้

## ตรวจงาน

สำหรับผู้พัฒนาที่จะรัน Python tests บนคอม ให้สร้าง .venv และติดตั้ง backend/requirements.txt ก่อน (ไม่ต้องเปิด backend บนคอม):

```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
.venv\Scripts\python.exe -m unittest discover -s backend/tests -v
```

ใน frontend:

```powershell
npm run lint
npm run typecheck
npm run build
```

บน Pi ใช้ `.venv/bin/python` แทน `.venv\Scripts\python.exe` และดูคำสั่งติดตั้ง Mosquitto/Influx ในคู่มือ ไม่สั่ง Servo หรือ GPIO จากหน้า Next.js โดยตรง

## Git

Remote `origin` อยู่บน GitHub ทำงานบน branch `dev` และแยก feature branch ต่องานแล้ว merge เข้า `dev` ดู [คู่มือ Git](docs/setup/GIT_TH.md)

`.env`, `config.json`, `secrets.h`, ข้อมูลจริง, virtual environments, node_modules, build output และ ZIP ไม่เข้า Git ส่วนไฟล์ example, source และ `frontend/package-lock.json` ต้องเก็บใน Git

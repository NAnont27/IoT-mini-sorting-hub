// Thai copy for controller states, faults, results and readiness errors (D032 UI).
// The raw codes stay visible in small type / tooltips for debugging and the report.
import type { HubSnapshot, Job, TargetBin } from "@/types/hub";

export const BINS: { id: TargetBin; name: string }[] = [
  { id: "A", name: "ชั้นล่าง" },
  { id: "B", name: "ชั้นบน" },
  { id: "HOLD", name: "รอตรวจ" },
];

export const binName = (bin?: string | null) => BINS.find((b) => b.id === bin)?.name ?? "";

export const STEPS = ["ชั่ง", "ตัดสินช่อง", "ยกไปสายพาน", "สายพาน", "ปัด", "กลับ HOME"] as const;

const STEP_OF_STATE: Record<string, number> = {
  WAIT_DECISION: 1, WAIT_VISION: 1, PAUSED_AI: 1, WAIT_TRANSFER: 2, POSITION: 3,
  RELEASE: 4, VERIFY_EXIT: 4, CLOSING: 5, RETURN: 5, RESETTING: 5,
};

const STEP_OF_FAULT: Record<string, number> = {
  PARCEL_REMOVED_BEFORE_DECISION: 1, TRANSFER_TIMEOUT: 2, ANGLE_TIMEOUT: 3, DRIVE_WRONG_DIRECTION: 3,
  PASSAGE_OR_CLEAR_TIMEOUT: 4, RETURN_ANGLE_TIMEOUT: 5,
};

export const FAULTS: Record<string, { title: string; hint: string }> = {
  TRANSFER_TIMEOUT: { title: "ยกกล่องไปสายพานไม่ทันเวลา", hint: "หลังได้ช่องแล้ว ยกกล่องไปวางบนสายพานภายในเวลาที่นับถอยหลัง" },
  PARCEL_REMOVED_BEFORE_DECISION: { title: "ยกกล่องออกจากที่ชั่งก่อนได้ช่อง", hint: "วางกล่องไว้บนที่ชั่งจนกรอบรหัสช่องขึ้นสี" },
  ANGLE_TIMEOUT: { title: "สายพานไปไม่ถึงตำแหน่ง", hint: "ตรวจแม่เหล็ก AS5600 และของที่ขวางสายพาน" },
  RETURN_ANGLE_TIMEOUT: { title: "สายพานกลับ HOME ไม่ถึง", hint: "ตรวจแม่เหล็ก AS5600 และตำแหน่ง HOME ที่จำไว้" },
  DRIVE_WRONG_DIRECTION: { title: "สายพานหมุนผิดทาง", hint: "ไปที่ ตั้งค่า › สายพาน แล้วกด สลับทิศ" },
  PASSAGE_OR_CLEAR_TIMEOUT: { title: "กล่องไม่พ้นสายพานหลังปัด", hint: "ดูว่ากล่องติดตัวปัดหรือขอบช่อง" },
  COMMAND_TIMEOUT: { title: "ESP32 ไม่ตอบคำสั่ง", hint: "ตรวจไฟ USB และ Wi-Fi ของ ESP32" },
  NODE_REBOOT: { title: "ESP32 รีสตาร์ตระหว่างงาน", hint: "ตรวจไฟ USB และไฟ Adapter ตอนมอเตอร์หมุน" },
  PIPELINE_ERROR: { title: "ถ่ายภาพหรืออ่านฉลากไม่สำเร็จ", hint: "ตรวจกล้องบน Pi และ vision worker บนคอม" },
};

export function faultInfo(reason?: string | null) {
  const code = (reason ?? "").split(":")[0];
  if (FAULTS[code]) return FAULTS[code];
  if (code === "READINESS_LOST") return { title: "เซนเซอร์หลุดระหว่างงาน", hint: (reason ?? "").replace("READINESS_LOST:", "").trim() };
  return { title: "ระบบขัดข้อง", hint: reason ?? "" };
}

export const RESULTS: Record<string, string> = {
  SORTED_A: "คัดเข้า A", SORTED_B: "คัดเข้า B", HOLD_DELIVERED: "ส่งเข้า HOLD", FAULT: "ขัดข้อง", ABORTED: "ยกเลิก",
};

const REASONS: Record<string, string> = {
  BENCH_PASSAGE_SIMULATED: "เลือกช่องบนเว็บ", AI_WITH_PASSAGE_SIMULATED: "AI เลือกช่อง",
  MANUAL_BENCH_SELECTION: "เลือกช่องบนเว็บ", OPERATOR_CLEARED: "เคลียร์โดยผู้ควบคุม",
  CAPTURE_RETRIES_EXHAUSTED: "ถ่ายซ้ำครบแล้วยังอ่านไม่ได้", AI_RESULT_TIMEOUT: "AI ไม่ตอบในเวลา",
  HOLD_ROOM_NOT_IN_REGISTRY: "ไม่พบห้องในทะเบียน", HOLD_NAME_AMBIGUOUS: "ชื่อซ้ำ ต้องตรวจ",
  HOLD_NO_RESOLVABLE_FLOOR: "หาชั้นไม่ได้", HOLD_CONFLICT_ROOM_NAME: "ห้องกับชื่อไม่ตรงกัน",
  HOLD_CONFLICT_FLOOR: "ข้อมูลชั้นขัดกัน", HOLD_FLOOR_NOT_IN_VALID_FLOORS: "ชั้นไม่มีในอาคาร",
  RESOLVED_ROOM_AND_NAME: "ตรงทั้งห้องและชื่อ", RESOLVED_ROOM: "ตรงตามห้อง", RESOLVED_NAME: "ตรงตามชื่อ",
  RESOLVED_FLOOR_TEXT: "อ่านชั้นจากฉลาก",
};

export function reasonText(reason?: string | null) {
  if (!reason) return "—";
  const code = reason.split(":")[0];
  return REASONS[code] ?? FAULTS[code]?.title ?? (code === "READINESS_LOST" ? "เซนเซอร์หลุดระหว่างงาน" : reason);
}

/** Readiness error (English, from controller.checks) → Thai text and the setup section that fixes it. */
export function readinessText(error: string): { text: string; section: string } {
  const rules: [RegExp, string, string][] = [
    [/MQTT disconnected/, "Backend ไม่ได้ต่อ MQTT broker", "sensors"],
    [/sorter\/weight stale/, "ไม่ได้รับค่าน้ำหนักจาก ESP32", "sensors"],
    [/sorter\/height stale/, "ไม่ได้รับค่าความสูงจาก ESP32", "sensors"],
    [/sorter\/passage stale/, "ไม่ได้รับค่า IR สายพานจาก ESP32", "sensors"],
    [/Pi sensors stale/, "ไม่ได้รับค่าจาก gateway บน Pi", "sensors"],
    [/HX711/, "ที่ชั่งยังไม่พร้อมหรือยังไม่สอบเทียบ", "sensors"],
    [/Node fault/, "ESP32 อยู่ในสถานะ fault เคลียร์สายพานแล้วกดเคลียร์", "sensors"],
    [/Height sensor/, "เซนเซอร์ความสูงไม่มีค่า หรือยังไม่ตั้งระยะที่ชั่งว่าง (H)", "sensors"],
    [/AS5600 angle/, "AS5600 ไม่เห็นแม่เหล็ก", "sensors"],
    [/BH1750/, "เซนเซอร์แสง BH1750 ไม่ตอบ", "sensors"],
    [/weight\/height limits/, "ยังไม่ได้ตั้งขีดจำกัดน้ำหนักและความสูง", "limits"],
    [/Weight exceeds/, "กล่องบนที่ชั่งหนักเกินขีดจำกัด", "limits"],
    [/Height exceeds/, "กล่องบนที่ชั่งสูงเกินขีดจำกัด", "limits"],
    [/position_deg/, "gateway บน Pi เป็นรุ่นเก่า ยังไม่นับรอบ", "sensors"],
    [/turn count lost/, "gateway รีสตาร์ต นับรอบหาย หมุนกลับ HOME แล้วกด Re-home", "belt"],
    [/Save measured angle/, "ยังจำตำแหน่งสายพานไม่ครบ 4 จุด", "belt"],
  ];
  for (const [pattern, text, section] of rules) if (pattern.test(error)) return { text, section };
  return { text: error, section: "sensors" };
}

export interface Instruction { title: string; sub: string; step: number; failedStep?: number; tone: "idle" | "bin" | "warn" | "danger" }

export function instructionFor(snapshot: HubSnapshot | null, connected: boolean): Instruction {
  if (!snapshot || !connected) return { title: "กำลังเชื่อมต่อเครื่อง", sub: "รอข้อมูลจาก backend บน Pi", step: -1, tone: "idle" };
  const job = snapshot.job;
  const state = snapshot.state;
  const remaining = remainingSeconds(snapshot);
  const bin = job?.target_bin;
  if (state === "FAULT") {
    const info = faultInfo(job?.reason);
    return { title: info.title, sub: "เครื่องหยุดรับกล่องแล้ว ทำตามรายการด้านล่างก่อนกดเคลียร์", step: -1, failedStep: STEP_OF_FAULT[(job?.reason ?? "").split(":")[0]] ?? -1, tone: "danger" };
  }
  if (state === "PAUSED_AI") return { title: "AI ไม่ตอบ", sub: "ตรวจว่า vision worker บนคอมยังรันอยู่ แล้วกด ลอง AI ใหม่ วางกล่องไว้บนที่ชั่ง", step: 1, tone: "warn" };
  if (!job) {
    if (snapshot.paused) return { title: "เครื่องพักอยู่", sub: "กด เริ่มรับกล่อง เมื่อพร้อม", step: -1, tone: "idle" };
    if (state === "BLOCKED") return { title: "เครื่องยังไม่พร้อม", sub: "แก้รายการด้านบนก่อน แล้วระบบจะเริ่มรับกล่องเอง", step: -1, tone: "warn" };
    return { title: "วางกล่องบนที่ชั่ง", sub: "ทีละกล่อง ฉลากหงายขึ้น ระบบจะชั่ง วัดความสูง และถ่ายฉลากให้เอง", step: 0, tone: "idle" };
  }
  switch (job.state) {
    case "WAIT_VISION": return { title: "กำลังอ่านฉลาก", sub: "วางกล่องไว้บนที่ชั่งจนกว่าจะได้ช่อง", step: 1, tone: "idle" };
    case "WAIT_DECISION": return { title: "เลือกช่องให้กล่องนี้", sub: "แตะ A, B หรือ HOLD ด้านล่าง กล่องยังอยู่บนที่ชั่ง", step: 1, tone: "idle" };
    case "WAIT_TRANSFER": return { title: "ยกกล่องไปวางบนสายพาน", sub: `วางที่จุดวางให้ E18 เห็น${remaining !== null ? ` เหลือ ${remaining} วินาที` : ""}`, step: 2, tone: "bin" };
    case "POSITION": return { title: `สายพานกำลังพาไปช่อง ${bin ?? ""}`, sub: "ไม่ต้องทำอะไร วางกล่องใบถัดไปบนที่ชั่งได้", step: 3, tone: "bin" };
    case "RELEASE": case "VERIFY_EXIT": return { title: "กำลังปัดกล่องลงช่อง", sub: "รอให้กล่องพ้นสายพาน", step: 4, tone: "bin" };
    case "CLOSING": case "RETURN": return { title: "สายพานกำลังกลับ HOME", sub: "เก็บตัวปัดและพาสายพานกลับจุดวาง", step: 5, tone: "bin" };
    default: return { title: job.state, sub: "", step: STEP_OF_STATE[job.state] ?? -1, tone: "idle" };
  }
}

export function remainingSeconds(snapshot: HubSnapshot | null) {
  const stage = snapshot?.stage;
  if (!stage || typeof stage.timeout_s !== "number") return null;
  return Math.max(0, Math.ceil(stage.timeout_s - stage.age_s));
}

export function jobBin(job: Job | null | undefined): TargetBin | null {
  const bin = job?.target_bin;
  return bin === "A" || bin === "B" || bin === "HOLD" ? bin : null;
}

export function num(value: unknown, digits = 1) {
  return typeof value === "number" && Number.isFinite(value) ? value.toFixed(digits) : "—";
}

/** Live scale reading for display only (raw value is still stored as-is).
 *  |w| <= 2 g → noise, shown as 0.0; small negative → zero drift note; below −min → re-tare. */
export const WEIGHT_NOISE_G = 2;
export function weightDisplay(weight: unknown, minWeight = 20): { text: string; tone: "ok" | "warn" | "bad"; note?: string } {
  if (typeof weight !== "number" || !Number.isFinite(weight)) return { text: "—", tone: "bad" };
  if (Math.abs(weight) <= WEIGHT_NOISE_G) return { text: "0.0", tone: "ok" };
  if (weight >= 0) return { text: weight.toFixed(1), tone: "ok" };
  if (weight > -minWeight) return { text: weight.toFixed(1), tone: "warn", note: "จุดศูนย์เลื่อนเล็กน้อย" };
  return { text: weight.toFixed(1), tone: "bad", note: "จุดศูนย์เลื่อน เอาของออกแล้วพิมพ์ T ใน Serial" };
}

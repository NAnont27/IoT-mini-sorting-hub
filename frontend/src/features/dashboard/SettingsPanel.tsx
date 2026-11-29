"use client";

import { useState } from "react";
import type { AnglePoint, HubSnapshot } from "@/types/hub";

interface Props {
  snapshot: HubSnapshot | null;
  disabled: boolean;
  onSave: (settings: Record<string, unknown>) => Promise<void>;
}

export function SettingsPanel({ snapshot, disabled, onSave }: Props) {
  const [weight, setWeight] = useState("");
  const [height, setHeight] = useState("");
  const [lux, setLux] = useState("");
  const blocked = disabled || !snapshot?.paused || Boolean(snapshot?.job);
  const hasLimitChange = Boolean(weight.trim() || height.trim() || lux.trim());
  return <section className="panel">
    <div className="section-heading"><div><p className="eyebrow">CALIBRATION</p><h2>ตั้งต้นก่อนเริ่ม</h2></div><span className="summary-chip needs-attention">ต้องพักเครื่อง</span></div>
    <p className="muted">ต้องพักรับงานและไม่มีงานค้าง กำหนดจากชุดทดลองที่วัดจริง</p>
    <form className="actions" onSubmit={(e) => {
      e.preventDefault();
      const settings: Record<string, number> = {};
      if (weight.trim()) settings.max_weight_g = Number(weight);
      if (height.trim()) settings.max_height_mm = Number(height);
      if (lux.trim()) settings.min_light_lux = Number(lux);
      void onSave(settings);
    }}>
      <label>น้ำหนักสูงสุด (g)<input type="number" min="1" step="any" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder={String(snapshot?.config.max_weight_g ?? "ยังไม่ตั้ง")} disabled={blocked} /></label>
      <label>ความสูงสูงสุด (mm)<input type="number" min="1" step="any" value={height} onChange={(e) => setHeight(e.target.value)} placeholder={String(snapshot?.config.max_height_mm ?? "ยังไม่ตั้ง")} disabled={blocked} /></label>
      <label>แสงต่ำสุดก่อนเตือน (lux)<input type="number" min="1" step="any" value={lux} onChange={(e) => setLux(e.target.value)} placeholder={String(snapshot?.config.min_light_lux ?? "ไม่เตือน")} disabled={blocked} /></label>
      <button type="submit" disabled={blocked || !hasLimitChange}>บันทึกขีดจำกัด</button>
    </form>
    <p>โหมดคัดแยก: BENCH = คนกดเลือกช่องบนเว็บ, AI = กล้อง → OCR → Gemini เลือกช่อง (ต้องรัน vision worker บนคอม)</p>
    <div className="actions">{(["bench", "ai"] as const).map((mode) => <button key={mode} disabled={blocked || snapshot?.config.mode === mode} onClick={() => void onSave({ mode })}>{snapshot?.config.mode === mode ? `ใช้อยู่: ${mode.toUpperCase()}` : `เปลี่ยนเป็น ${mode.toUpperCase()}`}</button>)}</div>
    <p>จำตำแหน่ง HOME/A/B/HOLD ได้ที่ส่วน &quot;ทดสอบสายพาน / ตัวปัด&quot; (หมุนซ้าย/ขวา แล้วกดจำ) · บันทึกแล้ว: {(["HOME", "A", "B", "HOLD"] as AnglePoint[]).map((point) => `${point} ${snapshot?.config.target_angles_deg?.[point] != null ? snapshot.config.target_angles_deg[point]?.toFixed(1) + "°" : "—"}`).join(" · ")}</p>
    <details className="technical-details"><summary>ดูค่าตั้งทั้งหมด</summary><pre>{JSON.stringify(snapshot?.config ?? {}, null, 2)}</pre></details>
  </section>;
}

"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api/client";
import type { AnglePoint, HubSnapshot } from "@/types/hub";

// D028: the conveyor is an MG996R 360-degree servo. Hold ◀/▶ to jog (resent every 150 ms; the
// ESP32 stops by itself ~0.4 s after the last command), then "จำตำแหน่ง" stores the AS5600
// multi-turn position for HOME/A/B/HOLD. "ไปที่" drives there in closed loop to check it.
const POINTS: AnglePoint[] = ["HOME", "A", "B", "HOLD"];
const JOG_REPEAT_MS = 150;
const HOLD_STYLE = { touchAction: "none", userSelect: "none", minWidth: 120 } as const;

type Act = (path: string, body: Record<string, unknown>) => Promise<void> | void;

export function ServoTestPanel({ snapshot, enabled, onAct }: { snapshot: HubSnapshot | null; enabled: boolean; onAct: Act }) {
  const [jogError, setJogError] = useState("");
  const [slow, setSlow] = useState(false);
  const [jogging, setJogging] = useState<-1 | 1 | null>(null);
  const timer = useRef<number | null>(null);

  const gateway = snapshot?.latest["sorter/gateway"];
  const position = typeof gateway?.position_deg === "number" ? gateway.position_deg : null;
  const saved = snapshot?.config.target_angles_deg ?? {};
  const drive = snapshot?.drive;
  const sign = snapshot?.config.drive_sign === -1 ? -1 : 1;

  async function jog(direction: -1 | 0 | 1) {
    try {
      await api("/api/control", { action: "jog", direction, slow });
      setJogError("");
    } catch (error) {
      setJogError(error instanceof Error ? error.message : "สั่งหมุนไม่สำเร็จ");
      stop();
    }
  }

  function start(direction: -1 | 1) {
    if (!enabled || timer.current !== null) return;
    setJogging(direction);
    void jog(direction);
    timer.current = window.setInterval(() => void jog(direction), JOG_REPEAT_MS);
  }

  function stop() {
    if (timer.current === null) return;
    window.clearInterval(timer.current);
    timer.current = null;
    setJogging(null);
    void jog(0);
  }

  // STOP works in every state (even when jog is disabled): pauses intake and sends speed 0.
  async function emergencyStop() {
    if (timer.current !== null) { window.clearInterval(timer.current); timer.current = null; }
    setJogging(null);
    try {
      await api("/api/control", { action: "stop" });
      setJogError("");
    } catch (error) {
      setJogError((error instanceof Error ? error.message : "หยุดไม่สำเร็จ") + " — ถ้ายังหมุน ปิด Adapter 5V หรือพิมพ์ X ใน Serial");
    }
  }

  // Releasing outside the button, or leaving the page, must still stop the belt.
  // Registered once (not per render: a per-render cleanup would stop the belt on every poll).
  useEffect(() => {
    const release = () => {
      if (timer.current === null) return;
      window.clearInterval(timer.current);
      timer.current = null;
      setJogging(null);
      void api("/api/control", { action: "jog", direction: 0 }).catch(() => undefined);
    };
    window.addEventListener("pointerup", release);
    window.addEventListener("blur", release);
    return () => { window.removeEventListener("pointerup", release); window.removeEventListener("blur", release); release(); };
  }, []);

  return (
    <div className="servo-test" style={{ display: "grid", gap: 12 }}>
      <p className="control-note"><span>!</span> ใช้ได้เฉพาะตอนพัก (PAUSED_OPERATOR) และไม่มี job — เอากล่องออกจากสายพานก่อน กดค้างเพื่อหมุน ปล่อยเพื่อหยุด</p>

      <div>
        <strong>สายพาน (MG996R 360°)</strong>
        <p className="refresh-note">
          ตำแหน่ง AS5600 (สะสมหลายรอบ): <strong>{position !== null ? `${position.toFixed(1)}°` : "—"}</strong>
          {position !== null && ` ≈ ${(position / 360).toFixed(2)} รอบ`}
          {drive && drive.speed !== 0 && ` · กำลังหมุน ${drive.speed > 0 ? "+" : ""}${drive.speed}`}
          {drive?.manual_goto && ` · กำลังไป ${drive.manual_goto}`}
        </p>
        <div className="control-buttons">
          <button className="button" onClick={() => void emergencyStop()}
            style={{ background: "#dc2626", color: "#fff", fontWeight: 700, minWidth: 120 }}>■ หยุด</button>
          <button className={`button ${jogging === -1 ? "" : "secondary"}`} disabled={!enabled} style={HOLD_STYLE}
            onPointerDown={(e) => { e.preventDefault(); start(-1); }} onPointerUp={() => stop()} onContextMenu={(e) => e.preventDefault()}>◀ หมุนซ้าย</button>
          <button className={`button ${jogging === 1 ? "" : "secondary"}`} disabled={!enabled} style={HOLD_STYLE}
            onPointerDown={(e) => { e.preventDefault(); start(1); }} onPointerUp={() => stop()} onContextMenu={(e) => e.preventDefault()}>หมุนขวา ▶</button>
          <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <input type="checkbox" checked={slow} onChange={(e) => setSlow(e.target.checked)} />ช้า (ปรับละเอียด)
          </label>
        </div>
        {jogError && <p className="danger-text">⚠ {jogError}</p>}
        {drive?.error && <p className="danger-text">⚠ {drive.error}</p>}
      </div>

      <div style={{ display: "grid", gap: 6 }}>
        <strong>จำตำแหน่ง / ทดสอบไปที่ตำแหน่ง</strong>
        <p className="refresh-note">หมุนจนกล่องอยู่ตรงจุด แล้วกด &quot;จำ&quot; — HOME = จุดวางกล่อง, A/B/HOLD = หน้าช่อง</p>
        {POINTS.map((point) => (
          <div key={point} className="control-buttons" style={{ alignItems: "center" }}>
            <span style={{ minWidth: 150 }}><strong>{point}</strong> {saved[point] != null ? `${saved[point]!.toFixed(1)}°` : "(ยังไม่จำ)"}</span>
            <button className="button secondary" disabled={!enabled || position === null} onClick={() => void onAct("/api/settings", { save_angle_for: point })}>จำตำแหน่งนี้เป็น {point}</button>
            <button className="button secondary" disabled={!enabled || saved[point] == null} onClick={() => void onAct("/api/control", { action: "goto", target_bin: point })}>ไปที่ {point}</button>
          </div>
        ))}
      </div>

      <div className="control-buttons" style={{ alignItems: "center" }}>
        <span className="refresh-note">ทิศมอเตอร์: {sign === 1 ? "ปกติ" : "กลับทิศ"}</span>
        <button className="button secondary" disabled={!enabled} onClick={() => void onAct("/api/settings", { drive_sign: -sign })} title="ใช้เมื่อ 'ไปที่' แล้วสายพานวิ่งหนีเป้า">สลับทิศ</button>
        <button className="button secondary" disabled={!enabled || saved.HOME == null} onClick={() => { if (window.confirm("หมุนสายพานกลับจุด HOME ด้วยมือแล้วใช่ไหม? ตำแหน่งทุกจุดจะเลื่อนตาม HOME ใหม่")) void onAct("/api/settings", { rehome: true }); }} title="ใช้เมื่อ gateway รีสตาร์ตแล้วนับรอบหาย">ตั้ง HOME ใหม่ (Re-home)</button>
      </div>

      <div>
        <strong>ตัวปัด (MG90S)</strong>
        <div className="control-buttons">
          <button className="button secondary" disabled={!enabled} onClick={() => void onAct("/api/control", { action: "servo_test", servo: "gate", angle: 180 })}>เก็บตัวปัด (180°)</button>
          <button className="button secondary" disabled={!enabled} onClick={() => void onAct("/api/control", { action: "servo_test", servo: "gate", angle: 0 })}>ปัดออก (0°)</button>
        </div>
      </div>
    </div>
  );
}

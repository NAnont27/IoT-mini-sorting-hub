"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLocalFlag } from "@/lib/hub/useLocal";
import { api } from "@/lib/api/client";
import { useHub } from "@/lib/hub/HubProvider";
import { num, readinessText, weightDisplay } from "@/lib/hub/labels";
import { Banner, SectionHead, Why } from "@/components/ui";
import { Icon } from "@/components/Icon";
import type { AnglePoint, HubSnapshot } from "@/types/hub";

type Latest = Record<string, unknown> | undefined;
interface SensorRow { key: string; name: string; model: string; topic: string; value: string; ok: boolean; hint?: string }

const STALE_S = 3;

function magnetHint(status: unknown) {
  if (typeof status !== "number") return "ยังไม่มีค่าจาก AS5600 ตรวจสาย I2C บน Pi (0x36)";
  if (!(status & 0x20)) return `ไม่เห็นแม่เหล็ก (status ${status}) ติดแม่เหล็ก diametric ตรงกลางชิป ห่าง 1–2 มม.`;
  if (status & 0x10) return `แม่เหล็กอ่อนเกินไป (status ${status}) ขยับเข้าใกล้ชิป`;
  if (status & 0x08) return `แม่เหล็กแรงเกินไป (status ${status}) ขยับออกจากชิป`;
  return undefined;
}

function sensorRows(snapshot: HubSnapshot | null): { node: SensorRow[]; gateway: SensorRow[] } {
  const l = snapshot?.latest ?? {};
  const w: Latest = l["sorter/weight"], h: Latest = l["sorter/height"], p: Latest = l["sorter/passage"], g: Latest = l["sorter/gateway"];
  const tray = (p?.active as Record<string, unknown> | undefined)?.tray;
  const wd = weightDisplay(w?.valid ? w.weight_g : null, Number(snapshot?.config.min_weight_g ?? 20));
  return {
    node: [
      { key: "w", name: "น้ำหนัก", model: "Load cell + HX711", topic: "sorter/weight", value: w?.valid ? `${wd.text} g${w.stable ? " นิ่ง" : ""}` : "—", ok: w?.valid === true && wd.tone !== "bad",
        hint: !w?.valid ? "ยังไม่ tare หรือสอบเทียบ พิมพ์ T (ที่ชั่งว่าง) แล้ว C <กรัม> ใน Serial" : wd.note },
      { key: "h", name: "ความสูง", model: "HC-SR04 / SRF05", topic: "sorter/height", value: h?.valid ? `${num(h.height_mm, 0)} mm` : "—", ok: h?.valid === true,
        hint: h?.valid ? undefined : "ไม่มี echo หรือยังไม่ตั้งระยะ: ตรวจไฟ 5V, GND ร่วม, วงจร 10k/15k แล้วพิมพ์ H ตอนที่ชั่งว่าง" },
      { key: "p", name: "IR สายพาน", model: "E18-D80NK", topic: "sorter/passage", value: tray === true ? "มีกล่อง" : tray === false ? "ว่าง" : "—", ok: typeof tray === "boolean",
        hint: typeof tray === "boolean" ? undefined : "ยังไม่มีค่าจาก ESP32" },
    ],
    gateway: [
      { key: "l", name: "แสง", model: "BH1750", topic: "sorter/gateway", value: g?.light_valid ? `${num(g.light_lux, 0)} lux` : "—", ok: g?.light_valid === true,
        hint: g?.light_valid ? undefined : "ตรวจสาย I2C บน Pi (0x23)" },
      { key: "a", name: "ตำแหน่งสายพาน", model: "AS5600", topic: "sorter/gateway", value: g?.angle_valid ? `${num(g.position_deg)}°` : "—", ok: g?.angle_valid === true,
        hint: g?.angle_valid ? undefined : magnetHint(g?.magnet_status) },
    ],
  };
}

export function SetupPage() {
  const { snapshot, connected, busy, act } = useHub();
  const rows = sensorRows(snapshot);
  const ages = snapshot?.ages_s ?? {};
  const config = snapshot?.config;
  const idle = Boolean(snapshot?.paused) && !snapshot?.job;
  const canEdit = connected && idle && !busy;
  const points = config?.target_angles_deg ?? {};
  const savedCount = (["HOME", "A", "B", "HOLD"] as AnglePoint[]).filter((p) => typeof points[p] === "number").length;
  const allSensors = [...rows.node, ...rows.gateway];
  const sensorsOk = allSensors.every((r) => r.ok && (ages[r.topic] ?? 99) <= STALE_S);
  const limitsOk = typeof config?.max_weight_g === "number" && typeof config?.max_height_mm === "number";
  const [pusherTested, setPusherTested] = useLocalFlag("pusherTested");

  const steps = [
    { id: "sensors", label: "เซนเซอร์พร้อม", note: `${allSensors.filter((r) => r.ok).length} จาก 5 พร้อม`, done: sensorsOk, bad: !sensorsOk },
    { id: "limits", label: "ขีดจำกัด", note: limitsOk ? `${config?.max_weight_g} g · ${config?.max_height_mm} mm` : "ยังไม่ตั้ง", done: limitsOk },
    { id: "belt", label: "จำตำแหน่งสายพาน", note: `จำแล้ว ${savedCount} จาก 4`, done: savedCount === 4 },
    { id: "pusher", label: "ทดสอบตัวปัด", note: pusherTested ? "ทดสอบแล้ว" : "ยังไม่ทดสอบ", done: pusherTested },
    { id: "mode", label: "โหมดคัดแยก", note: config?.mode === "ai" ? "AI" : "BENCH", done: Boolean(config) },
  ];
  const doneCount = steps.filter((s) => s.done).length;

  return (
    <>
      <div className="page-head"><div><h1>เตรียมเครื่องก่อนเริ่ม</h1><p>พักเครื่องไว้ระหว่างตั้งค่า เสร็จ {doneCount} จาก 5 ขั้น</p></div>
        {!idle && connected && <button className="btn btn-tinted" disabled={busy || Boolean(snapshot?.job)} onClick={() => void act("/api/control", { action: "pause" }, "พักเครื่องแล้ว")}><Icon name="pause" />พักเครื่อง</button>}
      </div>
      {!idle && connected && <Banner tone="warn">{snapshot?.job ? "มีงานค้างอยู่ จบงานหรือเคลียร์ fault ก่อนตั้งค่า" : "เครื่องกำลังรับกล่อง กด พักเครื่อง ก่อนแก้ค่า"}</Banner>}

      <div className="setup">
        <nav className="card checklist" aria-label="ขั้นตอนตั้งค่า">
          {steps.map((s, i) => (
            <a key={s.id} href={`#${s.id}`}>
              <span className={`check-num ${s.done ? "is-done" : s.bad ? "is-bad" : ""}`}>{s.done ? <Icon name="check" size={14} /> : s.bad ? "!" : i + 1}</span>
              <span className="check-label">{s.label}<small>{s.note}</small></span>
            </a>
          ))}
        </nav>

        <div className="setup-sections">
          <section id="sensors" className="card" aria-labelledby="sensors-h">
            <SectionHead id="sensors-h" title="1  เซนเซอร์" aside={<span className="small muted">MQTT {connected ? "ต่ออยู่" : "ไม่ได้ต่อ"} · InfluxDB {snapshot?.influx_status ?? "—"}</span>} />
            <SensorGroup label="ESP32 (Sensor node)" rows={rows.node} ages={ages} />
            <SensorGroup label="Raspberry Pi (Gateway)" rows={rows.gateway} ages={ages} />
            {(snapshot?.readiness_errors ?? []).length > 0 && (
              <details className="disclosure"><summary>เงื่อนไขที่ยังไม่ผ่าน ({snapshot?.readiness_errors.length})</summary>
                <ul>{snapshot?.readiness_errors.map((e) => <li key={e}>{readinessText(e).text} <span className="code">{e}</span></li>)}</ul>
              </details>
            )}
          </section>

          <section id="limits" className="card" aria-labelledby="limits-h">
            <SectionHead id="limits-h" title="2  ขีดจำกัด" />
            <LimitsForm snapshot={snapshot} canEdit={canEdit} onSave={(body) => act("/api/settings", body, "บันทึกขีดจำกัดแล้ว")} />
          </section>

          <section id="belt" className="card" aria-labelledby="belt-h">
            <SectionHead id="belt-h" title="3  จำตำแหน่งสายพาน" />
            <BeltPanel snapshot={snapshot} canEdit={canEdit} />
          </section>

          <section id="pusher" className="card" aria-labelledby="pusher-h">
            <SectionHead id="pusher-h" title="4  ทดสอบตัวปัด" />
            <div className="btn-row">
              {[{ angle: 180, label: "เก็บตัวปัด" }, { angle: 0, label: "ปัดออก" }].map((b) => (
                <button key={b.angle} className="btn btn-tinted" disabled={!canEdit}
                  onClick={async () => { if (await act("/api/control", { action: "servo_test", servo: "gate", angle: b.angle }, "ส่งคำสั่งแล้ว ยังไม่ยืนยันมุม")) setPusherTested(true); }}>
                  {b.label} ({b.angle}°)</button>
              ))}
            </div>
            <Why>{canEdit ? "ส่งคำสั่งแบบไม่รอยืนยัน ดูด้วยตาว่าตัวปัดขยับจริง" : "ใช้ได้ตอนพักเครื่องและไม่มีงาน"}</Why>
          </section>

          <section id="mode" className="card" aria-labelledby="mode-h">
            <SectionHead id="mode-h" title="5  โหมดคัดแยก" />
            <div className="segmented segmented-lg" role="group" aria-label="โหมดคัดแยก">
              {([["bench", "BENCH: คนเลือกช่อง"], ["ai", "AI: อ่านฉลากอัตโนมัติ"]] as const).map(([mode, label]) => (
                <button key={mode} type="button" aria-pressed={config?.mode === mode} disabled={!canEdit}
                  onClick={() => config?.mode !== mode && void act("/api/settings", { mode }, `เปลี่ยนเป็นโหมด ${mode.toUpperCase()} แล้ว`)}>{label}</button>
              ))}
            </div>
            <Why>
              โหมด AI ต้องรัน vision worker บนคอม ·{" "}
              {snapshot?.worker_seen_s == null ? "ยังไม่เห็น worker ติดต่อมา" : snapshot.worker_seen_s <= 5 ? <span className="tone-ok">worker ตอบล่าสุด {snapshot.worker_seen_s} วิ</span> : <span className="tone-warn">worker ไม่ได้ติดต่อมา {Math.round(snapshot.worker_seen_s)} วิ</span>}
            </Why>
          </section>
        </div>
      </div>
    </>
  );
}

function SensorGroup({ label, rows, ages }: { label: string; rows: SensorRow[]; ages: Record<string, number> }) {
  return (
    <div style={{ marginBottom: 8 }}>
      <p className="group-label">{label}</p>
      <div className="rows">
        {rows.map((r) => {
          const age = ages[r.topic];
          const stale = age === undefined || age > STALE_S;
          return (
            <div className="row" key={r.key}>
              <div className="row-main"><strong>{r.name}</strong><span className="small muted">{r.model} · {age === undefined ? "ยังไม่มีข้อมูล" : stale ? `ค่าเก่า ${Math.round(age)} วิ` : `${age} วิที่แล้ว`}</span></div>
              <span className={`row-value ${r.ok && !stale ? "" : "tone-muted"}`}>{r.value} {r.ok && !stale ? <span className="tone-ok"><Icon name="check" size={16} /></span> : <span className="tone-bad">!</span>}</span>
              {r.hint && <span className="row-hint">{r.hint}</span>}
              {!r.hint && stale && age !== undefined && <span className="row-hint is-warn">ไม่ได้รับค่าใหม่ ตรวจไฟและการเชื่อมต่อของ {r.topic === "sorter/gateway" ? "gateway บน Pi" : "ESP32"}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function LimitsForm({ snapshot, canEdit, onSave }: { snapshot: HubSnapshot | null; canEdit: boolean; onSave: (body: Record<string, unknown>) => Promise<boolean> }) {
  const config = snapshot?.config;
  const [values, setValues] = useState({ max_weight_g: "", max_height_mm: "", min_light_lux: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const minWeight = Number(config?.min_weight_g ?? 20);
  const live = {
    max_weight_g: snapshot?.latest["sorter/weight"]?.weight_g,
    max_height_mm: snapshot?.latest["sorter/height"]?.height_mm,
    min_light_lux: snapshot?.latest["sorter/gateway"]?.light_lux,
  };
  const fields = [
    { key: "max_weight_g", label: "น้ำหนักสูงสุด", unit: "g", note: `ต้องมากกว่า ${minWeight} g` },
    { key: "max_height_mm", label: "ความสูงสูงสุด", unit: "mm", note: "กล่องที่สูงกว่านี้จะไม่เริ่มงาน" },
    { key: "min_light_lux", label: "เตือนเมื่อแสงต่ำกว่า", unit: "lux", note: "เว้นว่าง = ไม่เตือน" },
  ] as const;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const body: Record<string, number> = {};
    const nextErrors: Record<string, string> = {};
    for (const f of fields) {
      const raw = values[f.key].trim();
      if (!raw) continue;
      const value = Number(raw);
      if (!Number.isFinite(value) || value <= 0) nextErrors[f.key] = "ใส่ตัวเลขมากกว่า 0";
      else if (f.key === "max_weight_g" && value <= minWeight) nextErrors[f.key] = `ต้องมากกว่าน้ำหนักขั้นต่ำ ${minWeight} g`;
      else body[f.key] = value;
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length || !Object.keys(body).length) return;
    if (await onSave(body)) {
      setValues({ max_weight_g: "", max_height_mm: "", min_light_lux: "" });
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2000);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <div className="form-grid">
        {fields.map((f) => (
          <div className="field" key={f.key}>
            <label htmlFor={f.key}>{f.label}</label>
            <div className="field-input">
              <input id={f.key} inputMode="decimal" disabled={!canEdit} value={values[f.key]}
                placeholder={String(config?.[f.key] ?? "ยังไม่ตั้ง")} aria-invalid={Boolean(errors[f.key])}
                onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))} />
              <span>{f.unit}</span>
            </div>
            {errors[f.key] ? <span className="field-error">{errors[f.key]}</span> : <span className="field-note">{f.note} · ตอนนี้วัดได้ {num(live[f.key], f.key === "max_weight_g" ? 1 : 0)}</span>}
          </div>
        ))}
      </div>
      <div className="btn-row" style={{ marginTop: 16 }}>
        <button className="btn btn-primary" type="submit" disabled={!canEdit || !Object.values(values).some((v) => v.trim())}>{saved ? <><Icon name="check" />บันทึกแล้ว</> : "บันทึกขีดจำกัด"}</button>
      </div>
      {!canEdit && <Why>แก้ได้ตอนพักเครื่องและไม่มีงาน</Why>}
    </form>
  );
}

// D028: MG996R 360° belt. Hold ◀/▶ to jog (resent every 150 ms; the ESP32 stops ~0.4 s after the
// last command); "จำที่นี่" saves the AS5600 multi-turn position for each point.
const JOG_REPEAT_MS = 150;
const POINTS: { id: AnglePoint; name: string; cls: string }[] = [
  { id: "HOME", name: "จุดวางกล่อง", cls: "" }, { id: "A", name: "ชั้นล่าง", cls: "bin-a" },
  { id: "B", name: "ชั้นบน", cls: "bin-b" }, { id: "HOLD", name: "รอตรวจ", cls: "bin-hold" },
];

function BeltPanel({ snapshot, canEdit }: { snapshot: HubSnapshot | null; canEdit: boolean }) {
  const { act } = useHub();
  const [slow, setSlow] = useState(false);
  const [holding, setHolding] = useState<-1 | 1 | null>(null);
  const [jogError, setJogError] = useState("");
  const [confirm, setConfirm] = useState<{ point: AnglePoint; from: number } | null>(null);
  const [rehomeAsk, setRehomeAsk] = useState(false);
  const [zeroAsk, setZeroAsk] = useState(false);
  const timer = useRef<number | null>(null);
  const gateway = snapshot?.latest["sorter/gateway"];
  const position = gateway?.angle_valid && typeof gateway.position_deg === "number" ? gateway.position_deg : null;
  const saved = snapshot?.config.target_angles_deg ?? {};
  const sign = snapshot?.config.drive_sign === -1 ? -1 : 1;
  const drive = snapshot?.drive;

  async function jog(direction: -1 | 0 | 1) {
    try { await api("/api/control", { action: "jog", direction, slow }); setJogError(""); }
    catch (error) { setJogError(error instanceof Error ? error.message : "สั่งหมุนไม่สำเร็จ"); release(); }
  }
  function press(direction: -1 | 1) {
    if (!canEdit || timer.current !== null) return;
    setHolding(direction);
    void jog(direction);
    timer.current = window.setInterval(() => void jog(direction), JOG_REPEAT_MS);
  }
  function release() {
    if (timer.current === null) return;
    window.clearInterval(timer.current);
    timer.current = null;
    setHolding(null);
    void api("/api/control", { action: "jog", direction: 0 }).catch(() => undefined);
  }
  // Releasing outside the button or leaving the tab must still stop the belt (registered once).
  useEffect(() => {
    const stop = () => {
      if (timer.current === null) return;
      window.clearInterval(timer.current);
      timer.current = null;
      setHolding(null);
      void api("/api/control", { action: "jog", direction: 0 }).catch(() => undefined);
    };
    window.addEventListener("pointerup", stop);
    window.addEventListener("blur", stop);
    return () => { window.removeEventListener("pointerup", stop); window.removeEventListener("blur", stop); stop(); };
  }, []);

  function save(point: AnglePoint) {
    const from = saved[point];
    if (typeof from === "number") setConfirm({ point, from });
    else void act("/api/settings", { save_angle_for: point }, `จำตำแหน่ง ${point} แล้ว`);
  }

  return (
    <>
      <div className="position-read">
        <b aria-live="off">{position !== null ? `${position.toFixed(1)}°` : "—"}</b>
        <span className="muted">{position !== null ? `${(position / 360).toFixed(2)} รอบ · ตำแหน่งจาก AS5600` : "ยังไม่เห็นแม่เหล็ก AS5600"}</span>
        {drive && drive.speed !== 0 && <span className="chip">กำลังหมุน {drive.speed > 0 ? "+" : ""}{drive.speed}</span>}
        {drive?.manual_goto && <span className="chip">กำลังไป {drive.manual_goto}</span>}
        <button type="button" className="btn btn-plain btn-compact" disabled={!canEdit || position === null} onClick={() => setZeroAsk(true)}>ตั้งเป็น 0°</button>
      </div>
      {zeroAsk && (
        <div className="banner banner-warn" style={{ marginTop: 12 }}>
          <div className="banner-text">ตั้งตำแหน่งตอนนี้ ({position?.toFixed(1) ?? "—"}°) เป็น 0° ใช่ไหม ตำแหน่งที่จำไว้จะเลื่อนตามให้ยังชี้จุดเดิมบนสายพาน</div>
          <div className="btn-row">
            <button className="btn btn-primary btn-compact" onClick={() => { void act("/api/settings", { zero_position: true }, "ตั้งเป็น 0° แล้ว"); setZeroAsk(false); }}>ตั้งเป็น 0°</button>
            <button className="btn btn-outline btn-compact" onClick={() => setZeroAsk(false)}>ยกเลิก</button>
          </div>
        </div>
      )}
      <div className="btn-row" style={{ marginTop: 14 }}>
        {([-1, 1] as const).map((dir) => (
          <button key={dir} type="button" disabled={!canEdit} className={`btn btn-tinted hold-btn ${holding === dir ? "is-holding" : ""}`}
            onPointerDown={(e) => { e.preventDefault(); press(dir); }} onPointerUp={release} onContextMenu={(e) => e.preventDefault()}
            onKeyDown={(e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) press(dir); }} onKeyUp={release}>
            {dir === -1 ? <><Icon name="left" />กดค้างหมุนซ้าย</> : <>กดค้างหมุนขวา<Icon name="right" /></>}
          </button>
        ))}
        <label className="check"><input type="checkbox" checked={slow} onChange={(e) => setSlow(e.target.checked)} />ช้า (ปรับละเอียด)</label>
      </div>
      {!canEdit && <Why>ใช้ได้ตอนพักเครื่องและไม่มีงาน</Why>}
      {jogError && <p className="field-error">{jogError}</p>}
      {drive?.error && <p className="field-error">{drive.error}</p>}

      <div className="points">
        {POINTS.map((p) => {
          const value = saved[p.id];
          return (
            <div key={p.id} className={`point ${p.cls}`}>
              <h3>{p.id} <span className="small muted">{p.name}</span></h3>
              <span className="small mono-num">{typeof value === "number" ? `${value.toFixed(1)}°` : "ยังไม่จำ"}</span>
              <div className="btn-row">
                <button className="btn btn-tinted" disabled={!canEdit || position === null} onClick={() => save(p.id)}>จำที่นี่</button>
                {typeof value === "number" && <button className="btn btn-plain" disabled={!canEdit} onClick={() => void act("/api/control", { action: "goto", target_bin: p.id }, `กำลังไป ${p.id}`)}>ไปที่</button>}
              </div>
            </div>
          );
        })}
      </div>
      {position === null && <Why>จำตำแหน่งได้เมื่อ AS5600 เห็นแม่เหล็ก ดูวิธีแก้ที่ <a href="#sensors">เซนเซอร์</a></Why>}
      {savedCount(saved) === 0 && <Why>เริ่มที่ HOME: หมุนจนจุดวางกล่องตรงกับ E18 แล้วกด จำที่นี่</Why>}

      {confirm && (
        <div className="banner banner-warn" style={{ marginTop: 12 }}>
          <div className="banner-text">เปลี่ยน {confirm.point} จาก {confirm.from.toFixed(1)}° เป็น {position?.toFixed(1) ?? "—"}°</div>
          <div className="btn-row">
            <button className="btn btn-primary btn-compact" onClick={() => { void act("/api/settings", { save_angle_for: confirm.point }, `จำตำแหน่ง ${confirm.point} ใหม่แล้ว`); setConfirm(null); }}>เปลี่ยน</button>
            <button className="btn btn-outline btn-compact" onClick={() => setConfirm(null)}>ยกเลิก</button>
          </div>
        </div>
      )}

      <div className="btn-row" style={{ marginTop: 16, borderTop: "1px solid var(--line)", paddingTop: 12 }}>
        <span className="small muted">ทิศมอเตอร์: {sign === 1 ? "ปกติ" : "กลับทิศ"}</span>
        <button className="btn btn-plain" disabled={!canEdit} onClick={() => void act("/api/settings", { drive_sign: -sign }, "สลับทิศมอเตอร์แล้ว")}>สลับทิศ</button>
        <button className="btn btn-plain" disabled={!canEdit || typeof saved.HOME !== "number"} onClick={() => setRehomeAsk(true)}>ตั้ง HOME ใหม่ (Re-home)</button>
      </div>
      <Why>สลับทิศเมื่อกด ไปที่ แล้วสายพานวิ่งหนีเป้า · Re-home เมื่อ gateway รีสตาร์ตแล้วนับรอบหาย</Why>
      {rehomeAsk && (
        <div className="banner banner-danger" style={{ marginTop: 12 }}>
          <div className="banner-text">หมุนสายพานกลับจุด HOME ด้วยมือแล้วใช่ไหม ตำแหน่งทุกจุดจะเลื่อนตาม HOME ใหม่</div>
          <div className="btn-row">
            <button className="btn btn-stop btn-compact" onClick={() => { void act("/api/settings", { rehome: true }, "ตั้ง HOME ใหม่แล้ว"); setRehomeAsk(false); }}>ตั้ง HOME ใหม่</button>
            <button className="btn btn-outline btn-compact" onClick={() => setRehomeAsk(false)}>ยกเลิก</button>
          </div>
        </div>
      )}
    </>
  );
}

function savedCount(saved: Partial<Record<AnglePoint, number | null>>) {
  return Object.values(saved).filter((v) => typeof v === "number").length;
}

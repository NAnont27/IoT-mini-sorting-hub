"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api/client";
import { useHub } from "@/lib/hub/HubProvider";
import { BINS, instructionFor, jobBin, num, readinessText, reasonText, remainingSeconds, weightDisplay } from "@/lib/hub/labels";
import { Banner, SectionHead, SortCode, StatCard, Stepper, Why } from "@/components/ui";
import { CameraCard } from "@/components/CameraCard";
import { Icon } from "@/components/Icon";
import type { JobSummary, TargetBin } from "@/types/hub";

function useTodayCount() {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    async function load() {
      try { const data = await api<JobSummary>("/api/jobs/summary"); if (alive) setCount(data.today.total); }
      catch { if (alive) setCount(null); }
    }
    void load();
    const timer = window.setInterval(load, 15_000);
    return () => { alive = false; window.clearInterval(timer); };
  }, []);
  return count;
}

export function OperatePage() {
  const { snapshot, connected, busy, act } = useHub();
  const today = useTodayCount();
  const job = snapshot?.job ?? null;
  const state = snapshot?.state ?? "CONNECTING";
  const info = instructionFor(snapshot, connected);
  const bin = jobBin(job);
  const remaining = remainingSeconds(snapshot);
  const errors = snapshot?.readiness_errors ?? [];
  const config = snapshot?.config;
  const weight = snapshot?.latest["sorter/weight"];
  const height = snapshot?.latest["sorter/height"];
  const gateway = snapshot?.latest["sorter/gateway"];
  const tray = (snapshot?.latest["sorter/passage"]?.active as Record<string, unknown> | undefined)?.tray;
  const vision = (job?.vision_result ?? null) as Record<string, unknown> | null;
  const minLux = typeof config?.min_light_lux === "number" ? config.min_light_lux : null;

  const control = (action: string, extra: Record<string, unknown> = {}, ok?: string) => act("/api/control", { action, ...extra }, ok);
  const offline = !connected;

  // Live values before a job starts; the job's recorded values once it exists.
  const w = typeof job?.weight_g === "number" ? job.weight_g : weight?.valid ? weight.weight_g : null;
  const h = typeof job?.height_mm === "number" ? job.height_mm : height?.valid ? height.height_mm : null;
  const lux = typeof job?.light_lux === "number" ? job.light_lux : gateway?.light_valid ? gateway.light_lux : null;
  const liveWeight = weightDisplay(weight?.valid ? weight.weight_g : null, Number(config?.min_weight_g ?? 20));
  const luxLow = typeof lux === "number" && minLux !== null && lux < minLux;
  const tooTall = typeof h === "number" && typeof config?.max_height_mm === "number" && h > config.max_height_mm;

  return (
    <>
      <div className="page-head">
        <div><h1>คัดแยก</h1><p>{today === null ? "ยอดวันนี้ยังโหลดไม่ได้" : today === 0 ? "วันนี้ยังไม่ได้คัดกล่อง" : `วันนี้คัดไป ${today} กล่อง`}</p></div>
        <Link href="/data" className="btn btn-plain">ดูประวัติ <Icon name="right" size={16} /></Link>
      </div>

      {errors.length > 0 && !job && (
        <Banner tone="danger" action={{ href: `/setup#${readinessText(errors[0]).section}`, label: "ไปแก้ที่ตั้งค่า" }}>
          <strong>ยังรับกล่องไม่ได้</strong>
          <ul>{errors.slice(0, 3).map((error) => <li key={error} title={error}>{readinessText(error).text}</li>)}</ul>
          {errors.length > 3 && <span className="small muted">และอีก {errors.length - 3} รายการ</span>}
          {errors.some((e) => e.startsWith("Node fault")) && snapshot?.paused && (
            <div style={{ marginTop: 8 }}>
              <button className="btn btn-danger-plain btn-compact" disabled={busy || offline || tray !== false}
                onClick={() => void control("reset_node", {}, "ส่งคำสั่งรีเซ็ต ESP32 แล้ว")}>รีเซ็ต ESP32</button>
              {tray !== false && <Why>เอากล่องออกจากสายพานก่อน (E18 ต้องว่าง)</Why>}
            </div>
          )}
        </Banner>
      )}
      {luxLow && <Banner tone="warn">แสงน้อย {num(lux, 0)} lux (ตั้งเตือนไว้ที่ {minLux}) ภาพที่ใช้อ่านฉลากอาจไม่ชัด เพิ่มไฟเหนือที่ชั่ง</Banner>}

      <section className={`card hero tone-${info.tone}`} aria-labelledby="instruction">
        <SortCode bin={state === "FAULT" ? null : bin} fault={state === "FAULT"} />
        <div className="hero-body">
          <h1 id="instruction" aria-live="polite">{info.title}</h1>
          <p className={`hero-sub ${remaining !== null && remaining <= 10 ? "countdown-warn" : ""}`}>
            {job?.state === "WAIT_TRANSFER" && remaining !== null
              ? <>ได้ช่อง {bin} แล้ว วางที่จุดวางให้ E18 เห็น เหลือ <strong>{remaining}</strong> วินาที</>
              : info.sub}
          </p>
          {job?.state === "WAIT_TRANSFER" && (
            <ul className="transfer-checks" aria-label="เงื่อนไขไปต่อ">
              <li className={tray === true ? "tone-ok" : "tone-bad"}>
                {tray === true ? "✓" : "✗"} E18 เห็นกล่องบนสายพาน ({tray === true ? "เห็น" : tray === false ? "ไม่เห็น" : "ไม่มีค่า"})
              </li>
            </ul>
          )}
          <Stepper step={info.step} failedStep={info.failedStep} />
          <span className="code" title="สถานะในระบบ">{state}{job ? ` · ${job.job_id}` : ""}</span>
        </div>
      </section>

      {state === "FAULT" && job && (
        <FaultPanel
          reason={job.reason ?? ""}
          beltClear={tray === false}
          busy={busy || offline}
          onClear={() => control("reset", {}, "เคลียร์แล้ว สายพานกำลังกลับ HOME")}
        />
      )}

      <div className="grid-4">
        <StatCard icon="scale" label="น้ำหนัก" value={job ? num(w) : liveWeight.text} unit="g"
          status={job ? "บันทึกแล้ว" : liveWeight.note ?? (weight?.stable ? "นิ่ง" : weight?.valid ? "รอค่านิ่ง" : "ไม่มีค่า")}
          tone={job ? "ok" : weight?.valid ? liveWeight.tone : "bad"} />
        <StatCard icon="ruler" label="ความสูง" value={num(h, 0)} unit="mm" status={tooTall ? "สูงเกิน" : typeof config?.max_height_mm === "number" ? `ไม่เกิน ${config.max_height_mm}` : undefined} tone={tooTall ? "bad" : "ok"} />
        <StatCard icon="light" label="แสง" value={num(lux, 0)} unit="lux" status={luxLow ? "น้อย" : typeof lux === "number" ? "พอ" : "ไม่มีค่า"} tone={luxLow ? "warn" : typeof lux === "number" ? "ok" : "bad"} />
        <StatCard icon="brain" label={config?.mode === "ai" ? "ผล AI" : "การเลือกช่อง"}
          value={vision ? (typeof vision.resolved_floor === "number" ? `ชั้น ${vision.resolved_floor}` : String(vision.target_bin ?? "—")) : job?.target_bin ? `ช่อง ${job.target_bin}` : "—"}
          status={vision ? reasonText(String(vision.reason_code ?? "")) : config?.mode === "ai" ? (job?.state === "WAIT_VISION" ? "กำลังอ่าน" : "รอกล่อง") : "เลือกบนเว็บ"}
          tone={vision?.outcome === "HOLD" ? "warn" : "ok"} title={vision ? String(vision.reason_code ?? "") : undefined} />
      </div>

      <div className="split">
        <section className="card">
          <SectionHead title="ควบคุม" />
          <div className="btn-row">
            {state === "PAUSED_AI" ? (
              <button className="btn btn-primary" disabled={busy || offline} onClick={() => void control("retry_ai", {}, "ส่งให้ AI อ่านใหม่แล้ว")}><Icon name="refresh" />ลอง AI ใหม่</button>
            ) : snapshot?.paused ? (
              <button className="btn btn-primary" disabled={busy || offline || state === "FAULT"} onClick={() => void control("resume", {}, "เริ่มรับกล่องแล้ว")}><Icon name="play" />เริ่มรับกล่อง</button>
            ) : (
              <button className="btn btn-tinted" disabled={busy || offline} onClick={() => void control("pause", {}, "พักรับกล่องแล้ว")}><Icon name="pause" />พักรับกล่อง</button>
            )}
          </div>
          {state === "FAULT" && <Why>เคลียร์ fault ก่อนเริ่มรับกล่องอีกครั้ง</Why>}
          {snapshot?.paused && errors.length > 0 && state !== "FAULT" && <Why>เริ่มได้เมื่อแก้รายการด้านบนครบ</Why>}

          {config?.mode !== "ai" && (
            <div style={{ marginTop: 18 }}>
              <p className="group-label">เลือกช่อง (โหมด BENCH)</p>
              <div className="bins">
                {BINS.map((b) => (
                  <button key={b.id} type="button" className={`bin-btn bin-${b.id.toLowerCase()} ${job?.target_bin === b.id ? "is-selected" : ""}`}
                    disabled={busy || offline || job?.state !== "WAIT_DECISION" || Boolean(snapshot?.paused)}
                    onClick={() => void control("target", { target_bin: b.id as TargetBin }, `ส่งกล่องไปช่อง ${b.id}`)}>
                    <b>{b.id}</b><span>{b.name}</span>
                  </button>
                ))}
              </div>
              {job?.state !== "WAIT_DECISION" && <Why>เลือกได้เมื่อวางกล่องบนที่ชั่งแล้วและระบบรอเลือกช่อง</Why>}
            </div>
          )}
          {config?.mode === "ai" && job && (
            <div style={{ marginTop: 18 }}>
              <p className="group-label">ภาพฉลากที่ AI ใช้ (ครั้งที่ {String(job.vision_attempt ?? 1)})</p>
              {/* eslint-disable-next-line @next/next/no-img-element -- per-job image served by the backend */}
              <img key={`${job.job_id}-${String(job.vision_attempt)}-${Boolean(vision)}`} className="camera-img"
                src={`/api/camera/job/${job.job_id}/${String(job.vision_attempt ?? 1)}.jpg`} alt="ภาพฉลากที่ใช้อ่าน"
                onError={(event) => { event.currentTarget.hidden = true; }} />
            </div>
          )}
        </section>
        <CameraCard />
      </div>
    </>
  );
}

function FaultPanel({ reason, beltClear, busy, onClear }: {
  reason: string; beltClear: boolean; busy: boolean; onClear: () => Promise<boolean>;
}) {
  const [checked, setChecked] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const ready = beltClear && checked;
  return (
    <section className="card" aria-labelledby="fault-title">
      <SectionHead id="fault-title" title="ทำตามนี้ก่อนกดเคลียร์" aside={<span className="code">{reason}</span>} />
      <div className="rows">
        <div className="row"><div className="row-main"><strong>1  เอากล่องออกจากสายพาน</strong></div><span className={beltClear ? "tone-ok" : "tone-bad"}>{beltClear ? "IR ว่าง" : "IR ยังเห็นของ"}</span></div>
        <div className="row"><label className="check"><input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />2  ตรวจแล้วว่าไม่มีของขวางสายพาน</label></div>
      </div>
      {!confirming ? (
        <div style={{ marginTop: 12 }}>
          <button className="btn btn-danger-plain" disabled={!ready || busy} onClick={() => setConfirming(true)}>เคลียร์ fault และกลับ HOME</button>
          {!ready && <Why>กดได้เมื่อครบทั้ง 2 ข้อ (ข้อ 1 ระบบตรวจจาก E18 เอง)</Why>}
        </div>
      ) : (
        <div className="banner banner-danger" style={{ marginTop: 12 }}>
          <div className="banner-text">สายพานจะหมุนกลับ HOME เอามือออกจากสายพานแล้วใช่ไหม</div>
          <div className="btn-row">
            <button className="btn btn-stop btn-compact" disabled={busy} onClick={() => { void onClear(); setConfirming(false); }}>เคลียร์และกลับ HOME</button>
            <button className="btn btn-outline btn-compact" onClick={() => setConfirming(false)}>ยกเลิก</button>
          </div>
        </div>
      )}
    </section>
  );
}

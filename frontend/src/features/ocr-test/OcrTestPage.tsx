"use client";

import { useEffect, useState } from "react";
import { CameraCard } from "@/components/CameraCard";
import { Icon } from "@/components/Icon";
import { Banner, SectionHead, SortCode, Why } from "@/components/ui";
import { reasonText } from "@/lib/hub/labels";
import type { TargetBin } from "@/types/hub";

// Test bench for the AI team: one image -> PaddleOCR -> Gemini extraction -> demo registry.
// POST /api/ai/test goes to ai/run_test_server.py on this PC (D026); it never creates jobs or moves motors.

interface OcrLine { text: string; confidence: number }
interface TestReport {
  ocr: { engine: string; text: string; mean_confidence: number | null; dropped_low_confidence: number; lines: OcrLine[] };
  timings_ms: Record<string, number | null>;
  extraction: { status: string; reason: string | null; source: string | null; fields: Record<string, unknown> | null; grounding_issues: string[] } | null;
  resolution: { outcome: string; target_bin: string | null; resolved_room: string | null; resolved_floor: number | null; reason_code: string; evidence?: unknown } | null;
  ai_error: string | null;
  registry: string;
}

const fieldLabels: Record<string, string> = {
  recipient_name_raw: "ชื่อผู้รับ", recipient_room: "ห้อง", recipient_floor: "ชั้น",
  tracking_id: "เลขพัสดุ", source_excerpt: "ข้อความที่ใช้อ้างอิง", issues: "ข้อสังเกตของ AI",
};

const seconds = (value: number | null | undefined) => (typeof value === "number" ? `${(value / 1000).toFixed(1)} วิ` : "—");

export function OcrTestPage() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [useAi, setUseAi] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<TestReport | null>(null);
  const [elapsed, setElapsed] = useState<number | null>(null);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  function choose(next: File | null) {
    setFile(next);
    setReport(null);
    setPreview(next ? URL.createObjectURL(next) : null);
  }

  async function run(capture: boolean) {
    setBusy(true); setError(null); setReport(null);
    const started = performance.now();
    try {
      const query = `ai=${useAi ? 1 : 0}${capture ? "&capture=1" : ""}`;
      const response = await fetch(`/api/ai/test?${query}`, {
        method: "POST",
        headers: capture || !file ? undefined : { "Content-Type": file.type || "application/octet-stream" },
        body: capture || !file ? undefined : file,
        cache: "no-store",
        signal: AbortSignal.timeout(130_000),
      });
      const data = await response.json().catch(() => ({ error: `OCR service ไม่ส่ง JSON (HTTP ${response.status})` }));
      if (!response.ok) throw new Error(data.error ?? `HTTP ${response.status}`);
      setReport(data as TestReport);
      if (capture) setPreview(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(/fetch|ECONNREFUSED|502|503|504/.test(message)
        ? `ติดต่อ OCR service บนคอมไม่ได้ ตรวจว่ารัน ai\\run_test_server.py อยู่ (${message})` : message);
    } finally {
      setElapsed(performance.now() - started);
      setBusy(false);
    }
  }

  const fields = report?.extraction?.fields ?? null;
  const res = report?.resolution;
  const bin = res?.target_bin === "A" || res?.target_bin === "B" || res?.target_bin === "HOLD" ? (res.target_bin as TargetBin) : null;

  return (
    <>
      <div className="page-head"><div><h1>ทดสอบอ่านฉลาก</h1><p>ภาพ → OCR → Gemini → ทะเบียนตัวอย่าง ไม่สร้างงานและไม่ขยับมอเตอร์</p></div></div>
      <Banner tone="info">ใช้ฉลากข้อมูลสมมติเท่านั้น หน้านี้แสดงชื่อและห้องผู้รับ</Banner>

      <div className="split">
        <div className="stack">
          <section className="card">
            <SectionHead title="ภาพ" />
            <div className="btn-row">
              <button className="btn btn-primary" disabled={busy} onClick={() => void run(true)}><Icon name="camera" />ถ่ายจากกล้อง Pi แล้วอ่าน</button>
              <label className="btn btn-tinted" style={{ cursor: busy ? "not-allowed" : "pointer" }}>
                เลือกไฟล์ภาพ
                <input type="file" accept="image/jpeg,image/png" disabled={busy} hidden onChange={(e) => choose(e.target.files?.[0] ?? null)} />
              </label>
              <button className="btn btn-outline" disabled={busy || !file} onClick={() => void run(false)}>อ่านไฟล์ที่เลือก</button>
            </div>
            {!file && <Why>เลือกไฟล์ JPEG หรือ PNG ก่อนกด อ่านไฟล์ที่เลือก</Why>}
            <label className="check"><input type="checkbox" checked={useAi} disabled={busy} onChange={(e) => setUseAi(e.target.checked)} />ใช้ Gemini แยกข้อมูลผู้รับ (ปิด = OCR อย่างเดียว ไม่ใช้โควต้า)</label>
            {/* eslint-disable-next-line @next/next/no-img-element -- local preview of the chosen file */}
            {preview && <img src={preview} alt="ภาพที่เลือก" className="preview-img" style={{ marginTop: 12 }} />}
          </section>
          <CameraCard title="กล้องเหนือที่ชั่ง" />
        </div>

        <section className="card" aria-live="polite">
          <SectionHead title="ผลลัพธ์" aside={elapsed !== null && !busy ? <span className="small muted">ใช้เวลา {seconds(elapsed)}</span> : undefined} />
          {busy && <p className="muted">กำลังอ่าน… ครั้งแรกอาจนานเพราะโหลดโมเดล OCR (4–20 วิ)</p>}
          {error && <p className="field-error">{error}</p>}
          {!busy && !error && !report && <p className="chart-empty">เลือกภาพฉลากหรือถ่ายจากกล้อง ผลจะแสดงตรงนี้</p>}
          {report && (
            <>
              <div className="hero" style={{ gap: 16, marginBottom: 8 }}>
                <SortCode bin={bin} size="md" />
                <div className="hero-body">
                  <h2>{bin ? `ช่อง ${bin}` : res ? res.outcome : "ยังไม่มีผล"}{res?.resolved_floor != null ? ` · ชั้น ${res.resolved_floor}` : ""}</h2>
                  <p className="muted">{res ? reasonText(res.reason_code) : "ต้องได้ข้อมูลผู้รับก่อนจึงเทียบทะเบียนได้"} <span className="code">{res?.reason_code}</span></p>
                </div>
              </div>
              <details className="disclosure" open>
                <summary>1  ข้อความที่อ่านได้ ({report.ocr.engine}) ความมั่นใจเฉลี่ย {report.ocr.mean_confidence ?? "—"}</summary>
                {report.ocr.lines.length === 0 ? <p className="muted">ไม่พบข้อความ ในระบบจริงจะขอถ่ายใหม่</p> : (
                  <div className="ocr-lines">{report.ocr.lines.map((line, i) => (
                    <div key={i} className={line.confidence < 0.6 ? "low" : ""}><span>{line.text}</span><span className="mono-num">{line.confidence.toFixed(2)}</span></div>
                  ))}</div>
                )}
                {report.ocr.dropped_low_confidence > 0 && <p className="small muted">ตัดบรรทัดความมั่นใจต่ำออก {report.ocr.dropped_low_confidence} บรรทัด</p>}
              </details>
              <details className="disclosure" open={Boolean(fields)}>
                <summary>2  ข้อมูลผู้รับ (Gemini){report.extraction ? ` · ${report.extraction.status}` : ""}</summary>
                {!useAi && !report.extraction && <p className="muted">ปิดการใช้ Gemini ไว้</p>}
                {report.ai_error && <p className="field-error">Gemini ใช้ไม่ได้: {report.ai_error} ตรวจ ai/.env บนคอม</p>}
                {fields && <dl className="facts">{Object.entries(fields).map(([key, value]) => (
                  <div key={key}><dt>{fieldLabels[key] ?? key}</dt><dd>{Array.isArray(value) ? (value.length ? value.join(", ") : "—") : String(value ?? "—")}</dd></div>))}</dl>}
                {report.extraction && report.extraction.grounding_issues.length > 0 && <p className="field-error">ค่าที่ไม่พบในข้อความ OCR: {report.extraction.grounding_issues.join(", ")}</p>}
              </details>
              <details className="disclosure">
                <summary>3  เทียบกับทะเบียน</summary>
                {res ? <dl className="facts">
                  <div><dt>ผล</dt><dd>{res.outcome}</dd></div>
                  <div><dt>ห้อง / ชั้น</dt><dd>{res.resolved_room ?? "—"} / {res.resolved_floor ?? "—"}</dd></div>
                  <div><dt>ทะเบียน</dt><dd>{report.registry}</dd></div>
                </dl> : <p className="muted">ยังไม่มีผล</p>}
                <p className="small muted">เตรียมภาพ {seconds(report.timings_ms.preprocess)} · OCR {seconds(report.timings_ms.ocr)} · AI {seconds(report.timings_ms.ai)} · เทียบทะเบียน {seconds(report.timings_ms.resolve)}</p>
              </details>
            </>
          )}
        </section>
      </div>
    </>
  );
}

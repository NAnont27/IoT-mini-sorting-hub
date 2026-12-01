"use client";

import { useEffect, useState } from "react";
import { SectionHead } from "./ui";

// Live preview from Camera Module 3 on the Pi (/api/camera/snapshot.jpg). One JPEG at a time:
// the next request is scheduled only after the previous one loads or fails, so a slow Pi never
// builds a backlog.
const FPS_OPTIONS = [1, 2, 5] as const;

export function CameraCard({ title = "กล้องเหนือที่ชั่ง" }: { title?: string }) {
  const [running, setRunning] = useState(true);
  const [tick, setTick] = useState(0);
  const [settled, setSettled] = useState(0);
  const [fps, setFps] = useState<(typeof FPS_OPTIONS)[number]>(2);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(() => setTick((value) => value + 1), 1000 / fps);
    return () => window.clearTimeout(timer);
  }, [running, settled, fps]);

  async function explainFailure() {
    try {
      const response = await fetch("/api/camera/status", { cache: "no-store" });
      const data = (await response.json()) as { error?: string | null };
      setError(data.error || "โหลดภาพจากกล้องไม่ได้");
    } catch {
      setError("ติดต่อ backend ไม่ได้");
    }
  }

  return (
    <section className="card">
      <SectionHead title={title} aside={
        <div className="segmented" role="group" aria-label="อัตราภาพ">
          {FPS_OPTIONS.map((value) => (
            <button key={value} type="button" aria-pressed={running && fps === value} onClick={() => { setFps(value); setRunning(true); }}>{value} fps</button>
          ))}
          <button type="button" aria-pressed={!running} onClick={() => setRunning(false)}>หยุด</button>
        </div>
      } />
      {error && <div className="camera-empty">{error}<br />ตรวจว่ากล้องต่ออยู่และ CAMERA_ENABLED=1 ใน backend/.env</div>}
      {/* eslint-disable-next-line @next/next/no-img-element -- live JPEG from the backend, not a static asset */}
      <img
        src={`/api/camera/snapshot.jpg?t=${tick}`}
        alt="ภาพสดจากกล้องเหนือที่ชั่ง"
        className="camera-img"
        hidden={Boolean(error) || !loaded}
        onLoad={() => { setError(null); setLoaded(true); setSettled((value) => value + 1); }}
        onError={() => { void explainFailure(); setSettled((value) => value + 1); }}
      />
      {!error && !loaded && <div className="camera-empty">กำลังเชื่อมกล้อง…</div>}
    </section>
  );
}

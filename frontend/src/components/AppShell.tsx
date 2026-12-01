"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { HubProvider, stopBelt, useHub } from "@/lib/hub/HubProvider";
import { useTheme } from "@/lib/hub/useLocal";
import { Icon, type IconName } from "./Icon";

const NAV: { href: string; label: string; icon: IconName }[] = [
  { href: "/", label: "คัดแยก", icon: "parcel" },
  { href: "/setup", label: "ตั้งค่า", icon: "sliders" },
  { href: "/data", label: "ข้อมูล", icon: "chart" },
  { href: "/ocr-test", label: "ทดสอบ OCR", icon: "scan" },
];
const SETUP_SUB = [
  { hash: "sensors", label: "เซนเซอร์" }, { hash: "limits", label: "ขีดจำกัด" },
  { hash: "belt", label: "สายพาน" }, { hash: "pusher", label: "ตัวปัด" }, { hash: "mode", label: "โหมด" },
];

export function AppShell({ children }: { children: ReactNode }) {
  return <HubProvider><Shell>{children}</Shell></HubProvider>;
}

function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { snapshot, connected, connectionError, toast, dismissToast } = useHub();
  const [theme, toggleTheme] = useTheme();
  const [stopMessage, setStopMessage] = useState("");

  async function stop() {
    setStopMessage("กำลังหยุด…");
    try { await stopBelt(); setStopMessage("หยุดสายพานและพักรับกล่องแล้ว"); }
    catch { setStopMessage("หยุดไม่สำเร็จ ปิด Adapter 5V หรือพิมพ์ X ใน Serial"); }
    window.setTimeout(() => setStopMessage(""), 6000);
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = String(new FormData(event.currentTarget).get("q") ?? "").trim();
    router.push(q ? `/data?q=${encodeURIComponent(q)}` : "/data");
  }

  const errors = snapshot?.readiness_errors ?? [];
  const alerts = errors.length + (snapshot?.state === "FAULT" || snapshot?.state === "PAUSED_AI" ? 1 : 0);
  const mode = snapshot?.config.mode === "ai" ? "โหมด AI" : "โหมด BENCH";
  const current = NAV.find((item) => item.href === pathname) ?? NAV[0];

  return (
    <div className="shell">
      <aside className="sidebar" aria-label="เมนูหลัก">
        <Link href="/" className="brand"><span className="brand-mark" aria-hidden="true">A</span><span>Sorting Hub</span></Link>
        <div className="machine">
          <strong>Pi · ESP32</strong>
          <span><i className={`dot ${connected ? "dot-ok" : "dot-off"}`} />{connected ? "ออนไลน์" : "ออฟไลน์"} · {mode}</span>
        </div>
        <nav className="side-nav">
          {NAV.map((item) => (
            <div key={item.href}>
              <Link href={item.href} className={`nav-item ${pathname === item.href ? "is-active" : ""}`} aria-current={pathname === item.href ? "page" : undefined}>
                <Icon name={item.icon} />{item.label}
              </Link>
              {item.href === "/setup" && pathname === "/setup" && (
                <div className="nav-sub">{SETUP_SUB.map((sub) => <a key={sub.hash} href={`#${sub.hash}`}>{sub.label}</a>)}</div>
              )}
            </div>
          ))}
        </nav>
        <div className="side-foot">
          {stopMessage && <p className="stop-msg" role="status">{stopMessage}</p>}
          <button type="button" className="btn btn-stop btn-block" onClick={() => void stop()}><Icon name="stop" />หยุดสายพาน</button>
        </div>
      </aside>

      <div className="main-col">
        <header className="topbar">
          <span className="topbar-title">{current.label}</span>
          <form className="search" role="search" onSubmit={search}>
            <Icon name="search" size={18} />
            <input name="q" type="search" placeholder="ค้นหางาน เช่น JOB-3f9a" aria-label="ค้นหางาน" />
          </form>
          <div className="topbar-actions">
            <button type="button" className="icon-btn" onClick={toggleTheme} aria-label={theme === "dark" ? "เปลี่ยนเป็นโทนสว่าง" : "เปลี่ยนเป็นโทนมืด"}>
              <Icon name={theme === "dark" ? "sun" : "moon"} />
            </button>
            <Link href={snapshot?.state === "FAULT" || snapshot?.state === "PAUSED_AI" ? "/" : "/setup#sensors"} className="icon-btn bell"
              aria-label={alerts ? `มี ${alerts} เรื่องที่ต้องดู` : "ไม่มีเรื่องที่ต้องดู"}>
              <Icon name="bell" />{alerts > 0 && <span className="badge">{alerts}</span>}
            </Link>
            <span className={`ready-chip ${!connected || errors.length ? "is-warn" : "is-ok"}`}>{!connected ? "ออฟไลน์" : errors.length ? `ต้องแก้ ${errors.length}` : "พร้อม"}</span>
            <button type="button" className="btn btn-stop btn-compact topbar-stop" onClick={() => void stop()}><Icon name="stop" size={18} />หยุด</button>
          </div>
        </header>

        {!connected && connectionError && (
          <div className="global-banner banner-danger" role="alert">ติดต่อเครื่องไม่ได้ ค่าบนจออาจเก่า ตรวจว่า Pi เปิดอยู่และอยู่ในเครือข่ายเดียวกัน <small>({connectionError})</small></div>
        )}
        {snapshot?.skip_sensor_checks && (
          <div className="global-banner banner-warn" role="status">โหมดทดสอบ: ข้ามการตรวจเซนเซอร์อยู่ (BENCH_SKIP_SENSOR_CHECKS) ห้ามใช้ผลเป็นหลักฐาน</div>
        )}

        <main className="content" id="main">{children}</main>
      </div>

      <nav className="tabbar" aria-label="เมนูหลัก">
        {NAV.map((item) => (
          <Link key={item.href} href={item.href} className={pathname === item.href ? "is-active" : ""} aria-current={pathname === item.href ? "page" : undefined}>
            <Icon name={item.icon} /><span>{item.label}</span>
          </Link>
        ))}
      </nav>

      {toast && (
        <div className={`toast toast-${toast.tone}`} role={toast.tone === "error" ? "alert" : "status"}>
          <span>{toast.text}</span>
          <button type="button" className="icon-btn" onClick={dismissToast} aria-label="ปิดข้อความ"><Icon name="close" size={16} /></button>
        </div>
      )}
    </div>
  );
}

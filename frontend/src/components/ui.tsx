import type { ReactNode } from "react";
import Link from "next/link";
import { Icon, type IconName } from "./Icon";
import { STEPS, binName } from "@/lib/hub/labels";
import type { TargetBin } from "@/types/hub";

/** Courier-label style sort code: the one bold element of the UI. */
export function SortCode({ bin, fault, size = "lg" }: { bin: TargetBin | null; fault?: boolean; size?: "lg" | "md" | "sm" }) {
  const label = fault ? "ระบบขัดข้อง" : bin ? `ช่อง ${bin} ${binName(bin)}` : "ยังไม่ได้ช่อง";
  return (
    <div className={`sortcode sortcode-${size} ${fault ? "is-fault" : bin ? `bin-${bin.toLowerCase()}` : "is-empty"}`}
      role="img" aria-label={label}>
      <b>{fault ? "!" : bin ?? ""}</b>
      <span>{fault ? "FAULT" : bin ? binName(bin) : "รอช่อง"}</span>
    </div>
  );
}

export function Stepper({ step, failedStep }: { step: number; failedStep?: number }) {
  return (
    <ol className="stepper" aria-label="ขั้นตอนของกล่องนี้">
      {STEPS.map((name, index) => {
        const failed = failedStep === index;
        const state = failed ? "failed" : index < step ? "done" : index === step ? "current" : "todo";
        return (
          <li key={name} className={`step step-${state}`} aria-current={state === "current" ? "step" : undefined}>
            <span className="step-dot">{failed ? "×" : state === "done" ? <Icon name="check" size={10} /> : null}</span>
            <span className="step-name">{name}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function StatCard({ icon, label, value, unit, status, tone = "ok", title }: {
  icon: IconName; label: string; value: string; unit?: string; status?: string; tone?: "ok" | "warn" | "bad" | "muted"; title?: string;
}) {
  return (
    <article className="card stat" title={title}>
      <div className="stat-top"><span className="icon-tile"><Icon name={icon} /></span>{status && <span className={`stat-status tone-${tone}`}>{status}</span>}</div>
      <p className="stat-label">{label}</p>
      <p className={`stat-value ${tone === "warn" ? "tone-warn" : tone === "bad" && value !== "—" ? "tone-bad" : ""}`}>{value}{unit && <small> {unit}</small>}</p>
    </article>
  );
}

export function Banner({ tone, children, action }: { tone: "danger" | "warn" | "info"; children: ReactNode; action?: { href: string; label: string } }) {
  return (
    <div className={`banner banner-${tone}`} role={tone === "danger" ? "alert" : "status"}>
      <Icon name={tone === "info" ? "sensor" : "alert"} size={18} />
      <div className="banner-text">{children}</div>
      {action && <Link className="banner-action" href={action.href}>{action.label}</Link>}
    </div>
  );
}

/** Reason under a control that cannot be used right now (never a silent disabled button). */
export function Why({ children }: { children: ReactNode }) {
  return <p className="why">{children}</p>;
}

export function SectionHead({ title, aside, id }: { title: string; aside?: ReactNode; id?: string }) {
  return <div className="section-head"><h2 id={id}>{title}</h2>{aside}</div>;
}

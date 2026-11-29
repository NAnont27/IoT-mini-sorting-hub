"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api/client";
import type { Job, JobPage } from "@/types/hub";

const PAGE_SIZE = 10;

export function JobsPanel() {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [page, setPage] = useState(1);

  const current = Math.min(page, pages);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const data = await api<JobPage>(`/api/jobs?q=${encodeURIComponent(search)}&page=${page}&page_size=${PAGE_SIZE}`, undefined, controller.signal);
        if (!controller.signal.aborted) {
          setJobs(data.items); setTotal(data.total); setPages(data.pages); setError("");
          if (data.page !== page) setPage(data.page);
        }
      } catch (error) {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "โหลดรายการไม่ได้");
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(poll, 5000);
      }
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [search, revision, page]);

  return <section className="panel">
    <div className="section-heading"><div><p className="eyebrow">JOB LOG</p><h2>ประวัติการคัดแยก</h2></div><span className="summary-chip ready">{total} รายการ</span></div>
    <form className="actions" onSubmit={(e) => { e.preventDefault(); setSearch(query); setPage(1); setRevision((n) => n + 1); }}>
      <label className="grow">ค้นหางาน <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="job_id / ชื่อ / ห้อง / ข้อมูลในงาน" /></label>
      <button type="submit">ค้นหา</button>
    </form>
    {error && <p role="alert" className="error">{error} · รายการด้านล่างอาจเป็นข้อมูลเก่า</p>}
    <div className="table-scroll"><table>
      <thead><tr><th>เวลา</th><th>งาน / โหมด</th><th>ช่อง</th><th>ผล</th><th>เหตุผล</th></tr></thead>
      <tbody>{jobs.map((job) => <tr key={job.job_id}>
        <td>{new Date(job.created).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" })}</td>
        <td><code>{job.job_id}</code><br /><small>{job.mode.toUpperCase()}</small></td>
        <td>{job.target_bin ?? "—"}</td><td><span className="status-pill">{job.result ?? job.state}</span></td><td>{job.reason ?? "—"}</td>
      </tr>)}</tbody>
    </table></div>
    {pages > 1 && <div className="actions" style={{ justifyContent: "center", alignItems: "center" }}>
      <button type="button" className="button secondary" disabled={current <= 1} onClick={() => setPage(1)}>«</button>
      <button type="button" className="button secondary" disabled={current <= 1} onClick={() => setPage(current - 1)}>‹ ก่อนหน้า</button>
      <span>หน้า {current} / {pages} · แสดง {(current - 1) * PAGE_SIZE + 1}–{(current - 1) * PAGE_SIZE + jobs.length} จาก {total}</span>
      <button type="button" className="button secondary" disabled={current >= pages} onClick={() => setPage(current + 1)}>ถัดไป ›</button>
      <button type="button" className="button secondary" disabled={current >= pages} onClick={() => setPage(pages)}>»</button>
    </div>}
    {!jobs.length && !error && <p className="muted">ยังไม่มีรายการ</p>}
  </section>;
}

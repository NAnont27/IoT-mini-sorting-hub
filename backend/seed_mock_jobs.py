"""Seed MOCK job rows into backend/data/hub.sqlite3 for demo/UI testing only.

Every row has job_id "MOCK-..." and detail.mock = true, so it is never evidence of a real run
(AGENTS.md: results must come from the state machine). Remove them with --clear.

    python backend/seed_mock_jobs.py            # add 40 mock jobs over the last 7 days
    python backend/seed_mock_jobs.py --count 60 --days 3
    python backend/seed_mock_jobs.py --clear    # delete only MOCK- rows
"""
import argparse
import csv
import json
import random
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DB = ROOT / "data" / "hub.sqlite3"
REGISTRY = ROOT.parent / "ai" / "fixtures" / "registry_demo.csv"
A_MAX_FLOOR = 3

FAULTS = ["TRANSFER_TIMEOUT", "HEIGHT_EXCEEDS_LIMIT", "ANGLE_TIMEOUT", "RETURN_ANGLE_TIMEOUT",
          "PASSAGE_OR_CLEAR_TIMEOUT", "COMMAND_TIMEOUT", "DRIVE_WRONG_DIRECTION"]
HOLD_REASONS = ["HOLD_ROOM_NOT_IN_REGISTRY", "HOLD_NAME_AMBIGUOUS", "HOLD_NO_RESOLVABLE_FLOOR",
                "HOLD_CONFLICT_ROOM_NAME"]
RESOLVED_REASONS = ["RESOLVED_ROOM_AND_NAME", "RESOLVED_ROOM_AND_NAME", "RESOLVED_ROOM",
                    "RESOLVED_NAME"]


def floors():
    # The Pi has no ai/ folder (OCR/AI runs on the PC, D026): fall back to floors 1-6.
    if not REGISTRY.exists():
        return [1, 2, 3, 4, 5, 6]
    with REGISTRY.open(encoding="utf-8-sig", newline="") as fh:
        return [int(row["floor"]) for row in csv.DictReader(fh)]


def make_job(rng, when, floor_pool, n):
    mode = rng.choice(["ai", "ai", "ai", "bench"])
    job = {"job_id": f"MOCK-{when:%m%d}-{rng.getrandbits(24):06x}", "created": when.isoformat(), "mode": mode,
           "mock": True, "passage_simulated": True, "destination_sensed": False,
           "weight_g": round(rng.uniform(60, 900), 1), "height_mm": round(rng.uniform(30, 140), 1),
           "vision_attempt": 1, "tray_seen": True}
    roll = rng.random()
    if roll < 0.10:
        job.update(state="FAULT", result="FAULT", reason=rng.choice(FAULTS), target_bin=None)
        if job["reason"] == "HEIGHT_EXCEEDS_LIMIT":
            job["height_mm"] = round(rng.uniform(181, 230), 1)
        return job, rng.randint(20, 90)
    if roll < 0.13:
        job.update(state="COMPLETE", result="ABORTED", reason="OPERATOR_CLEARED", target_bin=None)
        return job, rng.randint(30, 120)
    if mode == "bench":
        target = rng.choice(["A", "A", "B", "B", "HOLD"])
        job.update(target_bin=target, reason="BENCH_PASSAGE_SIMULATED")
    elif roll < 0.30:
        target = "HOLD"
        job["vision_attempt"] = rng.choice([1, 2])
        job["vision_result"] = {"job_id": job["job_id"], "vision_attempt": job["vision_attempt"],
                                "outcome": "HOLD", "target_bin": "HOLD",
                                "reason_code": rng.choice(HOLD_REASONS),
                                "registry_version": "demo-v1", "a_max_floor": A_MAX_FLOOR}
        job.update(target_bin=target, reason=job["vision_result"]["reason_code"])
    else:
        floor = rng.choice(floor_pool)
        target = "A" if floor <= A_MAX_FLOOR else "B"
        job["vision_result"] = {"job_id": job["job_id"], "vision_attempt": 1,
                                "outcome": "RESOLVED", "target_bin": target,
                                "reason_code": rng.choice(RESOLVED_REASONS),
                                "tracking_id": f"TH{rng.randint(10**10, 10**11 - 1)}"
                                if rng.random() < 0.7 else None,
                                "registry_version": "demo-v1", "a_max_floor": A_MAX_FLOOR,
                                "resolved_floor": floor}
        job.update(target_bin=target, reason="AI_WITH_PASSAGE_SIMULATED")
    job.update(state="COMPLETE", result="HOLD_DELIVERED" if target == "HOLD" else "SORTED_" + target)
    return job, rng.randint(12, 45)


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--count", type=int, default=40)
    parser.add_argument("--days", type=int, default=7)
    parser.add_argument("--seed", type=int, default=None)
    parser.add_argument("--clear", action="store_true", help="delete MOCK- rows and exit")
    args = parser.parse_args()

    DB.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(DB)
    db.execute("""CREATE TABLE IF NOT EXISTS jobs (
        job_id TEXT PRIMARY KEY, created TEXT, updated TEXT, mode TEXT,
        state TEXT, target_bin TEXT, result TEXT, reason TEXT, detail TEXT)""")
    if args.clear:
        removed = db.execute("DELETE FROM jobs WHERE job_id LIKE 'MOCK-%'").rowcount
        db.commit()
        print(f"removed {removed} mock jobs from {DB}")
        return

    rng = random.Random(args.seed)
    pool = floors()
    now = datetime.now(timezone.utc)
    rows = []
    for n in range(1, args.count + 1):
        # Office hours in Bangkok (UTC+7): 08:00-20:00 local = 01:00-13:00 UTC.
        day = now - timedelta(days=rng.randint(0, max(args.days - 1, 0)))
        when = day.replace(hour=rng.randint(1, 12), minute=rng.randint(0, 59),
                           second=rng.randint(0, 59), microsecond=0)
        if when > now:
            when -= timedelta(days=1)
        job, duration = make_job(rng, when, pool, n)
        updated = (when + timedelta(seconds=duration)).isoformat()
        rows.append((job["job_id"], job["created"], updated, job["mode"], job["state"],
                     job.get("target_bin"), job["result"], job["reason"],
                     json.dumps(job, ensure_ascii=False)))
    db.executemany("INSERT OR REPLACE INTO jobs VALUES(?,?,?,?,?,?,?,?,?)", rows)
    db.commit()
    print(f"added {len(rows)} mock jobs to {DB}")
    for result in sorted({r[6] for r in rows}):
        print(f"  {result}: {sum(1 for r in rows if r[6] == result)}")


if __name__ == "__main__":
    main()

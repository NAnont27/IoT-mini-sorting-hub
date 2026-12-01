export type TargetBin = "A" | "B" | "HOLD";
export type AnglePoint = TargetBin | "HOME";
export type Metric = "weight_g" | "height_mm" | "angle_deg" | "light_lux";

export interface HubConfig extends Record<string, unknown> {
  mode: "bench" | "ai";
  max_weight_g: number | null;
  max_height_mm: number | null;
  min_light_lux?: number | null;
  target_angles_deg: Partial<Record<AnglePoint, number | null>>;
}

export interface Job extends Record<string, unknown> {
  job_id: string;
  created: string;
  mode: string;
  state: string;
  target_bin?: TargetBin | null;
  result?: string | null;
  reason?: string | null;
}

export interface JobPage {
  items: Job[];
  total: number;
  page: number;
  page_size: number;
  pages: number;
}

export interface HubSnapshot {
  state: string;
  paused: boolean;
  job: Job | null;
  readiness_errors: string[];
  latest: Record<string, Record<string, unknown>>;
  config: HubConfig;
  influx_status: string;
  pending_command: Record<string, unknown> | null;
  drive?: { speed: number; point: string | null; manual_goto: string | null; error: string | null };
  stage?: { age_s: number; timeout_s: number | null } | null;
  ages_s?: Record<string, number>;
  skip_sensor_checks?: boolean;
  worker_seen_s?: number | null;
}

export type ResultKey = "SORTED_A" | "SORTED_B" | "HOLD_DELIVERED" | "FAULT" | "ABORTED";
export type SummaryCounts = Record<ResultKey | "total" | "mock", number>;
export interface JobSummary { today: SummaryCounts; all: SummaryCounts }

export interface History {
  source: string;
  points: { time: string; value: number }[];
}

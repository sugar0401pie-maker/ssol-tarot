// 관리자 화면 '참여·공유' 표(owner 2026-12-03). 숫자는 tarot_daily_counts(날짜별 숫자만, 2026-12-03 배포일부터 쌓임).
import { ENGAGE_ROWS } from "../tarot-glue/track.ts";
import type { DailyCount } from "./funnel.ts";

export type EngageRow = { metric: string; label: string; day: number; week: number; total: number; ofPage1: number | null };

/** 그 날·그 날까지 7일·처음부터 그 날까지. 쪽 도달 줄은 누적 1쪽 대비 비율(끝까지 열람 비율 보기). */
export function buildEngage(rows: DailyCount[], day: string, weekDays: string[]): EngageRow[] {
  const sum = (m: string, pred: (d: string) => boolean) => rows.filter((r) => r.metric === m && pred(r.day)).reduce((s, r) => s + (Number(r.value) || 0), 0);
  const p1 = sum("page_1", (d) => d <= day);
  const pp4 = sum("paid_page_4", (d) => d <= day);
  return ENGAGE_ROWS.map(({ metric, label }) => {
    const total = sum(metric, (d) => d <= day);
    const base = metric.startsWith("paid_page_") ? pp4 : metric.startsWith("page_") ? p1 : 0;
    return { metric, label, day: sum(metric, (d) => d === day), week: sum(metric, (d) => weekDays.includes(d)), total, ofPage1: base ? Math.round((total / base) * 1000) / 10 : null };
  });
}

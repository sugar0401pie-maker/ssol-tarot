import { test } from "node:test";
import assert from "node:assert/strict";
import { trackMetrics, isShareUtm, ENGAGE_ROWS } from "./track.ts";
import { buildEngage } from "../admin/engage.ts";

test("참여 기록: 허용된 것만 숫자 이름으로(owner 2026-12-03)", () => {
  assert.deepEqual(trackMetrics({ event: "page", page: 3, paid: false }), ["page_3"]);
  assert.deepEqual(trackMetrics({ event: "page", page: 10, paid: true }), ["page_10", "paid_page_10"]);
  assert.deepEqual(trackMetrics({ event: "page", page: 11 }), []);
  assert.deepEqual(trackMetrics({ event: "page", page: "2; drop" }), []);
  assert.deepEqual(trackMetrics({ event: "share", channel: "kakao" }), ["share_kakao"]);
  assert.deepEqual(trackMetrics({ event: "share", channel: "evil" }), []);
  for (const e of ["share_click", "challenge_click", "sowella_click", "lantern_click"]) assert.deepEqual(trackMetrics({ event: e }), [e]);
  assert.deepEqual(trackMetrics({ event: "visit" }), []);
  assert.deepEqual(trackMetrics(null), []);
  assert.equal(isShareUtm({ medium: "share" }), true);
  assert.equal(isShareUtm({ medium: "cpc" }), false);
});

test("마이그레이션 허용 목록이 코드가 만드는 이름을 모두 받는다", async () => {
  const fs = await import("node:fs");
  const sql = fs.readFileSync(new URL("../../supabase/migrations/20261203000000_tarot_daily_counts_engage.sql", import.meta.url), "utf8");
  const listed = [...sql.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
  for (const { metric } of ENGAGE_ROWS) assert.ok(listed.includes(metric) || /^(paid_)?page_([1-9]|10)$/.test(metric), metric);
});

test("관리자 참여 표: 그 날·7일·누적·1쪽 대비 비율", () => {
  const rows = [
    { day: "2026-12-03", metric: "page_1", value: 100 },
    { day: "2026-12-03", metric: "page_10", value: 20 },
    { day: "2026-12-02", metric: "page_1", value: 100 },
    { day: "2026-12-03", metric: "paid_page_4", value: 10 },
    { day: "2026-12-03", metric: "paid_page_10", value: 7 },
    { day: "2026-12-03", metric: "share_kakao", value: 5 },
  ];
  const e = buildEngage(rows, "2026-12-03", ["2026-12-02", "2026-12-03"]);
  const g = (m: string) => e.find((r) => r.metric === m)!;
  assert.equal(g("page_1").total, 200);
  assert.equal(g("page_10").ofPage1, 10);
  assert.equal(g("paid_page_10").ofPage1, 70);
  assert.equal(g("share_kakao").day, 5);
  assert.equal(g("share_kakao").ofPage1, null);
});

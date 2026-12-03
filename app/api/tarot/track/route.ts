import { countEvent, type EngageMetric } from "@/lib/server/counters";
import { readJson } from "@/lib/server/http";
import { trackMetrics } from "@/lib/tarot-glue/track";

// 결과 화면 참여 기록(owner 2026-12-03): 쪽 도달·공유 클릭·공유 경로·챌린지·쏘웰라·풍등. 날짜별 숫자만 1 올린다.
// 이름은 허용 목록(trackMetrics)으로만 만든다. 누구나 부를 수 있어 '대략의 숫자'. 실패해도 화면에는 영향 없음.
export async function POST(req: Request) {
  const metrics = trackMetrics((await readJson(req)) as Record<string, unknown> | null) as EngageMetric[];
  await Promise.all(metrics.map((m) => countEvent(m)));
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}

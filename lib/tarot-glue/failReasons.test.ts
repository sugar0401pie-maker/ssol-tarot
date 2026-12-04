import { test } from "node:test";
import assert from "node:assert/strict";
import { scrubReason, storyApplyReasons } from "./failReasons.ts";

test("D 탈락 이유를 규칙 이름으로", () => {
  assert.deepEqual(storyApplyReasons("not json"), ["JSON 형식 아님"]);
  const r = storyApplyReasons(JSON.stringify({ story: "한 문단뿐이에요.", apply: "짧아요." }));
  assert.ok(r.includes("이야기 문단 수 1(2여야)"));
  assert.ok(r.some((x) => x.startsWith("장면 4자")));
  assert.ok(r.includes("장면 표지('카드를 종합하면') 없음"));
});

test("로그용: 따옴표 안 글(선택지 이름 등)은 지움", () => {
  assert.equal(scrubReason("direction.lean이 선택지 이름 '회사에 남기'로 시작하지 않음"), "direction.lean이 선택지 이름 …로 시작하지 않음");
  assert.equal(scrubReason("direction.flow.body에 시점(개월 수 또는 원문 기한) 없음"), "direction.flow.body에 시점(개월 수 또는 원문 기한) 없음");
});

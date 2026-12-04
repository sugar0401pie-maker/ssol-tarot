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

test("D 금지어·제안 어미를 낱말까지 짚음", () => {
  const p1 = "그동안 마음을 다잡으려 애써 왔어요. 그래서 지금은 조금 지쳐 있어요.".padEnd(90, "요") + ".";
  const r = storyApplyReasons(JSON.stringify({ story: "그동안 꾹 참아 왔어요. 지금도 꾹 참아야 해요 같은 마음이 남아 있어요. 그래서 조금 지쳐 있어요.\n\n앞으로는 한 걸음씩 천천히 나아가 보세요. 그렇게 가는 길이 조금씩 열리는 흐름이에요. 마음이 가벼워지는 쪽으로 기울어 가요.", apply: "카드를 종합하면 " + p1 + " 장면이 그려져요. 마지막 문장이에요." }));
  assert.ok(r.some((x) => x.includes("금지어 '참아야 해요'")), r.join(" / "));
  assert.ok(r.some((x) => x.includes("제안 어미 '보세요'")), r.join(" / "));
});

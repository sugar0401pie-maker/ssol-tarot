import { test } from "node:test";
import assert from "node:assert/strict";
import { isNewYear, themeText, themeCopy, NEWYEAR_PROMPT_ADDENDUM } from "./newYear.ts";

test("기간: 2026-12-04 ~ 2027-01-31(한국 시간)까지만 켜짐", () => {
  assert.equal(isNewYear(new Date("2026-12-03T23:59:00+09:00")), false);
  assert.equal(isNewYear(new Date("2026-12-04T12:00:00+09:00")), true);
  assert.equal(isNewYear(new Date("2027-01-31T23:59:59+09:00")), true);
  assert.equal(isNewYear(new Date("2027-02-01T00:00:00+09:00")), false);
});

test("자리 이름·기간 말 바꾸기(조사 포함)", () => {
  assert.equal(themeText("첫 번째 카드 · 지나온 길"), "첫 번째 카드 · 지나온 2026년");
  assert.equal(themeText("세 번째 카드 · 앞으로의 열쇠"), "세 번째 카드 · 2027년의 열쇠");
  assert.equal(themeText("지나온 길로 돌아가"), "지나온 2026년으로 돌아가");
  assert.equal(themeText("이 타로는 앞으로 약 6개월의 흐름을 봅니다."), "이 타로는 2027년 상반기의 흐름을 봅니다.");
  assert.equal(themeText("민지님의 앞으로 6개월과 ‘A / B’의 답"), "민지님의 2027년 상반기와 ‘A / B’의 답");
  assert.equal(themeText("앞으로 6개월이 이 카드에"), "2027년 상반기가 이 카드에");
  assert.equal(themeText("앞으로 6개월 동안"), "2027년 상반기 동안");
  assert.equal(themeText("사귄 지 6개월 됐어요"), "사귄 지 6개월 됐어요");
  assert.equal(themeText("카드가 가리키는 방향"), "카드가 가리키는 2027년의 방향");
  assert.equal(themeText("작심삼일 챌린지"), "새해 작심삼일 챌린지");
  assert.equal(themeText("앞으로 6개월의 앞으로의 열쇠(세 번째 카드)인"), "2027년의 열쇠(세 번째 카드)인");
  assert.equal(themeText("작심삼일 챌린지를 시작해요"), "작심삼일 챌린지를 시작해요");
  assert.equal(themeText("이 고민이 생기기까지, 나는 어떻게 해 왔을까?"), "2026년, 이 고민 앞에서 나는 어떻게 해 왔을까?");
});

test("화면 문구 덮어쓰기 + 금지어 없음", () => {
  const base = { intro: { title: "쏠 타로 하우스", sub: "옛 부제" }, pick: { slot_labels: ["지나온 길", "지금의 흐름", "앞으로의 열쇠"] }, share_card: { kakao_title: "내 앞으로의 열쇠는 ‘{card}’" } };
  const c = themeCopy(base);
  assert.equal(c.intro.title, "쏠 타로 하우스");
  assert.equal(c.intro.sub, "2027년을 여는 나의 신년 타로");
  assert.deepEqual(c.pick.slot_labels, ["지나온 2026년", "지금의 흐름", "2027년의 열쇠"]);
  assert.equal(c.share_card.kakao_title, "내 2027년의 열쇠는 ‘{card}’");
  const all = JSON.stringify(c);
  for (const w of ["예언", "운명", "맞힌다", "운세"]) assert.ok(!all.includes(w), w);
  assert.ok(NEWYEAR_PROMPT_ADDENDUM.includes("2027년의 열쇠"));
});

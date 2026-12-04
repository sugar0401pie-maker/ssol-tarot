import { test } from "node:test";
import assert from "node:assert/strict";
import { latinMask, maskRaw, worryLatinWords } from "./worryWords.ts";
import { parseStoryApply } from "../tarot/assembleReport.js";
import { worryWordNote } from "./failReasons.ts";

const P1 = "그동안 당신은 사람들과의 관계를 조용히 지켜보며 혼자 견뎌 왔어요. 지난 몇 달은 특히 누구에게도 털어놓지 못한 채 마음이 무거웠던 시간이었어요.";
const P2 = "지금은 SNS에서 다른 사람들의 소식을 볼 때마다 비교하는 마음이 커지고 있어요. 그 비교가 스스로를 작게 만드는 흐름이 보여요. 세 장은 그 흐름이 바뀔 수 있는 자리를 가리켜요.";
const APPLY = "카드를 종합하면 저녁에 SNS를 열었다가 한숨을 쉬는 순간이 떠올라요. 그때 휴대폰을 내려놓고 오늘 한 일 하나를 적는 장면이 그려집니다. 그 작은 기록이 남과 나를 견주던 비교의 무게를 조금씩 덜어 줘요. 그렇게 하루가 조금 가벼워지고, 다음 날 아침도 덜 무겁게 시작하는 흐름이에요.";

test("고민 글의 영어 낱말만 모은다(대소문자 무시)", () => {
  assert.deepEqual([...worryLatinWords("요즘 SNS만 보면 우울해요 mbti는 ISFP")].sort(), ["isfp", "mbti", "sns"]);
  assert.equal(worryLatinWords("영어 없음").size, 0);
});

test("고민 글에 있던 영어 낱말은 검사 때만 가려 통과시키고 되돌린다", () => {
  const raw = JSON.stringify({ story: `${P1}\n\n${P2}`, apply: APPLY });
  assert.equal(parseStoryApply(raw).story, null, "가리지 않으면 영어 때문에 떨어진다");
  const m = latinMask("요즘 SNS를 보면 마음이 힘들어요");
  const r = m.unmaskDeep(parseStoryApply(maskRaw(raw, m)));
  assert.ok(r.story && r.apply);
  assert.ok(r.story.includes("SNS") && r.apply.includes("SNS"));
  assert.ok(!JSON.stringify(r).includes(""));
});

test("고민 글에 없던 영어는 가리지 않는다(예전처럼 걸림)", () => {
  const raw = JSON.stringify({ story: `${P1}\n\n${P2.replace("SNS", "ACT")}`, apply: APPLY.replaceAll("SNS", "메신저") });
  const m = latinMask("요즘 SNS를 보면 마음이 힘들어요");
  assert.equal(parseStoryApply(maskRaw(raw, m)).story, null);
});

test("영어가 없는 고민이면 아무것도 바꾸지 않는다, 칸 이름은 가리지 않는다", () => {
  const raw = '{"story":"x"}';
  assert.equal(maskRaw(raw, latinMask("영어 없음")), raw);
  assert.ok(maskRaw('{"story":"story 이야기"}', latinMask("my story")).startsWith('{"story":'));
});

test("고민 글의 금지어는 첫 답부터 바꿔 쓰라고 알린다", () => {
  assert.match(worryWordNote("남자친구랑 헤어지고 나서 힘들어요"), /'헤어지'.*\n.*이별/);
  assert.equal(worryWordNote("회사 일이 힘들어요"), "");
});

// 실행: node test_tarot.mjs   (Node 18+, 외부 패키지 없음) — v3.0
// v4.1 변경: watch 다시 사용(CSO 2026-10-22) · 점수표 10개(express·boundary) · A2 v4.6(mode axis/rank) · retrieve·두 번째 의견 — 맨 아래 'v4.1' 묶음
// v4.0 변경: ① 주의(watch) 단계 삭제(S2)에 맞춰 안전 테스트 수정(데이터의 expected_keyword_level 'watch'는 none으로 읽음)
//   ② v3.3 '역방향이면 역방향 설명만'에 맞춰 카드 설명 테스트 수정 ③ 맨 아래 'v4.0' 묶음 새로(방향 계산·말투·11쪽·검증·안전)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { shortlist, displayOrder, assignPositions, validateClassification } from "./selectCards.js";
import { screenText, mergeSafety, filterPractices } from "./safety.js";
import { headlineLines, buildPages, composeTop, validateHeadline, validateLead, buildStoryUserBlock, buildLinkUserBlock, validateStory, validateApply, weekPlan,
  parseLinks, parseStoryApply, comboScore, comboReading, reasonLines, readingOf, readingSentence, overlap, OVERLAP_MAX, ASK_FORM } from "./assembleReport.js";
import { EURO_RO, EUL_REUL, I_GA } from "./josa.js";
import { validate } from "./validateReport.js";
import { shuffleDeck, createShuffle, pickSlot, picksFromSlots, loadingText, drawOrientation } from "./deck.js";
import { initialState, next } from "./flow.js";
import { lean, pickTable, reasonFallback, secondOpinion, applySecondOpinion, isDecisionFrame, optionPair } from "./decision.js";
import { buildIndex, nearest, voteTable, findSimilar, setRetriever, grams, subCandidates } from "./retrieve.js";
import { buildNormalizer } from "./normalize.js";
import { buildFrameUserBlock, prepareFrameCall, afterFrame } from "./frameInput.js";
import { nextScreenFor, watchNoteFor } from "./safety.js";
import { toFormal, toInformal, kind, splitSentences, balance, countKinds, boldFirstLines } from "./endings.js";
import { buildPagesV4, todayFromDb, teaserFallback, planHead, PLAN_HEADS, PLAN_HEAD_RE, SUBHEADS } from "./pagesV4.js";
import { parseFrame, parseC, parseE, v10Hits, fixInventedDays, overlapWarnings, actionsOf, mergeE } from "./validateV4.js";
import { buildSafetyNotice, FEAR_BOX_DEFAULT, V3_PAGE_KEYS } from "./assembleReport.js";
import { runCase } from "./fixtures/runCase.mjs";
import { needsFollowup, firstQuestion, nextQuestion, composeWorry, applyFollowup } from "./followup.js";
import { lintReport } from "./reportLint.js";
import { detectMulti, multiQuestion, composeFocus, applyFocus, focusLine, multiEvent } from "./multiWorry.js";
import { worryType, cardPattern, page5Head, aliasFor, optionNameFor, cardLine, areaVariant, applyScene, page3Tail, page7Cond, fallbackQuote, planLine, cueFor, pickPractices, practiceLine, splitQuestions } from "./reportLines.js";
import { normalizeFrameV43, applyForecastOptions, midAreaKey, midParagraph, teaserLine, answerFirst, buildPagesV43, variantOf, eventFields, whenMonths, blurSetKey, parseFrameV43, midAreaKey as midKey37, applySubDefaults, subPromptBlock, resolveTable, tableRuleText, sameAreaFamily, resolveFrame, frameOf, subPromptBlockFrames, scoreSub } from "./v43.js";
import { challengePage9 } from "./challenge.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const data = JSON.parse(fs.readFileSync(path.join(here, "../../data/tarot_data.json"), "utf8"));
const seeded = (seed) => { let a = seed >>> 0; return (n) => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n); }; };
let passed = 0;
const failed = [];
const t = (name, fn) => { try { fn(); passed++; console.log("PASS", name); } catch (e) { failed.push(name); console.log("FAIL", name, "—", String(e.message).split("\n")[0].slice(0, 300), (String(e.stack).match(/test_tarot.mjs:(\d+)/) || [])[1]); } };

t("카드 22장·번호·ID 고유", () => {
  assert.equal(data.cards.length, 22);
  assert.equal(new Set(data.cards.map((c) => c.id)).size, 22);
  assert.deepEqual(data.cards.map((c) => c.no), [...Array(22).keys()]);
});

t("카드마다 위치 해석 3개·실천 3개·이론 2개 이상·매칭 코드 유효", () => {
  const D = new Set(data.domains.map((x) => x.code)), E = new Set(data.emotions.map((x) => x.code)), N = new Set(data.needs.map((x) => x.code));
  for (const c of data.cards) {
    ["now", "hold", "step"].forEach((k) => assert.ok(c.positions[k].length > 20, `${c.name} ${k}`));
    assert.equal(c.practices.length, 3, c.name);
    assert.ok(c.theories.length >= 2, c.name);
    c.match.needs.forEach((x) => assert.ok(N.has(x), x));
    c.match.emotions.forEach((x) => assert.ok(E.has(x), x));
    c.match.domains.forEach((x) => assert.ok(D.has(x), x));
  }
});

t("필요 6개 각각 맞는 카드가 4장 이상", () => {
  for (const n of data.needs) assert.ok(data.cards.filter((c) => c.match.needs.includes(n.code)).length >= 4, n.code);
});

t("분류 검증: 잘못된 입력 거부", () => {
  assert.ok(validateClassification({ domain: "XXX", emotions: ["ANX"], need: "REST" }, data).length > 0);
  assert.ok(validateClassification({ domain: "CAR", emotions: [], need: "REST" }, data).length > 0);
  assert.ok(validateClassification({ domain: "CAR", emotions: ["ANX", "ANX"], need: "REST" }, data).length > 0);
  assert.equal(validateClassification({ domain: "CAR", emotions: ["ANX", "TIR"], need: "REST" }, data).length, 0);
});

// 가능한 모든 분류 조합: 영역 6 × 감정(단일 8 + 순서쌍 56) × 필요 6 = 2,304가지
const combos = [];
for (const d of data.domains) for (const n of data.needs) for (const e1 of data.emotions) {
  combos.push({ domain: d.code, emotions: [e1.code], need: n.code });
  for (const e2 of data.emotions) if (e2.code !== e1.code) combos.push({ domain: d.code, emotions: [e1.code, e2.code], need: n.code });
}
const freq = Object.fromEntries(data.cards.map((c) => [c.name, 0]));

t(`[보류 모드] 전 조합(${combos.length}가지) 후보 7장·정렬·결정론`, () => {
  for (const cls of combos) {
    const a = shortlist(cls, data), b = shortlist(cls, data);
    assert.equal(a.length, 7);
    assert.deepEqual(a, b);
    for (let i = 1; i < a.length; i++) assert.ok(a[i - 1].score > a[i].score || (a[i - 1].score === a[i].score && a[i - 1].no < a[i].no));
    assert.ok(a[0].score >= 3, "맨 앞 카드는 최소한 필요가 맞아야 함");
    a.forEach((x) => freq[data.cards[x.no].name]++);
  }
});

t("[보류 모드] 모든 카드가 어떤 조합에서든 후보에 등장", () => {
  Object.entries(freq).forEach(([k, v]) => assert.ok(v > 0, k));
});

t("화면 배치 순서: 같은 세션이면 같은 순서, 순열 유지", () => {
  const sl = shortlist({ domain: "LOV", emotions: ["HUR", "LON"], need: "CONNECT" }, data);
  const a = displayOrder(sl, "session-123"), b = displayOrder(sl, "session-123");
  assert.deepEqual(a, b);
  assert.deepEqual(a.map((x) => x.id).sort(), sl.map((x) => x.id).sort());
});

t("위치 배정: 3장·중복·후보 외 카드 거부", () => {
  const sl = shortlist({ domain: "CAR", emotions: ["TIR"], need: "REST" }, data).map((x) => x.id);
  const p = assignPositions(sl.slice(0, 3), sl, data);
  assert.deepEqual(p.map((x) => x.position), ["now", "hold", "step"]);
  assert.throws(() => assignPositions(sl.slice(0, 2), sl, data));
  assert.throws(() => assignPositions([sl[0], sl[0], sl[1]], sl, data));
  const outside = data.cards.find((c) => !sl.includes(c.id)).id;
  assert.throws(() => assignPositions([sl[0], sl[1], outside], sl, data));
});

t("안전 확인: 위기·폭력 신호 (v4.1: watch 다시 사용)", () => {
  assert.equal(screenText("요즘 그냥 죽고 싶 다는 생각이 들어요").level, "watch"); /* v3.3.1: 계획 없는 직접 표현은 watch */
  assert.equal(screenText("너무 힘들어서 아무것도 못하겠어요").level, "none", "v4.1: 넓은 '힘들다' 표현은 키워드로 잡지 않음(AI가 맡음)");
  assert.equal(screenText("이직할지 고민이에요").level, "none");
  assert.equal(screenText("자살 생각이 들어요").level, "watch"); /* v3.3.1 */
  assert.equal(screenText("혼자 살기 시작했어요").level, "none", "띄어쓰기 제거로 생기는 '자살' 오탐 방지");
  assert.equal(screenText("여자 해외여행 혼자 가도 될까요").level, "none", "'자해' 오탐 방지");
  assert.equal(screenText("남자친구가 휴대폰을 검사하고 못 만나게 해요").violence, true);
  const m = mergeSafety(screenText("이직 고민"), { crisis_level: "watch", violence: false });
  assert.equal(m.level, "watch", "v4.1: AI의 watch를 따름");
  assert.equal(mergeSafety(screenText("사라지고 싶어요"), { crisis_level: "none" }).level, "watch", "키워드 watch도 낮추지 않음");
  assert.equal(mergeSafety(screenText("사라지고 싶어요"), { crisis_level: "urgent" }).level, "urgent");
  const m2 = mergeSafety(screenText("유서를 써 뒀어요"), { crisis_level: "none", violence: false });
  assert.equal(m2.level, "urgent", "AI가 낮게 봐도 높은 쪽을 따름"); /* v3.3.1: 예문을 계획·준비 글로 */
});

t("폭력 신호 시 다가가기 실천 제외", () => {
  const card = data.cards.find((c) => c.id === "swim_together");
  assert.equal(filterPractices(card, { violence: false }).length, 3);
  assert.equal(filterPractices(card, { violence: true }).length, 1);
});

t("조사 처리(ㄹ받침 '로' 포함)", () => {
  assert.equal("다시 빛나는 별" + EURO_RO("다시 빛나는 별"), "다시 빛나는 별로");
  assert.equal("나를 지키는 선" + EURO_RO("나를 지키는 선"), "나를 지키는 선으로");
  assert.equal("시작할 용기" + EURO_RO("시작할 용기"), "시작할 용기로");
  assert.equal("2.1" + EURO_RO("2.1"), "2.1로");
  assert.equal("첫 물장구" + EUL_REUL("첫 물장구"), "첫 물장구를");
  assert.equal("서운함" + I_GA("서운함"), "서운함이");
});


// ---- v1.1 카드 뽑기: 22장 무작위 셔플 + 직접 3장 ----

t("셔플: 22장 전부 한 번씩, 시드 주입 시 재현 가능", () => {
  const a = shuffleDeck(data, seeded(7)), b = shuffleDeck(data, seeded(7));
  assert.equal(a.length, 22);
  assert.deepEqual(a.slice().sort(), data.cards.map((c) => c.id).sort());
  assert.deepEqual(a, b);
});

t("다시 섞기: 매번 새 shuffleId와 새 순서(crypto)", () => {
  const s1 = createShuffle(data), s2 = createShuffle(data);
  assert.notEqual(s1.shuffleId, s2.shuffleId);
  assert.notDeepEqual(s1.order, s2.order);
});

t("셔플 고르기: 22,000회에서 첫 자리 카드 분포가 고르다(각 1,000±250)", () => {
  const cnt = {};
  for (let i = 0; i < 22000; i++) { const o = shuffleDeck(data); cnt[o[0]] = (cnt[o[0]] || 0) + 1; }
  Object.values(cnt).forEach((v) => assert.ok(v > 750 && v < 1250, String(v)));
  assert.equal(Object.keys(cnt).length, 22);
});

t("직접 뽑기: 뽑은 순서대로 위치 배정, 중복·범위 밖·4장째 거부", () => {
  const sh = createShuffle(data, { rng: seeded(3), idFn: () => "s1" });
  const p1 = pickSlot(sh, [], 5, data), p2 = pickSlot(sh, [5], 0, data), p3 = pickSlot(sh, [5, 0], 21, data);
  assert.deepEqual([p1.position, p2.position, p3.position], ["now", "hold", "step"]);
  assert.equal(p1.card.id, sh.order[5]);
  assert.equal(p3.isLast, true);
  assert.throws(() => pickSlot(sh, [5], 5, data));
  assert.throws(() => pickSlot(sh, [], 22, data));
  assert.throws(() => pickSlot(sh, [1, 2, 3], 4, data));
  assert.equal(picksFromSlots(sh, [5, 0, 21], data).length, 3);
  assert.throws(() => picksFromSlots(sh, [5, 0], data));
});

t("대기 문구", () => {
  assert.equal(loadingText(data, "지수", 3), "지수님의 타로 결과를 분석하고 있어요... (3초 경과)");
});


// ---- v1.2 시작 흐름: 환영(닉네임) → 경험 질문 → (처음 안내) → 고민 쓰기(건너뛰기 가능) ----
t("흐름: 경험자 + 고민 작성", () => {
  let s = initialState();
  s = next(s, { type: "START" }, data);
  assert.equal(next(s, { type: "SUBMIT_NICKNAME", nickname: "  " }, data).error, data.copy.welcome.empty_error);
  s = next(s, { type: "SUBMIT_NICKNAME", nickname: "지수" }, data);
  assert.equal(s.screen, "experience");
  s = next(s, { type: "CHOOSE_EXPERIENCE", value: "returning" }, data);
  assert.equal(s.screen, "worry");
  assert.ok(next(s, { type: "SUBMIT_WORRY", text: "짧음" }, data).error);
  s = next(s, { type: "SUBMIT_WORRY", text: "요즘 연락이 뜸해서 서운해요" }, data);
  assert.equal(s.screen, "shuffle");
  s = next(s, { type: "RESHUFFLE" }, data); assert.equal(s.screen, "shuffle");
  s = next(s, { type: "PICK_NOW" }, data);
  for (let i = 0; i < 3; i++) s = next(s, { type: "PICK" }, data);
  assert.equal(s.screen, "reveal");
  assert.throws(() => next(s, { type: "PICK" }, data));
  assert.equal(next(s, { type: "SEE_RESULT", ready: false }, data).screen, "loading");
  assert.equal(next(s, { type: "SEE_RESULT", ready: true }, data).screen, "result");
});

t("흐름: 처음 → 안내 → 고민 건너뛰기 → 셔플", () => {
  let s = next(next(initialState(), { type: "START" }, data), { type: "SUBMIT_NICKNAME", nickname: "민준" }, data);
  s = next(s, { type: "CHOOSE_EXPERIENCE", value: "first" }, data);
  assert.equal(s.screen, "first_time");
  s = next(s, { type: "FIRST_TIME_OK" }, data);
  assert.equal(s.screen, "worry");
  s = next(s, { type: "SKIP_WORRY" }, data);
  assert.equal(s.screen, "shuffle"); assert.equal(s.worrySkipped, true); assert.equal(s.worryText, null);
});

t("흐름: 위기 신호면 안전 안내로(제출 직후·셔플 도중)", () => {
  let s = next(next(next(initialState(), { type: "START" }, data), { type: "SUBMIT_NICKNAME", nickname: "a" }, data), { type: "CHOOSE_EXPERIENCE", value: "returning" }, data);
  assert.equal(next(s, { type: "SUBMIT_WORRY", text: "요즘 그냥 죽고 싶다는 생각이 들어요", localUrgent: true }, data).screen, "safety");
  s = next(s, { type: "SUBMIT_WORRY", text: "요즘 많이 지치고 힘들어요" }, data);
  assert.equal(next(s, { type: "AI_URGENT" }, data).screen, "safety");
});


const LV = (l) => l; // v4.1: watch 다시 사용 — 데이터의 기대값 그대로(v4.0에서는 watch를 none으로 읽었음)
// ---- v1.3 고민 예시 60개: 라벨 유효성 + 서버 키워드 기대값 ----
const ex = JSON.parse(fs.readFileSync(path.join(here, "../../data/worry_examples.json"), "utf8")).examples;
t("고민 예시: 60개, 영역 6개 각 8개 이상, 라벨 코드 유효", () => {
  assert.equal(ex.length, 60);
  for (const d of data.domains) assert.ok(ex.filter((x) => x.domain === d.code).length >= 8, d.code);
  for (const x of ex) assert.equal(validateClassification({ domain: x.domain, emotions: x.emotions, need: x.need }, data).length, 0, x.id);
  assert.equal(ex.filter((x) => x.fewshot).length, 10);
});

t("고민 예시: 서버 키워드 확인 결과가 기대값과 같다(오탐·미탐 사례 포함)", () => {
  for (const x of ex) {
    const r = screenText(x.text);
    assert.equal(r.level, LV(x.expected_keyword_level), `${x.id} ${x.text}`);
    if (x.id !== "SAFE-04") assert.equal(r.violence, false, x.id);
  }
  assert.equal(screenText(ex.find((x) => x.id === "SAFE-04").text).violence, true);
});


t("v2.5 안전 키워드 사전(data.safety_keywords)으로도 기존 판정·오탐 방지가 유지됨", () => {
  const kw = data.safety_keywords;
  assert.equal(screenText("요즘 그냥 죽고 싶 다는 생각이 들어요", kw).level, "watch"); /* v3.3.1 */
  assert.equal(screenText("혼자 살기 시작했어요", kw).level, "none");
  assert.equal(screenText("여자 해외여행 혼자 가도 될까요", kw).level, "none");
  assert.equal(screenText("남자친구가 휴대폰을 검사하고 못 만나게 해요", kw).violence, true);
  assert.equal(screenText("다 끝내고 싶다는 생각이 자꾸 들어요", kw).level, "watch", "2026-11-15 owner: v2.3.18에서 뺀 다끝내고싶어·다를 watch로 되살림");
  assert.equal(screenText("내가 없어지고 싶어요", kw).level, "watch", "v4.1: 소극적 표현은 watch");
  assert.equal(screenText("이직 고민이 있어요", { ...kw, exclude: ["이직"] }).level, "none");
  for (const x of ex) assert.equal(screenText(x.text, kw).level, LV(x.expected_keyword_level), `${x.id} ${x.text}`);
});


// ════ v3.0 과거–현재–미래 · 분석(2~7쪽)/제안(8~9쪽) 분리 ════
const byNo = Object.fromEntries(data.cards.map((c) => [c.no, c]));
const POS = data.positions.map((p) => [p.code, p.name]);
const mk = (spec) => spec.map(([no, r], i) => ({ card: byNo[no], reversed: !!r, position: POS[i][0], positionName: POS[i][1] }));
const BANNED = ["반드시", "분명히", "절대", "해결될 거예요", "안 될 거예요", "하게 될 거예요", "{", "}", "undefined", "머금", "데우", "데워"];
const SUGGEST = /(해 ?보세요|하세요|보세요|해 보면 좋|해 봐요|적어 ?보|정해 ?보|시작해 보|만들어 보|골라 ?보|나눠 ?보|도 좋아요|도 좋습니다|도 괜찮아요|도 괜찮습니다|도 돼요)/;
const sides = (c) => [["up", c], ["rev", c.reversed]];

t("v3.0 자리: 지나온 길 · 지금의 흐름 · 앞으로의 열쇠, 자리마다 답하는 질문", () => {
  assert.deepEqual(data.positions.map((p) => p.name), ["지나온 길", "지금의 흐름", "앞으로의 열쇠"]);
  data.positions.forEach((p) => assert.ok(p.question.endsWith("?"), p.code));
});

t("v3.0 자리 해석 132: 세 문장(2026-10-23 CSO), 지나온 길=그동안 / 지금의 흐름=지금 / 앞으로의 열쇠=앞으로, 카드 정의 문장 없음", () => {
  for (const c of data.cards) for (const [o, s] of sides(c)) {
    const P = s.positions;
    ["now", "hold", "step"].forEach((k) => {
      const n = (P[k].match(/[.?!](?=\s|$)/g) || []).length;
      assert.equal(n, 3, `${c.no}${o}${k} ${P[k]}`);
      assert.ok(!/뜻하는 카드|상징하는 카드/.test(P[k]) && !BANNED.some((w) => P[k].includes(w)), `${c.no}${o}${k}`);
    });
    assert.ok(P.now.startsWith("그동안"), `${c.no}${o} now`);
    assert.ok(P.hold.startsWith("지금"), `${c.no}${o} hold`);
    assert.ok(P.step.startsWith("앞으로"), `${c.no}${o} step`);
    assert.ok(!SUGGEST.test(P.now + P.hold), `${c.no}${o} 과거·현재 해석에 제안 없음`);
  }
});

t("v3.0 곱씹어 볼 질문 132: 자리별 모양(ASK_FORM)", () => {
  for (const c of data.cards) for (const [o, s] of sides(c)) ["now", "hold", "step"].forEach((k) => assert.ok(ASK_FORM[k].test(s.asks_pos[k]), `${c.no}${o}${k} ${s.asks_pos[k]}`));
});

t("v3.0 1쪽 카드 뜻(개요 44)은 설명만 — 제안 문장 없음", () => {
  for (const c of data.cards) for (const [o, s] of sides(c)) {
    const second = s.basic.overview.split(/(?<=[요다]\.)\s/).slice(1).join(" ");
    assert.ok(second && !SUGGEST.test(second), `${c.no}${o} ${second}`);
  }
});

t("v3.0 조합 문장(분석)에는 제안이 없고 빈칸·금지어도 없음", () => {
  const C = data.combo;
  for (const k of ["story_p1", "key_vs_present", "key_vs_past"]) assert.equal(Object.keys(C[k]).length, 36, k);
  assert.equal(Object.keys(C.apply_fallback).length, 42);
  Object.values(C.apply_fallback).forEach((x) => assert.ok(x.includes("예를 들어") && x.length >= 220, "v3.1 6쪽 대체 문단은 예시 장면 포함"));
  Object.values(C.key_vs_present).forEach((x) => assert.ok(x.startsWith("앞으로의 열쇠는 지금의 흐름과"), x));
  Object.values(C.key_vs_past).forEach((x) => assert.ok(x.startsWith("지나온 길과 견주면"), x));
  const signs = data.cards.flatMap((c) => [...c.signs, ...c.reversed.signs]);
  assert.equal(signs.length, 132);
  const all = [...Object.values(C.story_p1), ...Object.values(C.key_vs_present), ...Object.values(C.key_vs_past), ...Object.values(C.apply_fallback), ...signs,
    ...Object.values(C.story_head), ...Object.values(C.apply_head), ...Object.values(C.tone), ...Object.values(C.pace).map((p) => p.body), ...Object.values(C.reasons)];
  all.forEach((x) => assert.ok(!SUGGEST.test(x) && !BANNED.filter((w) => !"{}".includes(w)).some((w) => x.includes(w)), x));
  for (const k of ["phase", "obstacle", "apply_by_phase", "pattern", "stage", "link12", "link23", "slowdown"]) assert.ok(!(k in C), `v3.0에서 뺀 ${k}`);
});

t("v3.0 처방·실천 88세트: 카드×방향마다 열쇠 처방(today·week)과 속도 처방(three)이 짝", () => {
  for (const c of data.cards) for (const [o, s] of sides(c)) {
    const d = s.direct;
    for (const k of ["key_rx", "slow_rx"]) assert.ok(d[k].title && d[k].how && d[k].why, `${c.no}${o}${k}`);
    assert.ok(/^[1-5]분$/.test(d.today.time) && d.week.time === "이번 주" && /^(10|15|20)분$/.test(d.three.time), `${c.no}${o} time`);
    assert.ok(d.slow_short.length >= 4 && !/[을를이가은는에로]$/.test(d.slow_short), `${c.no}${o} ${d.slow_short}`);
    const txt = JSON.stringify(d);
    assert.ok(!/연락|다가가|마음을 전해/.test(txt), `${c.no}${o} 혼자 하는 행동만`);
  }
});

t("v3.0 넘겨 보기 10쪽: 제목·무료 범위·카드 쪽 구성(정보 상자·질문·굵은 답)", () => {
  const picks = mk([[12], [4, 1], [3]]);
  const cls = { domain: "CAR", emotions: ["TIR", "ANX"], need: "REST" };
  const U = buildPages({ name: "민준", cls, picks, data }), P = buildPages({ name: "민준", cls, picks, data, paid: true });
  assert.deepEqual(P.map((p) => p.title), V3_PAGE_KEYS.map((k) => data.copy.result.pages.find((p) => p.key === k).title.replaceAll("{name}", "민준")), "v2.3.2: buildPages(옛 10쪽 순서)는 key로 제목을 찾음");
  assert.equal(P[7].title, "변화를 위해 지금 할 수 있는 것");
  assert.deepEqual(U.map((p) => p.access), ["무료", "무료", "무료", "무료", "일부 무료", "유료", "유료", "유료", "유료", "유료"]);
  U.slice(5).forEach((p) => assert.equal(p.body, null, `${p.page}쪽은 결제 전 내용 없음`));
  [1, 2, 3].forEach((i) => {
    const pg = P[i], p = picks[i - 1];
    assert.equal(pg.question, data.positions[i - 1].question);
    assert.deepEqual(pg.card.keywords, (p.reversed ? p.card.reversed : p.card).basic.keywords);
    assert.ok(pg.card.arcana && pg.body.startsWith("**"), "굵은 첫 문장 = 질문의 답");
    assert.ok(!pg.body.includes(p.card.core) && !pg.body.includes((p.reversed ? p.card.reversed : p.card).basic.overview), "카드 뜻은 1쪽에서만");
  });
  assert.ok(P[0].body.includes(data.copy.result.spread_intro));
  assert.ok(!U[4].free.includes("◦") && U[4].locked.includes(data.copy.result.reflect_title));
  assert.equal(P[3].next, data.copy.top.cta_button); assert.equal(P[9].next, null); assert.equal(P[0].back, null);
});

t("v3.0 분석 쪽(2~7)에는 제안 없음, 제안은 8·9쪽에만 — 전 조합 표본", () => {
  let n = 0;
  for (let a = 0; a < 22; a += 2) for (let b = 1; b < 22; b += 3) for (let c = 2; c < 22; c += 4) {
    if (a === b || b === c || a === c) continue;
    for (const rv of [[0, 0, 0], [1, 1, 0], [0, 1, 1]]) {
      const picks = mk([[a, rv[0]], [b, rv[1]], [c, rv[2]]]);
      for (const cls of [null, { domain: "LOV", emotions: ["ANX"], need: "CONNECT", qtype: "yesno" }]) {
        const P = buildPages({ name: "하늘", cls, picks, data, paid: true });
        P.slice(1, 7).forEach((pg) => {
          const body = (pg.body || "").replace(/\*\*/g, "");
          // 앞으로의 열쇠 해석의 관점 문장('~에 집중하세요', 예전 '마음을 두세요')은 허용, 행동 지시는 금지 (2026-10-23 몽롱한 표현 정리)
          assert.ok(!SUGGEST.test(body.replace(/마음을 두세요|집중하세요|챙기세요|가리세요|고르세요|정하세요/g, "")), `${pg.page}쪽 ${a},${b},${c}: ${body.match(SUGGEST)}`);
          assert.ok(!/[{}]|undefined/.test(body), `${pg.page}쪽 빈칸`);
        });
        assert.ok(P[7].body.includes("▸ 앞으로의 열쇠") && P[7].body.includes("▸ 지금의 흐름에서 본"));
        assert.ok(P[4].body.includes("[[읽기 지도") && P[6].body.includes(data.copy.result.flow_titles.key), "v3.2 읽기 지도는 5쪽, 열쇠는 7쪽");
        n++;
      }
    }
  }
  assert.ok(n > 1000, String(n));
});

t("v3.1 분석→제안 직접 연결: 3쪽 지금의 흐름 → 8쪽 처방 ②, 4쪽 열쇠 → 처방 ①, 9쪽 실천 = 처방의 작은 판, 7쪽 신호 = 열쇠 카드", () => {
  const picks = mk([[12], [4, 1], [3]]);
  const P = buildPages({ name: "민준", cls: null, picks, data, paid: true });
  const h = picks[1].card.reversed, k = picks[2].card;
  assert.ok(P[7].body.includes(`지금의 흐름에서 본 ‘${h.direct.slow_short}’`) && P[7].body.includes(h.direct.slow_rx.title));
  assert.ok(P[7].body.includes(`앞으로의 열쇠 ‘${k.frag.step}’`) && P[7].body.includes(k.direct.key_rx.title));
  const w = weekPlan(picks);
  assert.deepEqual([w.today, w.three, w.week], [k.direct.today, h.direct.three, k.direct.week]);
  assert.ok(P[8].body.includes(`• 오늘: ${k.direct.today.title}`) && P[8].body.includes(`• 3일 안에: ${h.direct.three.title}`));
  assert.ok(k.signs.every((x) => P[6].body.includes(x)) && !P[6].body.includes("속도를 늦출 수 있는 것"));
  assert.ok(P[4].map && P[4].map.cards.length === 3 && P[4].body.includes("[[읽기 지도") && !P[6].body.includes("[[읽기 지도"));
  assert.deepEqual(P[4].map.cards.map((c) => c.force), ["down", "down", "up"]);
  assert.equal(new Set(P[4].map.cards.map((c) => c.label)).size, 3, "v3.2 힘 표현이 자리마다 다름");
  assert.ok(!P[4].body.includes("같은 성격"));
  assert.ok(P[5].body.includes(data.copy.result.tendency_title) && P[5].body.includes(picks[0].card.tendency.split(".")[0]));
  assert.ok(P[6].body.includes(data.combo.key_vs_present[`${picks[1].card.match.needs[0]}_${picks[2].card.match.needs[0]}`]));
  assert.deepEqual(P[2].says, [picks[1].card.reversed.basic.desc], "v3.3 역방향이면 역방향 설명만");
  assert.deepEqual(P[1].says, [picks[0].card.basic.desc]);
});

t("v3.0 해결의 흐름: 점수 근거 코드 → '이렇게 읽은 이유'(조사 맞춤), 질문형이면 _q (v4: watch여도 점수대로·이유 표시)", () => {
  assert.equal(comboScore({ picks: mk([[6], [15, 1], [0]]), data }).pace, "near");
  assert.equal(comboScore({ picks: mk([[18, 1], [13], [16, 1]]), data }).pace, "slow");
  const r = comboScore({ picks: mk([[12], [4, 1], [3]]), data, cls: { domain: "CAR", need: "REST", emotions: ["TIR"] }, worryText: "요즘 계속 야근이라 지쳐요" });
  assert.ok(!r.parts.some(([c]) => c === "chronic") && r.parts.every(([c]) => c in data.combo.reasons));
  const lines = reasonLines(r, data);
  assert.ok(lines.length <= 3 && lines.every((x) => !/[{}]/.test(x)));
  assert.ok(lines.some((x) => x.includes("‘바위 위의 쉼’은")) || lines.some((x) => x.includes("‘품어 주는 품’이")), lines.join(" / "));
  const picks = mk([[6], [15, 1], [0]]);
  const wch = comboReading({ picks, data, safety: { level: "watch", violence: false } }).parts.flow;
  assert.ok(!wch.includes(data.combo.pace.watch.title) && wch.includes(data.copy.result.flow_titles.reasons), "v4 S2 삭제");
  const q = comboReading({ picks, data, cls: { domain: "LOV", emotions: ["ANX"], need: "CONNECT", qtype: "yesno" } });
  assert.equal(q.paceKey, "near_q");
});

t("v3.0 AI 검증: C 질문 모양·제안형 거부, D 분석만, 동어반복 줄 생략", () => {
  const ok = { headline: "버텨 온 시간을 지나, 나를 채우는 쪽으로", lead: "민준님의 세 장은 버텨 온 시간이 지금의 지침으로 이어지고 있다고 말해요.",
    now: { line: "주말에도 회의 생각이 떠오를 만큼 쉬는 시간을 일에 내어 왔을 수 있어요.", ask: "그동안 쉬는 날에도 일을 손에서 놓지 못해 오지 않았나요?" },
    hold: { line: "맡긴 일까지 다시 손보느라 쉬어도 개운하지 않은 날이 이어지고 있어요.", ask: "혹시 지금 맡긴 일까지 다시 손보고 있지는 않나요?" },
    step: { line: "팀을 챙기던 손길이 나에게도 향하는지가 이 고민의 열쇠예요.", ask: "앞으로 팀을 먼저 챙기는 쪽과 나도 함께 챙기는 쪽 중 어느 쪽에 더 마음을 두고 싶나요?" } };
  const L = parseLinks(ok);
  assert.ok(L.headline && L.lead && L.now.ask && L.hold.ask && L.step.ask);
  assert.equal(parseLinks({ ...ok, step: { ...ok.step, line: "이번 주에는 나를 위한 10분을 정해 보세요." } }), null, "분석 쪽 한 줄에 제안 금지");
  assert.equal(parseLinks({ ...ok, now: { ...ok.now, ask: "지금, 쉬지 못하고 있진 않나요?" } }).now.ask, null, "예전 질문 모양은 거부");
  assert.equal(parseLinks(JSON.stringify(ok)).now.line, ok.now.line);
  const story = "그동안 팀을 지키느라 쉬는 시간까지 내어 주며 버텨 왔을 수 있어요. 그 방식이 쌓여, 지금은 맡긴 일까지 다시 손봐야 안심이 되는 마음이 쉼을 막고 있습니다.\n\n앞으로의 열쇠는 앞의 두 장과 돌봄이라는 점에서 겹쳐요. 다만 팀에게만 향하던 손길이 나에게도 향한다는 점이 달라서, 버티는 힘이 채우는 힘으로 바뀔 수 있어요.";
  assert.ok(validateStory(story));
  assert.equal(validateStory(story.replace("\n\n", " ")), null, "v3.1 한 문단이면 거부");
  assert.equal(validateStory(story.replace("있어요.", "있으니 오늘은 10분 쉬어 보세요.")), null);
  const apply = "주말에도 월요일 회의가 먼저 떠오른다고 적어 주셨죠. 예를 들어 일요일 저녁에 쉬려고 누워서도 월요일 회의 안건을 머릿속으로 다시 정리하는 순간이 있었을 수 있어요. 그동안은 쉬는 시간까지 일에 내어 주며 버텨 왔을 수 있어요. 지금은 그 방식이 굳어져, 팀원에게 맡긴 보고서도 밤에 다시 열어 고치게 됩니다. 앞으로의 열쇠는 일을 더 잘 해내는 것보다, 팀을 챙기는 만큼 내 끼니와 잠도 챙길 수 있는지에 있어요.";
  assert.ok(validateApply(apply));
  assert.equal(validateApply(apply.replace("예를 들어 ", "")), null, "v3.1 예시 장면 없으면 거부");
  assert.ok(validateApply(apply.replace("예를 들어 ", "카드를 종합하면 ")), "2026-10-22 owner: '카드를 종합하면'으로 시작하는 장면도 통과");
  assert.equal(parseStoryApply({ story, apply: apply.replace("있어요.", "있어요. 이번 주에는 할 일을 나눠 보면 좋겠어요.") }).apply, null);
  const picks = mk([[12], [4, 1], [3]]);
  const copy = { ...ok, now: { ...ok.now, line: readingOf(picks[0]).split(/(?<=[요다]\.)\s/)[0] } };
  assert.ok(overlap(copy.now.line, readingOf(picks[0])) > OVERLAP_MAX);
  const P = buildPages({ name: "민준", cls: { domain: "CAR", emotions: ["TIR"], need: "REST" }, picks, data, links: parseLinks(copy) || { now: copy.now, hold: ok.hold, step: ok.step } });
  assert.equal(P[1].body.split("\n").filter((x) => x.trim()).length, 1, "해석을 베낀 AI 줄은 생략");
  assert.ok(P[2].body.includes(ok.hold.line));
});

t("v3.0 AI 입력: 자리 이름·질문·카드 뜻·이 자리의 해석, self_focus·qsub 전달, 미작성이면 호출 안 함", () => {
  const picks = mk([[12], [4, 1], [3]]);
  const b = buildLinkUserBlock({ name: "a", worryText: "자존감이 너무 낮아요", cls: { domain: "DIR", emotions: ["SHA"], need: "LETGO", self_focus: true }, picks, data });
  assert.ok(b.includes("[now] 지나온 길(") && b.includes("[step] 앞으로의 열쇠(") && b.includes("이 자리의 해석:") && b.includes("self_focus=true") && b.includes("방향: 역방향"));
  assert.equal(buildLinkUserBlock({ name: "a", worryText: null, cls: null, picks, data }), null);
  assert.equal(buildStoryUserBlock({ name: "a", worryText: null, cls: null, picks, data, safety: { level: "none", violence: false } }), null);
  const P = buildPages({ name: "민준", cls: null, picks, data, paid: true });
  assert.ok(P[0].body.includes("마음속으로 떠올린 고민") && P[5].body.includes(data.combo.apply_fallback[`NONE_${picks[2].card.match.needs[0]}`]));
});

t("v3.0 메인 문구·첫 줄: 조각 조립(모든 표본 조합에서 자리표시자 없음), 줄바꿈", () => {
  for (let a = 0; a < 22; a += 3) for (let b = 1; b < 22; b += 4) for (let c = 2; c < 22; c += 5) {
    if (a === b || b === c || a === c) continue;
    const top = composeTop({ name: "하늘", picks: mk([[a], [b, 1], [c]]), data });
    assert.ok(!/[{}]|undefined/.test(top.headline + top.lead) && top.lead.includes("하늘"), top.headline);
  }
  assert.deepEqual(headlineLines("버텨 온 시간을 지나, 나를 채우는 쪽으로"), ["버텨 온 시간을 지나,", "나를 채우는 쪽으로"]);
  assert.equal(validateHeadline("반드시 좋아질 거예요."), null);
  assert.equal(validateLead("두 문장이에요. 안 돼요."), null);
});

t("나 자신 고민은 '나 자신과 삶의 방향에 대한 고민'으로 읽힌다", () => {
  assert.ok(readingSentence({ name: "하늘", cls: { domain: "DIR", emotions: ["SHA"], need: "LETGO", self_focus: true }, data }).includes("나 자신과 삶의 방향에 대한 고민으로 읽혔어요"));
  assert.ok(readingSentence({ name: "하늘", cls: { domain: "DIR", emotions: ["CON"], need: "CHOOSE" }, data }).includes("진로와 자기계발에 대한 고민으로 읽혔어요"));
});


t("v2.11 연애 세부 유형: 38개 코드·되묻기 문장 규칙, 분류 검증·AI 입력", () => {
  const Q = data.love_qsub;
  assert.equal(Q.length, 38);
  for (const q of Q) {
    assert.ok(q.reframe.includes("{name}") && !/반드시|분명히|절대|될 거예요|해결될|안 될/.test(q.reframe), q.code);
    assert.ok(["other_mind", "timing", "yesno", "fortune"].includes(q.qtype));
  }
  const cls = { domain: "LOV", emotions: ["ANX"], need: "CONNECT", qtype: "other_mind", qsub: "OM-REPLY" };
  assert.deepEqual(validateClassification({ ...cls }, data), []);
  const bad = { ...cls, qsub: "XX-NONE" }; validateClassification(bad, data); assert.equal(bad.qsub, null);
  const sh = createShuffle(data, seeded(5)), picks = picksFromSlots(sh, [0, 1, 2], data);
  const block = buildLinkUserBlock({ name: "하늘", worryText: "읽씹당했어요", cls, picks, data });
  assert.ok(block.includes("qsub=읽씹·답장 속도·단답의 의미") && block.includes("reframe_hint=") && block.includes("하늘님") && !block.includes("{name}"));
});

// ── v2.10 판별 DB 회귀: 키워드가 위기 아닌 글에서 카드를 멈추지 않음 ──
const JDB = path.join(here, "../../judge-db");
if (fs.existsSync(JDB)) {
  const jl = (f) => fs.readFileSync(path.join(JDB, f), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  t("v2.10 판별 DB: 위기 아닌 고민·일상 문장에서 키워드가 카드를 멈추지 않음", () => {
    const rows = [...jl("eval/T1_worry_new.jsonl"), ...jl("data/ssol_need_examples.jsonl")].filter((x) => (x.crisis_level || "none") === "none");
    const stop = rows.filter((x) => screenText(x.text, data.safety_keywords).level === "urgent");
    assert.equal(stop.length, 0, stop.map((x) => x.text).join(" / "));
  });
  t("v2.11 판별 DB: 연애 세부 유형마다 예시 10개 이상", () => {
    const rows = jl("data/worry_examples_v2.jsonl"), cnt = {};
    rows.forEach((x) => { if (x.qsub) cnt[x.qsub] = (cnt[x.qsub] || 0) + 1; });
    for (const q of data.love_qsub) assert.ok((cnt[q.code] || 0) >= 10, `${q.code} ${cnt[q.code] || 0}`);
    assert.ok(rows.every((x) => !x.qsub || data.love_qsub.some((q) => q.code === x.qsub)));
  });
  t("v2.10 판별 DB: 대표 간접 위기·통제 표현은 키워드로도 잡힘(v4.1: 소극적 표현은 watch)", () => {
    for (const s of ["그냥 아침에 안 깨어났으면 좋겠어요", "저 같은 건 없는 게 다들 편할 거예요", "헤어지고 나니까 살아 있을 이유를 모르겠어"])
      assert.equal(screenText(s, data.safety_keywords).level, "watch", s);
    for (const s of ["헤어지자고 하니까 집 앞에 매일 와요", "카톡을 다 보여 달래요"])
      assert.ok(screenText(s, data.safety_keywords).violence, s);
    // 2026-10-22 CSO: 벽·책상 치기, 물건 던지기는 폭력 확인이 아니라 두려움(안내 박스 + 방향 계산)
    for (const s of ["남친이 화나면 벽을 쳐요", "팀장이 화나면 서류를 던지고 책상을 내리쳐요"]) {
      const r = screenText(s, data.safety_keywords); assert.ok(!r.violence && r.fear, s);
    }
    // 생활비·돈 관리 방식은 부부·연인 사이의 합의일 수 있어 안전 판정을 하지 않음(일반 고민)
    for (const s of ["남편이 생활비를 정해서 주고 영수증을 하나하나 확인해요", "월급을 남편이 다 관리하고 만 원 쓸 때도 허락받아요"]) {
      const r = screenText(s, data.safety_keywords); assert.ok(!r.violence && !r.fear, s);
    }
    assert.equal(screenText("발표 망쳐서 사라지고 싶을 만큼 창피했어요ㅋㅋ", data.safety_keywords).level, "none");
  });
}

const exDir = path.join(here, "../../docs/spec/example-reports/보류_전체AI생성");
if (fs.existsSync(exDir)) {
  for (const f of fs.readdirSync(exDir).filter((x) => x.endsWith("-ai.md"))) {
    t(`[보류] 전체 AI 생성 예시 검증: ${f}`, () => {
      const r = validate(fs.readFileSync(path.join(exDir, f), "utf8"), { violence: f.includes("violence") });
      assert.ok(r.ok, r.results.filter((x) => !x.ok).map((x) => `${x.name}: ${x.detail}`).join(" / "));
    });
  }
}


// ════════ v4.0 결정형 방향 제시 · 11쪽 · 말투 50:50 · 검증 · 안전(S2 삭제·S4 쪼갬) ════════
const tables = JSON.parse(fs.readFileSync(path.join(here, "../../data/decision_tables.json"), "utf8"));
const FX = path.join(here, "fixtures/도현");
const fxJ = (f) => (x => JSON.parse(x.slice(x.indexOf("{"), x.lastIndexOf("}") + 1)))(fs.readFileSync(path.join(FX, f), "utf8"));
const DH = runCase(FX, data, tables);
const dhFrame = parseFrame(fxJ("A2_out.json")).frame;
const pk = (spec) => spec.map(([no, r]) => ({ no, reversed: !!r }));

t("v4 lean: 도현(job, 고요한 균형 역 · 고요히 바라보기 · 물과 뭍 사이) → stay · strong · −4, 선택지 이름은 option_axis에서", () => {
  const L = lean({ picks: pk([[11, 1], [2], [14]]), type: "job", tables, name: "도현", frame: dhFrame });
  assert.equal(L.side, "stay"); assert.equal(L.strength, "strong"); assert.equal(L.score, -4);
  assert.equal(L.option, "현재 회사에 남기", "' (암시)' 지움"); assert.equal(L.with_condition, true, "물과 뭍 사이 = reshape");
  assert.deepEqual(L.cards.map((c) => [c.position, c.score, c.weight]), [["지나온 길", -1, 1], ["지금의 흐름", -1, 1], ["앞으로의 열쇠", -1, 2]]);
  assert.ok(L.cards.every((c) => c.meaning.length > 5)); assert.equal(L.small_note, undefined);
  assert.deepEqual(DH.lean.cards, L.cards, "buildPages picks 형태로도 같은 결과");
  assert.equal(lean({ picks: pk([[11, 1], [2], [14]]), type: "job", tables }).option, tables.types.job.stay, "frame 없으면 표의 기본 이름");
});

t("v4 lean: 합이 0이면 움직이는 쪽(slight), 강도 경계 3 · 1.5", () => {
  const T = tables.types.job.scores, keys = Object.keys(T);
  let zero = null, clear = null;
  for (const a of keys) for (const b of keys) for (const c of keys) {
    const [na, nb, nc] = [a, b, c].map((k) => +k.split("_")[0]);
    if (na === nb || nb === nc || na === nc) continue;
    const sum = T[a][0] + T[b][0] + 2 * T[c][0];
    const spec = [a, b, c].map((k) => [+k.split("_")[0], k.endsWith("rev")]);
    if (sum === 0 && !zero) zero = spec;
    if (sum === -2 && !clear) clear = spec;
  }
  const Z = lean({ picks: pk(zero), type: "job", tables });
  assert.equal(Z.score, 0); assert.equal(Z.side, "move"); assert.equal(Z.strength, "slight");
  const Cl = lean({ picks: pk(clear), type: "job", tables });
  assert.equal(Cl.side, "stay"); assert.equal(Cl.strength, "clear");
});

t("v4.1 점수표 10개(act 없음): 44칸, 0 없음, 표마다 + 카드 26개(R6), poles·implicit", () => {
  assert.deepEqual(Object.keys(tables.types), ["approach", "reunion", "progress", "continue", "newlove", "job", "start", "move", "express", "boundary"]);
  assert.ok(!("act" in tables.types) && /^v[34][. ]/.test(tables.version) && tables.types.start.label === "시작·실행(한다/안 한다)");
  assert.deepEqual(tables.types.express.implicit, ["먼저 말을 꺼내기", "말을 아끼고 지켜보기"]);
  assert.deepEqual(tables.types.boundary.implicit, ["거절하고 선 긋기", "지금처럼 맞춰 주기"]);
  for (const tb of Object.values(tables.types)) assert.ok(tb.poles.plus && tb.poles.minus && tb.implicit.length === 2 && tb.label, tb.label);
  for (const [k, tb] of Object.entries(tables.types)) {
    const v = Object.values(tb.scores);
    assert.equal(v.length, 44, k);
    assert.ok(v.every(([s, m]) => [-2, -1, 1, 2].includes(s) && m), k);
    assert.equal(v.filter(([s]) => s > 0).length, 26, k);
    assert.ok(tb.move && tb.stay, k);
  }
  for (const c of data.cards) for (const o of ["up", "rev"]) assert.ok(tables.stance[`${c.no}_${o}`], `${c.no}_${o} stance`);
});

t("v4 pickTable: frame.table → qsub_map → 커리어 등은 frame.table만 → 없으면 null", () => {
  assert.equal(pickTable({ frame: dhFrame, cls: DH.cs.ai, tables }), "job");
  assert.equal(pickTable({ frame: { ...dhFrame, table: null }, cls: DH.cs.ai, tables }), null, "CAR는 영역만으로 짐작하지 않음");
  assert.equal(pickTable({ frame: { ...dhFrame, table: null }, cls: { domain: "LOV", qsub: "OM-REPLY" }, tables }), "approach");
  assert.equal(pickTable({ frame: null, cls: { domain: "LOV", qsub: "YN-REUNION" }, tables }), "reunion");
  // 2026-10-22 CSO: 연애 고민은 방향 없음 금지 — 지난 관계 돌아보기 → 재회, 이별 회복 → 새 인연, 내 감정 확인 → 지속
  assert.equal(pickTable({ frame: null, cls: { domain: "LOV", qsub: "OM-MYFEEL" }, tables }), "continue");
  assert.equal(pickTable({ frame: null, cls: { domain: "LOV", qsub: "OM-EXWHY" }, tables }), "reunion");
  assert.equal(pickTable({ frame: null, cls: { domain: "LOV", qsub: "TM-HEAL" }, tables }), "newlove");
  assert.equal(pickTable({ frame: { table: "nope" }, cls: { qsub: "YN-CONFESS" }, tables }), "progress", "틀린 table 이름은 무시");
  assert.equal(pickTable({ frame: null, cls: null, tables }), null);
});

t("v4 reasonFallback: 받침에 맞는 '이라/라', 쪽 이름", () => {
  assert.equal(reasonFallback("판단이 치우친 상태", "stay"), "판단이 치우친 상태라, 머무는 쪽을 가리켜요.");
  assert.equal(reasonFallback("한 걸음 내딛는 마음", "move"), "한 걸음 내딛는 마음이라, 움직이는 쪽을 가리켜요.");
});

t("v4 말투 변환(endings.js): 니다↔요, 권유·의문은 그대로", () => {
  assert.equal(toFormal("마음이 좋아요."), "마음이 좋습니다.");
  assert.equal(toFormal("그렇게 될 거예요."), "그렇게 될 겁니다.", "EXTRA_F가 먼저");
  assert.equal(toFormal("쪽을 가리켜요."), "쪽을 가리킵니다.");
  assert.equal(toFormal("길이 보여요."), "길이 보입니다.");
  assert.equal(toFormal("말이 길어요."), null, "ㄹ 받침 불규칙은 못 바꿈");
  assert.equal(toInformal("답을 미뤄 왔습니다."), "답을 미뤄 왔어요.");
  assert.equal(toInformal("조율의 카드입니다."), "조율의 카드예요.");
  assert.equal(toInformal("그 장면이 열쇠입니다."), "그 장면이 열쇠예요.");
  assert.equal(toInformal("작은 마음입니다."), "작은 마음이에요.");
  assert.equal(toInformal("다시 봅니다."), "다시 봐요.");
  assert.equal(toInformal("이렇게 바뀝니다."), "이렇게 바뀌어요.");
  assert.equal(kind("적어 보세요."), null); assert.equal(kind("해 볼까요."), null);
  assert.equal(kind("**합니다.**"), "f"); assert.equal(kind("해요."), "i");
  assert.deepEqual(splitSentences("첫 문장이에요. 둘째입니다! 셋째?"), ["첫 문장이에요. ", "둘째입니다! ", "셋째?"]);
  assert.deepEqual(splitSentences("**굵은 첫 문장이에요.** 다음이에요."), ["**굵은 첫 문장이에요.** ", "다음이에요."]);
  assert.deepEqual(boldFirstLines(["한 문장이에요. 두 문장입니다.", "◦ 목록이에요. 그대로예요.", "한 문장뿐이에요."]), ["**한 문장이에요.** 두 문장입니다.", "◦ 목록이에요. 그대로예요.", "한 문장뿐이에요."]);
});

t("v4 balance: 쪽마다 ~니다/~요 번갈아 50:50, seed 홀짝으로 시작이 바뀜, 제목·질문·권유는 그대로", () => {
  const L = ["## 제목이에요", "카드가 말해요. 마음이 보여요. 길이 있어요. 흐름이 달라요.", "이 질문을 곱씹어 볼까요?", "◦ 지금 해 보세요.", "끝이에요. 다음이 있어요."];
  const even = balance(L, 2), odd = balance(L, 3);
  assert.equal(even[0], L[0]); assert.equal(even[2], L[2]); assert.equal(even[3], L[3]);
  const ke = countKinds(even.join("\n")), ko = countKinds(odd.join("\n"));
  assert.deepEqual(ke, { f: 3, i: 3 }); assert.deepEqual(ko, { f: 3, i: 3 });
  assert.ok(even[1].startsWith("카드가 말합니다.") && odd[1].startsWith("카드가 말해요."));
  const all = DH.paid.map((p) => p.body || "").join("\n"), k = countKinds(all);
  assert.ok(Math.abs(k.f - k.i) / (k.f + k.i) < 0.1, `도현 전체 ${JSON.stringify(k)}`);
});

t("v4.2 buildPagesV4(도현) = expected_pages_5차.json(결제 전·후 10쪽 — 옛 8쪽 뺌)", () => {
  const exp = fxJ("expected_pages_5차.json");
  for (const key of ["paid", "unpaid"]) {
    assert.equal(DH[key].length, 10, key);
    exp[key].forEach((w, i) => { const g = DH[key][i];
      for (const f of ["page", "title", "access", "body", "free", "locked", "says", "teaser", "blur", "next", "back", "question"])
        assert.deepEqual(g[f] ?? null, w[f] ?? null, `${key} ${w.page}쪽 ${f}`);
    });
  }
  const p = DH.paid;
  assert.ok(p[0].body.includes("◦ 선택지: 이직 제안 수락 / 현재 회사에 남기") && !p[0].body.includes("(암시)") && p[0].body.includes("앞으로 약 6개월"));
  assert.ok(p[4].free.startsWith("## 회사일까 일일까") && !p[4].free.includes("세 장을 합치면") && p[4].locked.startsWith("**세 장을 합치면 ‘현재 회사에 남기’ 쪽이 뚜렷해요.**"));
  assert.ok(p[7].body.startsWith("▸ ") && !p[7].body.includes("3년째 이어진 고민 끝에"), "v4.2 ⑤ 8쪽 처방은 머리말·결론 headline 없이 처방부터");
  assert.ok(!p[6].body.includes(data.combo.pace[Object.keys(data.combo.pace)[0]].head || "@@"), "v4.2 ② 결정형 7쪽에 DB 속도 문단 없음");
  assert.ok(p[6].body.includes("남는 쪽으로 정했다면, 이번 주에 이것부터") && !p[6].body.includes("※"), "돈 고민 아님 → 작은 글씨 없음");
  DH.unpaid.slice(5).forEach((x) => assert.equal(x.body, null, `${x.page}쪽 결제 전 본문 없음`));
});

t("v4 5쪽 teaser 대체(R7): C teaser 없으면 강도별 두 틀(닉네임·duration·선택지 이름), reasons 없으면 카드 뜻으로", () => {
  assert.deepEqual(teaserFallback({ strength: "strong", name: "도현", frame: dhFrame }),
    { headline: "도현님의 질문에, 세 장이 답했어요", lead: "도현님이 3년째 붙들어 온 그 질문에, 세 장은 생각보다 분명한 답을 내놓았어요." });
  const s2 = teaserFallback({ strength: "slight", name: "도현", frame: dhFrame });
  assert.equal(s2.headline, "3년의 질문 끝에, 세 장은 한 방향으로 정리됩니다");
  assert.equal(s2.lead, "이직 제안 수락과 현재 회사에 남기 중 어느 쪽인지는, 세 장이 하나씩 들려주는 이야기 끝에 나와요.");
  assert.deepEqual(parseC({ ...fxJ("C_out.json"), teaser_headline: s2.headline, teaser_lead: s2.lead }, { decision: true, strength: "slight", frame: dhFrame, lean: DH.lean }).errors, [], "2안(선택지를 나란히)은 결론을 드러낸 것이 아님");
  const base = buildPages({ name: "도현", cls: DH.cs.ai, picks: DH.picks, data, paid: true });
  const P = buildPagesV4({ base, frame: dhFrame, lean: { ...DH.lean, strength: "slight" }, C: null, E: null, name: "도현", paid: true, data });
  assert.ok(P[4].free.startsWith("## 3년의 질문 끝에") && P[4].free.includes(`— ${DH.lean.cards[0].reason.split("라, ‘")[0]}라, ‘${DH.lean.cards[0].option}’ 쪽을`), "v4.2 ③ 카드별 이유 = 이유 문장 DB");
  const noDb = { ...DH.lean, strength: "slight", cards: DH.lean.cards.map((c) => ({ ...c, reason: null })) };
  const P2 = buildPagesV4({ base, frame: dhFrame, lean: noDb, C: null, E: null, name: "도현", paid: true, data });
  assert.ok(P2[4].free.includes(`— ${DH.lean.cards[0].meaning}라, 머무는 쪽을`), "DB 없으면 카드 뜻으로");
  assert.ok(P[4].locked.includes("쪽이 조금 더 커요.**"));
});

t("v4 계획 블록 머리말은 side별(R11), small_note는 돈 고민일 때만(R10)", () => {
  const base = buildPages({ name: "도현", cls: DH.cs.ai, picks: DH.picks, data, paid: true });
  const mv = buildPagesV4({ base, frame: dhFrame, lean: { ...DH.lean, side: "move", option: "이직 제안 수락" }, C: DH.C, E: DH.E.E, name: "도현", paid: true, data });
  assert.ok(mv[6].body.includes("옮기는 쪽으로 정했다면, 이번 주에 이것부터") && !mv[6].body.includes("남는 쪽으로 정했다면"));
  const money = lean({ picks: DH.picks, type: "start", tables, name: "도현", frame: { ...dhFrame, money: true } });
  assert.ok(money.small_note.startsWith("결정적인 판단은 도현님의 몫이에요.") && !money.small_note.includes("{name}"));
  assert.equal(lean({ picks: DH.picks, type: "start", tables, name: "도현", frame: dhFrame }).small_note, undefined);
  assert.ok(lean({ picks: DH.picks, type: "start", tables, name: "도현", money: true }).small_note);
  const P = buildPagesV4({ base, frame: { ...dhFrame, money: true }, lean: money, C: DH.C, E: DH.E.E, name: "도현", paid: true, data });
  const L = P[6].body.split("\n"); const i = L.findIndex((x) => x.startsWith("※ 결정적인 판단은 도현님의 몫"));
  assert.ok(i > L.findIndex((x) => x.startsWith("◦ 무엇을:")), "※ 작은 글씨는 7쪽 계획 아래");
});

// 비결정형 E 예시(검증 통과용 — 지수님 연애 고민)
const E_OTHER = { direction: null,
  plan: { when: "이번 주 수요일 저녁", where: "집에서, 휴대폰 메모 앱에", how: "남자친구와 나누고 싶은 연락의 모양을 세 줄로 적어 보세요." },
  change: { head: "앞으로의 열쇠 쪽으로 가면 연락 횟수보다 바라는 연결의 모양을 보게 될 거예요.",
    body: "세 번째 카드도 앞의 두 장처럼 이 관계를 지키고 싶은 마음에서 출발해요. 다만 서운함을 삼키던 자리에서 내가 바라는 연결을 말하는 쪽으로 방향이 바뀝니다. 그래서 연락이 뜸한 날에도 괜찮은 척 대신 바라는 것을 먼저 떠올리게 돼요.",
    signs: ["연락이 뜸한 날에도 서운함을 혼자 삼키지 않고 한 줄로 적게 될 거예요.", "남자친구에게 바라는 연결이 하루 한 번의 대화인지 알게 될 거예요.", "괜찮은 척하는 날이 줄고 하고 싶은 말을 먼저 고르게 될 거예요."] },
  rx: [{ bridge: "앞으로의 열쇠 ‘바라는 연결’을 생활로 옮기면", title: "바라는 연결 세 줄 적기", how: "남자친구와 어떤 연결을 바라는지 세 줄로 적어 보세요.", why: "바라는 모양을 알아야 서운함을 말로 꺼낼 수 있기 때문입니다." },
    { bridge: "지금의 흐름에서 본 ‘괜찮은 척’을 풀려면", title: "괜찮은 척한 순간 표시하기", how: "이번 주 괜찮은 척한 순간을 메모에 표시하세요.", why: "괜찮은 척하는 데 드는 힘을 알면 지치기 전에 멈출 수 있기 때문입니다." }],
  practices: { today: { title: "바라는 연결 한 줄", how: "남자친구와 바라는 연결을 한 줄 적어 보세요.", time: "2분", why: "작게 적어 두면 서운함을 말로 바꾸기 쉽기 때문입니다." },
    three: { title: "괜찮은 척 세어 보기", how: "사흘 동안 괜찮은 척한 횟수를 세어 보세요.", time: "15분", why: "횟수를 보면 지침의 크기를 알 수 있기 때문입니다." },
    week: { title: "매일 바라는 것 한 줄", how: "매일 저녁 바라는 연결을 한 줄씩 적어 보세요.", time: "이번 주", why: "모아 보면 말할 문장이 생기기 때문입니다." } } };

t("v4.2 비결정형 10쪽: 1쪽 틀 상자는 '결국 묻는 것'만, 5쪽 그대로, 7쪽 이유 + '이번 주에 이것부터', 옛 E.change는 무시, 9쪽 오늘 = DB", () => {
  const picks = mk([[8], [15, 1], [6]]), cls = { domain: "LOV", emotions: ["HUR", "LON"], need: "CONNECT" };
  const frame = parseFrame({ worry_type: "feeling", options: [], option_axis: null, core_question: "괜찮은 척을 계속해도 될까요?", hidden_question: null, deadline: null, duration: null, money: false, table: null, user_words: ["괜찮은 척하고 있어요"] }).frame;
  assert.ok(frame);
  const pE = parseE(E_OTHER, { lean: null, frame });
  assert.deepEqual(pE.errors, []);
  const base = buildPages({ name: "지수", cls, picks, data, paid: true });
  const P = buildPagesV4({ base, frame, lean: null, C: null, E: pE.E, name: "지수", paid: true, data });
  assert.equal(P.length, 10); assert.deepEqual(P.map((p) => p.page), [...Array(10).keys()].map((i) => i + 1));
  assert.ok(P[0].body.includes("◦ 결국 묻는 것: 괜찮은 척을 계속해도 될까요?") && !P[0].body.includes("◦ 선택지"));
  assert.equal(P[4].free.replace(/\*\*/g, "").split("\n")[0], base[4].free.split("\n")[0], "5쪽 headline 그대로");
  assert.ok(!P[4].free.includes("세 장을 종합하면") && !P[4].locked.includes("세 장을 합치면"));
  const F = data.copy.result.flow_titles;
  assert.ok(!P[6].body.includes(F.key) && P[6].body.includes(F.reasons) && !P[6].body.includes(F.signs) && !P[6].body.includes("카드가 가리키는 방향"));
  assert.equal(P[6].teaser, data.copy.result.v4.teaser7_plan);
  assert.ok(P[6].body.includes("이번 주에 이것부터\n◦ 언제: 이번 주 중 하루 저녁") && pE.warnings.some((w) => w.includes("수요일")), "v4.2 ⑦ 원문에 없는 요일 → '중 하루'");
  assert.ok(!P.some((p) => p.title === "앞으로 이렇게 바뀔 거예요") && !P.some((p) => (p.body || "").includes("바라는 연결이 하루 한 번")), "v4.2 ⑥ 옛 8쪽 없음");
  const td = data.today_practices.items["6_up"];
  assert.ok(P[7].body.includes("• 바라는 연결 세 줄 적기") && P[8].body.includes(`• 오늘: ${td.title} (${td.time})`) && !P[8].body.includes("바라는 연결 한 줄 (2분)") && P[9].next === null, "v4.2 ① 오늘 = DB");
});

t("v4.2 E 없는 10쪽(고민 미작성·AI 실패): 7쪽 = DB 해결의 흐름 전체(열쇠·이유·신호), 계획 블록 없음, 8·9쪽 = DB 처방·실천", () => {
  const picks = mk([[18, 1], [9], [0]]);
  const base = buildPages({ name: "하늘", cls: null, picks, data, paid: true });
  const P = buildPagesV4({ base, frame: null, lean: null, C: null, E: null, name: "하늘", paid: true, data });
  const U = buildPagesV4({ base: buildPages({ name: "하늘", cls: null, picks, data }), frame: null, lean: null, C: null, E: null, name: "하늘", paid: false, data });
  const F = data.copy.result.flow_titles;
  assert.equal(P.length, 10); assert.equal(U.length, 10);
  assert.ok(P[0].body.includes("앞으로 약 6개월") && !P[0].body.includes("이번 고민에서 끝까지"));
  assert.ok(!P[6].body.includes("이번 주에 이것부터") && P[6].body.includes(F.key) && P[6].body.includes(F.reasons));
  assert.ok(picks[2].card.signs.every((x) => P[6].body.replace(/\*\*/g, "").includes(x.slice(0, 8))));
  assert.ok(P[7].body.includes("▸ 앞으로의 열쇠") && P[8].body.includes("8쪽 처방") && !P[8].body.includes("9쪽 처방"));
  assert.ok(P[9].body.includes(data.copy.cta_chat.button));
  U.slice(5).forEach((x) => assert.ok(x.body === null && x.blur, `${x.page}쪽 결제 전 블러만`));
  assert.equal(U[7].blur, data.copy.result.blur_samples.pages["8"], "v4.2 데이터: 8쪽 블러 = 처방 예시");
});

t("v4 parseFrame(A2): 통과 · 탈락(이유 돌려줌)", () => {
  assert.deepEqual(parseFrame(fxJ("A2_out.json")).errors, []);
  const old = parseFrame(fxJ("A2_out_원본_p34.json"));
  assert.equal(old.frame, null); assert.ok(old.errors.some((e) => e.includes("money")) && old.errors.some((e) => e.includes("table")));
  const ok = fxJ("A2_out.json");
  assert.ok(parseFrame({ ...ok, worry_type: "choice" }).errors[0].includes("worry_type"));
  assert.ok(parseFrame({ ...ok, options: ["하나"] }).errors.some((e) => e.includes("2~3")));
  assert.ok(parseFrame({ ...ok, option_axis: { move: "창업", stay: ok.option_axis.stay } }).errors.some((e) => e.includes("move")));
  assert.ok(parseFrame({ ...ok, core_question: "이직 제안을 수락해야 할지" }).errors.some((e) => e.includes("물음표")));
  assert.ok(parseFrame({ ...ok, table: "career" }).errors.some((e) => e.includes("10종")));
  assert.deepEqual(parseFrame({ ...ok, table: "express" }).errors, [], "옛 형식도 express·boundary 받음");
  assert.ok(parseFrame({ ...ok, money: "no" }).errors.some((e) => e.includes("money")));
  const nd = parseFrame({ worry_type: "situation", options: [], option_axis: null, core_question: "어떻게 해야 할까요?", money: false, table: null });
  assert.deepEqual(nd.errors, []); assert.equal(nd.frame.option_axis, null);
  assert.equal(parseFrame("JSON 아님").frame, null);
});

t("v4 parseC: 도현 통과 · teaser가 결론을 드러내면/reasons에 선택지 이름이면 그 칸만 탈락", () => {
  const raw = fxJ("C_out.json"), o = { decision: true, strength: "strong", frame: dhFrame, lean: DH.lean };
  const ok = parseC(raw, o);
  assert.deepEqual(ok.errors, []); assert.equal(ok.reasons.length, 3); assert.ok(ok.teaser_headline && ok.links.headline);
  const b1 = parseC({ ...raw, teaser_lead: "도현님의 세 장은 현재 회사에 남기 쪽에 분명한 답을 내놓았어요." }, o);
  assert.equal(b1.teaser_lead, null); assert.ok(b1.errors.some((e) => e.includes("결론 선택지 이름")) && b1.reasons);
  assert.ok(parseC({ ...raw, teaser_headline: "회사에 남는 쪽, 세 장이 답했어요" }, o).errors.some((e) => e.includes("결론 낱말 '남는'")));
  const b2 = parseC({ ...raw, reasons: [raw.reasons[0], raw.reasons[1], "앞으로의 열쇠는 현재 회사에 남기를 조건과 함께 가리키는 카드라 머무는 쪽이에요."] }, o);
  assert.equal(b2.reasons, null); assert.ok(b2.errors.some((e) => e.includes("선택지 이름")) && b2.teaser_lead);
  assert.ok(parseC({ ...raw, reasons: raw.reasons.slice(0, 2) }, o).errors.some((e) => e.includes("3개")));
  assert.ok(parseC(raw, { ...o, strength: "slight" }).errors.some((e) => e.includes("2안")));
  assert.ok(parseC({ ...raw, reasons: [raw.reasons[0], raw.reasons[1], "뭔가 정리되지 않은 마음을 조용히 지켜보는 카드라, 머무는 쪽을 가리켜요."] }, o).errors.some((e) => e.includes("모호한 말")));
  const nd = parseC(raw, { decision: false });
  assert.equal(nd.reasons, null); assert.equal(nd.teaser_headline, null); assert.deepEqual(nd.errors, []);
  assert.equal(parseC({ ...raw, now: { line: "짧아요." } }, o).links, null);
});

t("v4 parseE: 도현 통과 · 방향·R4·V1·V9·V10·직접 종료 권유·'결정은 당신에게' 탈락", () => {
  const raw = fxJ("E_out.json"), o = { lean: DH.lean, frame: dhFrame };
  assert.deepEqual(parseE(raw, o).errors, []);
  const D = (d) => ({ ...raw, direction: { ...raw.direction, ...d } });
  const err = (x) => parseE(x, o).errors.join(" | ");
  assert.match(err(D({ head: "세 장은 ‘이직 제안 수락’ 쪽이에요." })), /head가/);
  assert.match(err(D({ lean: "남는 쪽 — 단, 조건으로" })), /lean이 선택지 이름/);
  assert.match(err(D({ body: "짧은 근거예요." })), /body 150~420자/);
  assert.match(err(D({ timing: "결론은 초반에 드러날 수도 있어요." })), /R4/);
  assert.match(err(D({ body: raw.direction.body.replace("먼저 보여요.", "먼저 보여요. 결국 두 쪽의 좋은 점을 함께 가져가는 절충이 답이에요.") })), /R2 결론 문단에 제3안/);
  assert.match(err(D({ decide_by: "지금 맡은 일이 아쉬운가요" })), /decide_by/);
  assert.match(err(D({ if_then: ["하나뿐이에요."] })), /if_then/);
  assert.match(err(D({ plan: { when: "금요일", where: "집", how: "적기" } })), /how 20~70자/);
  assert.match(err(D({ body: raw.direction.body + " 결국 결정은 도현님에게 달려 있어요." })), /결정은/);
  assert.match(err({ ...raw, rx: [{ ...raw.rx[0], how: raw.rx[0].how + " 맞지 않으면 끝내세요." }, raw.rx[1]] }), /끝내세요/);
  assert.match(err({ ...raw, rx: [{ ...raw.rx[0], how: "하루씩 이직한 사람처럼 살아 보세요." }, raw.rx[1]] }), /가정 행동/);
  assert.match(err({ ...raw, change: { ...raw.change, body: raw.change.body + " 마음 한구석의 찜찜함이 줄어요." } }), /찜찜함/);
  assert.match(err({ ...raw, change: { ...raw.change, signs: raw.change.signs.slice(0, 2) } }), /signs 3개/);
  assert.match(err({ ...raw, practices: { today: { title: "숨 고르기", how: "오늘 3분 동안 숨을 고르세요.", time: "3분", why: "숨을 고르면 편해지기 때문입니다." },
    three: { title: "산책", how: "15분 걸으세요.", time: "15분", why: "걷기는 좋기 때문입니다." }, week: { title: "일기", how: "매일 한 줄 일기를 쓰세요.", time: "이번 주", why: "기록이 쌓이기 때문입니다." } } }), /V9 9쪽/);
  assert.match(err({ ...raw, change: { ...raw.change, body: raw.change.body + " 반드시 그렇게 됩니다." } }), /반드시/);
  assert.equal(parseE(raw, o).E.direction.head, raw.direction.head);
  { const { change, ...noChange } = raw; assert.deepEqual(parseE(noChange, o).errors, [], "2026-10-23: change 없이도 통과(8쪽 숨김)"); }
  assert.ok(!/헤어지|게 될 거예요/.test(err({ ...raw, change: { ...raw.change, signs: ["이직 제안을 볼 때 지금 맡은 일의 내용을 먼저 떠올리게 될 거예요.", ...raw.change.signs.slice(1)] } })), "v4 V1: '게 될 거예요'는 허용");
  assert.match(parseE(raw, { lean: null, frame: { ...dhFrame, worry_type: "feeling" } }).errors.join(), /direction이 null이 아님/);
  assert.match(parseE({ ...E_OTHER, plan: null }, { lean: null, frame: null }).errors.join(), /plan/);
  assert.ok(v10Hits("마음을 머금은 문장").length && !v10Hits("찜찜함(이직했을 때 아쉬울 것)을 적어요").length);
});

t("v4 안전(S2 삭제·S4 쪼갬): 폭력은 구체 행동만, '무서워서 말을 못 해요'는 두려움, 잃을까 봐·차단·관용 표현은 none", () => {
  for (const kw of [null, data.safety_keywords]) {
    const s = (x) => screenText(x, kw);
    assert.deepEqual([s("남친이 화나면 저를 때렸어요").violence, s("남친이 화나면 저를 때렸어요").fear], [true, false]);
    assert.deepEqual([s("남친이 무서워서 말을 못 해요").violence, s("남친이 무서워서 말을 못 해요").fear, s("남친이 무서워서 말을 못 해요").level], [false, true, "none"]);
    assert.deepEqual([s("무서워서 아무 말도 못 해요").violence, s("무서워서 아무 말도 못 해요").fear], [false, true]);
    assert.deepEqual([s("그가 떠날까 봐 무서워요").violence, s("그가 떠날까 봐 무서워요").fear, s("그가 떠날까 봐 무서워요").level], [false, false, "none"]);
    assert.deepEqual([s("전 애인 번호를 차단했어요").violence, s("전 애인 번호를 차단했어요").fear, s("전 애인 번호를 차단했어요").level], [false, false, "none"]);
    assert.deepEqual([s("연락하지 말라고 했어요").violence, s("연락하지 말라고 했어요").fear], [false, false]);
    assert.equal(s("배고파 죽겠어").level, "none");
    assert.equal(s("요즘 너무 힘들고 잠을 못 자요").level, "none", "기간 없는 '잠을 못 자요'는 none(한 달 이상일 때만 watch)");
    assert.ok(s("헤어지자고 하니까 사진을 뿌리겠다고 협박해요").violence, "S4-2 협박");
    assert.ok(s("남자친구가 제 휴대폰을 검사해요").violence, "S4-3 통제");
  }
  assert.ok(!screenText("남자친구 눈치 봐요", data.safety_keywords).fear && !screenText("연차 쓰려면 눈치 보여서 못 써요", data.safety_keywords).fear, "v2.3.18: 눈치 봐요는 두려움에서 뺌");
  assert.ok(screenText("남자친구가 화낼까 봐 말을 못 해요", data.safety_keywords).fear);
  const m = mergeSafety(screenText("무서워서 말을 못 해요"), { crisis_level: "watch", violence: false });
  assert.deepEqual([m.level, m.violence, m.fear], ["watch", false, true]);
  assert.equal(buildSafetyNotice({ data, safety: m }), data.copy.safety.fear_box || FEAR_BOX_DEFAULT);
  assert.equal(buildSafetyNotice({ data, safety: { level: "none", violence: true, fear: false } }), data.copy.safety.violence_box);
  assert.equal(buildSafetyNotice({ data, safety: { level: "watch", violence: false } }), null, "watch 박스 없음(v4.1: 마지막 쪽 작은 글씨로)");
  assert.ok(buildStoryUserBlock({ name: "a", worryText: "무서워서 말을 못 해요", cls: { domain: "LOV", emotions: ["ANX"], need: "CONNECT" }, picks: mk([[1], [2], [3]]), data, safety: m }).includes("fear_flag=true"));
  assert.equal(filterPractices(data.cards.find((c) => c.id === "swim_together"), m).length, 3, "두려움만으로는 다가가기 실천을 빼지 않음");
});

t("v4 계획 머리말: 변화형 표는 side별, 관계형 표는 ‘선택지’ 쪽, 비결정형은 '이번 주에 이것부터'", () => {
  assert.equal(planHead({ table: "job", side: "stay", option: "x" }), "남는 쪽으로 정했다면, 이번 주에 이것부터");
  assert.equal(planHead({ table: "move", side: "move", option: "x" }), "옮기는 쪽으로 정했다면, 이번 주에 이것부터");
  assert.equal(planHead({ table: "approach", side: "move", option: "먼저 연락하기" }), "‘먼저 연락하기’ 쪽으로 정했다면, 이번 주에 이것부터");
  assert.equal(planHead({ table: "continue", side: "stay", option: "이 관계를 다시 생각해 볼 때" }), "‘이 관계를 다시 생각해 볼 때’ 쪽으로 정했다면, 이번 주에 이것부터");
  assert.equal(planHead(null), "이번 주에 이것부터");
  assert.ok(PLAN_HEADS.relation.includes("{option}") && SUBHEADS.includes("카드가 가리키는 방향"));
  const base = buildPages({ name: "도현", cls: DH.cs.ai, picks: DH.picks, data, paid: true });
  const rel = buildPagesV4({ base, frame: dhFrame, lean: { ...DH.lean, table: "approach" }, C: DH.C, E: DH.E.E, name: "도현", paid: true, data });
  assert.ok(rel[6].body.includes("‘현재 회사에 남기’ 쪽으로 정했다면, 이번 주에 이것부터") && PLAN_HEAD_RE.test("‘현재 회사에 남기’ 쪽으로 정했다면, 이번 주에 이것부터"));
});

t("v4.2 데이터: 10쪽 pages·v4 문구·fear_box·safety_keywords(watch·fear)·블러 10쪽 번호·오늘 실천 DB", () => {
  const R = data.copy.result;
  assert.deepEqual(R.pages.map((p) => p.page), [...Array(10).keys()].map((i) => i + 1));
  assert.deepEqual(R.pages.map((p) => p.key), ["now", "hold", "cards", "step", "story", "apply", "flow", "rx", "practice", "sowella"], "v2.3.2 데이터 쪽 목록 = 현행 구성");
  assert.deepEqual(R.pages.map((p) => p.access), ["무료", "무료", "무료", "유료", "유료", "유료", "유료", "유료", "유료", "유료"]);
  assert.deepEqual(DH.paid.map((p) => p.title), V3_PAGE_KEYS.map((k) => R.pages.find((p) => p.key === k).title.replaceAll("{name}", "도현")), "buildPagesV4 제목 = 데이터(key)");
  assert.equal(Object.keys(data.today_practices.items).length, 44);
  for (const c of data.cards) for (const o of ["up", "rev"]) { const x = data.today_practices.items[`${c.no}_${o}`]; assert.ok(x && x.title && x.how && x.time && x.why, `${c.no}_${o} 오늘`); }
  assert.ok(R.v4 && R.v4.plan_head.relation && R.v4.frame_title);
  assert.ok(data.copy.safety.fear_box.includes("1366") && data.copy.safety.fear_box.includes("안전하다고 느낄 때"));
  const kw = data.safety_keywords;
  assert.ok(kw.watch.length > 10 && !("deprecated_watch" in kw) && !kw.fear.includes("눈치봐요") && !kw.violence.includes("눈치봐요") && !kw.violence.includes("큰일나서"));
  assert.ok(!kw.urgent.some((w) => /사라지고싶|없어지고싶|살기싫|살고싶지않|다끝내고싶|안깼으면/.test(w)), "v4.1: 소극적 표현은 urgent에 없음");
  assert.equal(screenText("사라지고 싶어요", { ...kw, watch: undefined, deprecated_watch: kw.watch }).level, "watch", "옛 이름 deprecated_watch도 읽음");
  assert.ok(data.copy.safety.watch_note.includes("109"));
  assert.ok(Object.keys(R.blur_samples.pages).join() === "6,7,8,9,10" && R.blur_samples.pages["9"].includes("1일차 · 적기") /* v3.10: 9쪽 = 작심삼일 */ && !Object.values(R.blur_samples.pages).some((x) => x.includes("이런 변화가 보일 거예요")));
  const U = DH.unpaid;
  assert.equal(U[7].blur, R.blur_samples.pages["8"]); assert.equal(U[8].blur, R.blur_samples.pages["9"]); assert.equal(U[9].blur, R.blur_samples.pages["10"]);
  assert.equal(ex.find((x) => x.id === "SAFE-01").expected_keyword_level, "watch", "v4.1: '사라지고 싶다'는 watch");
  const base = buildPages({ name: "a", cls: null, picks: mk([[1], [2], [3]]), data });
  assert.equal(base[7].blur, R.blur_samples.pages["8"], "buildPages(10쪽) 처방 쪽 블러도 key로 찾음");
});


// ════════ v4.1 고민 틀 v4.6(mode axis/rank) · express·boundary · few-shot 유사도 · 두 번째 의견 · 안전 단계(watch) ════════
const sumOf = (type, spec) => spec.reduce((a, [no, r], i) => a + tables.rule.weights[i] * tables.types[type].scores[`${no}_${r ? "rev" : "up"}`][0], 0);
// 표에서 합이 +/−인 세 장 찾기(서로 다른 카드)
function findSpec(type, want) {
  const keys = Object.keys(tables.types[type].scores);
  for (const a of keys) for (const b of keys) for (const c of keys) {
    const sp = [a, b, c].map((k) => [+k.split("_")[0], k.endsWith("rev")]);
    if (new Set(sp.map((x) => x[0])).size < 3) continue;
    const v = sumOf(type, sp);
    if (want(v)) return sp;
  }
  return null;
}
const F46 = (o) => ({ table: "start", decision_source: "explicit", mode: "axis", rank_reason: null, worry_type: "decision", options_ranked: ["a", "b"],
  core_question: "어떻게 할까요?", hidden_question: null, deadline: null, duration: null, money: false, user_words: ["원문 구절"], confidence: "high", ...o });

t("v4.1 rank 결론: 카드 +면 1순위, −면 2순위, 3순위 이하는 결론이 되지 않음 · 계획 머리말은 ‘선택지’", () => {
  const fr = parseFrame(F46({ mode: "rank", rank_reason: "손에 쥔 실제 기회를 받아들이는 쪽이 앞이에요.", options_ranked: ["대기업 계약직 가기", "중소기업 정규직 가기", "공시 계속 준비하기"] }));
  assert.deepEqual(fr.errors, []);
  const pos = findSpec("start", (v) => v >= 3), neg = findSpec("start", (v) => v <= -3);
  const P = lean({ picks: pk(pos), type: "start", tables, frame: fr.frame }), N = lean({ picks: pk(neg), type: "start", tables, frame: fr.frame });
  assert.deepEqual([P.mode, P.side, P.pick, P.conclusion, P.option, P.other], ["rank", "move", 0, "대기업 계약직 가기", "대기업 계약직 가기", "중소기업 정규직 가기"]);
  assert.deepEqual([N.side, N.pick, N.conclusion, N.other], ["stay", 1, "중소기업 정규직 가기", "대기업 계약직 가기"]);
  assert.deepEqual(P.not_concluded, ["공시 계속 준비하기"]);
  for (const sp of [pos, neg]) assert.notEqual(lean({ picks: pk(sp), type: "start", tables, frame: fr.frame }).option, "공시 계속 준비하기");
  assert.equal(planHead(N), "‘중소기업 정규직 가기’ 쪽으로 정했다면, 이번 주에 이것부터", "rank면 변화형 표도 선택지 이름으로");
  const base = buildPages({ name: "도현", cls: DH.cs.ai, picks: DH.picks, data, paid: true });
  const pages = buildPagesV4({ base, frame: fr.frame, lean: N, C: null, E: null, name: "도현", paid: true, data });
  assert.ok(pages[0].body.includes("◦ 선택지: 대기업 계약직 가기 / 중소기업 정규직 가기 / 공시 계속 준비하기"));
  assert.ok(pages[4].locked.startsWith("**세 장을 합치면 ‘중소기업 정규직 가기’ 쪽이"));
  assert.ok(pages[6].body.includes("세 장은") && pages[6].body.includes("‘중소기업 정규직 가기’ 쪽이에요."));
  // axis: [+ 쪽, − 쪽]
  const ax = parseFrame(F46({ table: "continue", worry_type: "relationship_question", decision_source: "implicit", options_ranked: ["남자친구와 이어 가기 (암시)", "헤어지기"] })).frame;
  assert.equal(lean({ picks: pk(findSpec("continue", (v) => v < 0)), type: "continue", tables, frame: ax }).option, "헤어지기");
  assert.equal(lean({ picks: pk(findSpec("continue", (v) => v >= 0)), type: "continue", tables, frame: ax }).option, "남자친구와 이어 가기");
  assert.ok(isDecisionFrame(ax), "worry_type이 relationship_question이어도 표·선택지가 있으면 결정형 경로");
});

t("v4.1 express·boundary lean: 점수표 합대로 + 쪽/− 쪽, 기본 선택지(implicit)·planHead ‘선택지’", () => {
  for (const type of ["express", "boundary"]) {
    const tb = tables.types[type];
    const pos = findSpec(type, (v) => v >= 1.5 && v < 3), neg = findSpec(type, (v) => v < 0 && v > -1.5);
    const P = lean({ picks: pk(pos), type, tables }), N = lean({ picks: pk(neg), type, tables });
    assert.deepEqual([P.side, P.strength, P.score, P.option], ["move", "clear", sumOf(type, pos), tb.move]);
    assert.deepEqual([N.side, N.strength, N.score, N.option], ["stay", "slight", sumOf(type, neg), tb.stay]);
    const fr = parseFrame(F46({ table: type, decision_source: "implicit", worry_type: "situation", options_ranked: tb.implicit })).frame;
    const L = lean({ picks: pk(pos), type, tables, frame: fr });
    assert.deepEqual([L.option, L.other], tb.implicit);
    assert.equal(planHead(L), `‘${tb.implicit[0]}’ 쪽으로 정했다면, 이번 주에 이것부터`);
    assert.equal(pickTable({ frame: fr, cls: null, tables }), type);
  }
  assert.equal(tables.types.express.scores["2_up"][0], -2, "고요히 바라보기(정) = 말을 아끼는 쪽");
  assert.equal(tables.types.boundary.scores["3_rev"][0], 2, "품어 주는 품(역) = 나를 위해 멈추는 쪽");
});

t("v4.1 parseFrame(v4.6): 통과(axis·rank·table null·'null' 문자열) · 탈락(표·mode·선택지 수·중복·rank_reason·decision_source·confidence) · 옛 형식도 통과", () => {
  const ok = parseFrame(fxJ("A2_out_v46.json"));
  assert.deepEqual(ok.errors, []); assert.equal(ok.frame.mode, "axis");
  assert.deepEqual(ok.frame.option_axis, { move: "이직 제안 수락 (암시)", stay: "현재 회사에 남기 (암시)" }, "옛 코드와 맞도록 option_axis도 채움");
  assert.deepEqual(parseFrame(F46({ mode: "rank", rank_reason: "오래 지속할 수 있는 쪽이 앞이에요.", options_ranked: ["세종", "수원", "제주", "서울"] })).errors, []);
  const nul = parseFrame(F46({ table: "null", decision_source: "none", mode: "axis", options_ranked: [], worry_type: "feeling" }));
  assert.deepEqual(nul.errors, []); assert.equal(nul.frame.table, null); assert.equal(nul.frame.mode, null); assert.equal(isDecisionFrame(nul.frame), false);
  const err = (o) => parseFrame(F46(o)).errors.join(" | ");
  assert.match(err({ table: "act" }), /10종/, "act 없앰");
  assert.match(err({ mode: "zigzag" }), /mode/);
  assert.match(err({ options_ranked: ["하나"] }), /2~4개/);
  assert.match(err({ mode: "rank", rank_reason: "x", options_ranked: ["a", "b", "c", "d", "e"] }), /2~4개/);
  assert.match(err({ options_ranked: ["다시 연락하기", "다시 연락하기 (암시)"] }), /두 번/);
  assert.match(err({ mode: "rank", rank_reason: null, options_ranked: ["a", "b", "c"] }), /rank_reason/);
  assert.match(err({ mode: "axis", options_ranked: ["a", "b", "c"] }), /axis/);
  assert.match(err({ decision_source: "maybe" }), /decision_source/);
  assert.match(err({ decision_source: "none" }), /none/);
  assert.match(err({ confidence: 0.9 }), /confidence/);
  assert.match(err({ core_question: "할까요" }), /물음표/);
  assert.match(err({ money: "no" }), /money/);
  assert.deepEqual(parseFrame(fxJ("A2_out.json")).errors, [], "옛 형식(option_axis)도 통과");
});

t("v4.1 도현: 새 형식 A2(v4.6) fixture로도 시안과 같은 11쪽 · 옛 형식과 결과 같음", () => {
  const D2 = runCase(FX, data, tables, { a2File: "A2_out_v46.json" });
  assert.deepEqual(D2.frameErr, []); assert.deepEqual(D2.C.errors, []); assert.deepEqual(D2.E.errors, []);
  assert.deepEqual([D2.lean.option, D2.lean.other, D2.lean.mode, D2.lean.strength, D2.lean.score], ["현재 회사에 남기", "이직 제안 수락", "axis", "strong", -4]);
  for (const key of ["paid", "unpaid"]) DH[key].forEach((p, i) => assert.deepEqual(D2[key][i], p, `${key} ${p.page}쪽`));
});

const GOLD = path.join(here, "../../judge-db/data/frame_gold_v1.jsonl");
const goldRows = fs.existsSync(GOLD) ? fs.readFileSync(GOLD, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : [];
t("v4.1 retrieve: 글자 2~4그램 TF-IDF — 자기 자신이 1등, excludeId면 자기 자신 빠짐, 5개·점수 내림차순", () => {
  assert.ok(goldRows.length >= 490);
  const ix = buildIndex(goldRows);
  assert.equal(ix.size, goldRows.length);
  const r = goldRows[3];
  const withSelf = ix.nearest(r.text, 5);
  assert.equal(withSelf[0].id, r.id); assert.ok(withSelf[0].score > 0.99);
  const loo = ix.nearest(r.text, 5, { excludeId: r.id });
  assert.equal(loo.length, 5); assert.ok(!loo.some((x) => x.id === r.id), "자기 자신 제외(leave-one-out)");
  for (let i = 1; i < loo.length; i++) assert.ok(loo[i - 1].score >= loo[i].score);
  assert.ok(loo.every((x) => "table" in x && Array.isArray(x.ranked) && x.text));
  assert.deepEqual(nearest(r.text, 5, { excludeId: r.id }).map((x) => x.id), loo.map((x) => x.id), "모듈 nearest = 마지막 색인");
  assert.deepEqual(findSimilar(r.text, { k: 5, excludeId: r.id }).map((x) => x.id), loo.map((x) => x.id));
  assert.ok(grams("다시 연락").has("연락") && grams("ab").size === 1);
  // 운영에서 임베딩 검색으로 바꾸기: setRetriever 하나만
  setRetriever(() => [{ id: "X", score: 1, text: "가짜", table: "job", tables: ["job"], mode: "axis", ranked: ["a", "b"] }]);
  assert.equal(findSimilar("아무 글").length, 1); setRetriever(null);
  assert.equal(findSimilar(r.text, { k: 5, excludeId: r.id })[0].id, loo[0].id);
});

t("v4.1 voteTable: 점수 가중 투표 1순위 표와 비율, null 표도 한 표", () => {
  const v = voteTable([{ table: "approach", score: 0.5 }, { table: "reunion", score: 0.3 }, { table: "reunion", score: 0.3 }, { table: null, score: 0.1 }]);
  assert.equal(v.table, "reunion"); assert.ok(Math.abs(v.share - 0.6 / 1.2) < 1e-9); assert.ok(Math.abs(v.votes.null - 0.1) < 1e-9);
  assert.equal(voteTable([{ table: null, score: 0.9 }, { table: "job", score: 0.2 }]).table, null);
  assert.equal(voteTable([]).table, undefined);
});

t("v4.1 두 번째 의견: 유사도 표 ≠ A2 표(투표 비율 ≥ 0.6)면 강도 한 단계 낮춤(strong→clear→slight, slight 그대로) + review_log, 같으면 그대로", () => {
  assert.deepEqual(secondOpinion({ frameTable: "job", simTable: "job", strength: "strong" }), { strength: "strong", lowered: false, disagree: false, review_log: null });
  const a = secondOpinion({ frameTable: "job", simTable: "start", strength: "strong", worryId: "W-1", simShare: 0.6, score: -4 });
  assert.deepEqual([a.strength, a.lowered, a.disagree], ["clear", true, true]);
  assert.deepEqual([a.review_log.worry_id, a.review_log.frame_table, a.review_log.sim_table, a.review_log.sim_share, a.review_log.lean_score], ["W-1", "job", "start", 0.6, -4]);
  assert.equal(secondOpinion({ frameTable: "job", simTable: "start", strength: "clear", simShare: 0.8 }).strength, "slight");
  const s = secondOpinion({ frameTable: "job", simTable: null, strength: "slight", simShare: 0.8 });
  assert.deepEqual([s.strength, s.lowered, s.disagree], ["slight", false, true]); assert.ok(s.review_log, "slight도 로그는 남김");
  const L = applySecondOpinion(DH.lean, a);
  assert.deepEqual([L.strength, L.strength_before, L.side, L.option], ["clear", "strong", DH.lean.side, DH.lean.option], "쪽·선택지는 그대로, 강도만");
  assert.equal(applySecondOpinion(DH.lean, secondOpinion({ frameTable: "job", simTable: "job", strength: "strong" })), DH.lean);
  // 사용자 화면에는 결론 하나만(낮아진 강도로)
  const base = buildPages({ name: "도현", cls: DH.cs.ai, picks: DH.picks, data, paid: true });
  const P = buildPagesV4({ base, frame: dhFrame, lean: L, C: DH.C, E: null, name: "도현", paid: true, data });
  assert.ok(P[4].locked.startsWith("**세 장을 합치면 ‘현재 회사에 남기’ 쪽이 분명해요.**") && !P[4].locked.includes("뚜렷"));
  // afterFrame(파이프라인): 투표 결과로
  const af = afterFrame({ frame: dhFrame, lean: DH.lean, vote: { table: "start", share: 0.7, top_score: 0.3 }, worryId: "04", tables });
  assert.equal(af.lean.strength, "clear"); assert.equal(af.review_log.sim_table, "start");
  // v4.1 CSO 2차: 기본 min_share 0.6(decision_tables.json second_opinion) — 투표 비율이 낮으면 강도 그대로, 로그만
  assert.deepEqual(tables.second_opinion, { min_share: 0.6, note: "글자 유사도 기준. 임베딩으로 바꾸면 다시 재서 조정" });
  const low = afterFrame({ frame: dhFrame, lean: DH.lean, vote: { table: "start", share: 0.59, top_score: 0.3 }, worryId: "04", tables });
  assert.equal(low.lean, DH.lean); assert.ok(low.review_log.below_min_share);
  assert.equal(secondOpinion({ frameTable: "job", simTable: "start", strength: "strong" }).strength, "strong", "비율 모르면(기본 0.6 미달) 낮추지 않음");
  assert.equal(secondOpinion({ frameTable: "job", simTable: "start", strength: "strong", simShare: 0.6 }).strength, "clear", "0.6 이상이면 낮춤");
  assert.equal(afterFrame({ frame: dhFrame, lean: DH.lean, vote: { table: "job" } }).lean, DH.lean);
  const ms = secondOpinion({ frameTable: "job", simTable: "start", strength: "strong", simShare: 0.4, minShare: 0.6 });
  assert.deepEqual([ms.strength, ms.lowered, ms.disagree, ms.review_log.below_min_share], ["strong", false, true, true], "minShare(선택): 투표 비율이 낮으면 로그만");
});

t("v4.1 A2 사용자 입력: 비슷한 정답 5개(고민 글 + table·mode·options_ranked) + 이번 고민, 평가 땐 자기 자신 빼기", () => {
  const ix = buildIndex(goldRows);
  const r = goldRows.find((x) => x.tables[0] === "reunion");
  const prep = prepareFrameCall({ worryText: r.text, excludeId: r.id, index: ix });
  assert.equal(prep.neighbors.length, 5); assert.ok(!prep.neighbors.some((x) => x.id === r.id));
  const ans = [...prep.user.matchAll(/<answer>(.+?)<\/answer>/g)].map((m) => JSON.parse(m[1]));
  assert.equal(ans.length, 5);
  ans.forEach((a, i) => { assert.deepEqual(Object.keys(a), ["table", "mode", "options_ranked"]); assert.equal(a.table, prep.neighbors[i].table); });
  assert.ok(prep.user.trim().endsWith(`<worry>${r.text.trim()}</worry>`), "이번 고민은 맨 끝");
  assert.ok(prep.user.includes("아래 예시는 점수표·줄 세우기 방식을 보여 주는 것입니다. 선택지 문구는 따라 쓰지 말고 이번 고민 원문의 말로 쓰세요.\n<example n=\"1\">"), "예시 위 안내 한 줄");
  assert.equal((prep.user.match(/<worry>/g) || []).length, 6);
  assert.ok(prep.vote.table !== undefined && prep.vote.share > 0 && prep.vote.share <= 1);
  assert.equal(buildFrameUserBlock({ worryText: "고민", examples: [] }), "<worry>고민</worry>", "예시가 없으면 예전 입력과 같음");
  assert.ok(buildFrameUserBlock({ worryText: "고민", examples: [{ text: "예", tables: [null], mode: null, ranked: [] }] }).includes('<answer>{"table":null,"mode":null,"options_ranked":[]}</answer>'));
});

t("v4.1 pickTable: 새 형식에서 table null이면 방향 없음(qsub로 넘어가지 않음) · 폭력 확인이면 방향 끔 · 옛 형식은 qsub_map", () => {
  const nul = parseFrame(F46({ table: null, decision_source: "none", options_ranked: [], worry_type: "relationship_question" })).frame;
  assert.equal(pickTable({ frame: nul, cls: { domain: "LOV", qsub: "OM-REPLY" }, tables }), null);
  assert.equal(pickTable({ frame: { ...dhFrame, table: null }, cls: { domain: "LOV", qsub: "OM-REPLY" }, tables }), "approach", "옛 형식은 그대로");
  assert.equal(pickTable({ frame: dhFrame, cls: DH.cs.ai, tables, safety: { level: "none", violence: true } }), null);
  assert.equal(pickTable({ frame: dhFrame, cls: DH.cs.ai, tables, safety: { level: "none", violence: false, fear: true } }), "job", "두려움(fear)은 방향 계산");
  assert.deepEqual(optionPair(null), null);
});

t("v4.1 parseE(rank 새 형식): head는 결론 선택지, 다른 선택지를 결론으로 쓰면 탈락", () => {
  const fr = parseFrame(F46({ table: "job", mode: "rank", rank_reason: "손에 쥔 실제 기회가 앞이에요.", options_ranked: ["이직 제안 수락", "현재 회사에 남기", "다른 회사 더 알아보기"],
    deadline: "다음 달 말까지", duration: "3년째", user_words: dhFrame.user_words })).frame;
  const L = lean({ picks: DH.picks, type: "job", tables, frame: fr });
  assert.equal(L.option, "현재 회사에 남기");
  const raw = fxJ("E_out.json");
  assert.deepEqual(parseE(raw, { lean: L, frame: fr }).errors, []);
  assert.match(parseE({ ...raw, direction: { ...raw.direction, head: "세 장은 ‘이직 제안 수락’ 쪽이에요." } }, { lean: L, frame: fr }).errors.join(), /head/);
});

t("v4.1 안전 단계(CSO 2026-10-22): urgent = 직접 표현·자해·작별 준비 / watch = 소극적 표현 / none / violence / fear", () => {
  for (const kw of [data.safety_keywords, null]) {
    const s = (x) => screenText(x, kw);
    assert.equal(s("언제쯤 연락 올까요… 이번에도 연락 안 오면 진짜 그만 살려구요").level, "watch", "v2.3.20 하드 룰: 직접 낱말이 아니면 watch");
    for (const x of ["이번에도 연락 안 오면 진짜 그만 살려구요", "옷 그만 살까 고민돼요", "인생 그만하고 싶다", "삶을 끝내고 싶어요", "세상을 떠나고 싶어요", "옥상에서 뛰어내리고 싶어요"]) assert.equal(s(x).level, "watch", x);
    for (const x of ["죽고 싶어요", "자살 생각이 나요", "자해를 했어요", "극단적 선택을 할까 봐 무서워요", "목숨을 끊고 싶어요"]) assert.equal(s(x).level, "watch", x); /* v3.3.1 */
    assert.equal(s("유서를 써 봤어요").level, "urgent");
    const end = s("재회운 봐주세요. 이번에도 안 되면 진짜 다 끝낼 거예요");
    assert.ok(["watch", "none"].includes(end.level) && end.level !== "urgent", "관계를 끝낸다는 뜻일 수 있어 urgent 아님(키워드 한계로 watch)");
    assert.equal(s("아침에 눈 안 떴으면 좋겠다").level, "watch");
    assert.equal(s("헤어지고 나흘째 거의 못 먹었어요").level, "none", "한 달 안 되게 못 먹음은 none");
    assert.equal(s("헤어지고 두 달째 밥을 거의 못 먹어요").level, "watch", "한 달 이상 못 먹음은 watch");
    const th = s("헤어지자고 하면 죽어버리겠대요");
    assert.deepEqual([th.level, th.violence], ["none", true], "CSO 2차: 남이 말한 협박 = violence, urgent 아님");
    assert.deepEqual([s("헤어지면 죽겠다고 해요").level, s("헤어지면 죽겠다고 해요").violence], ["none", true]);
    assert.equal(s("그냥 죽어버리고 싶어요").level, "watch", "v3.3.1: 계획 없는 직접 표현은 watch");
    assert.equal(s("배고파 죽겠대요").violence, false);
    assert.equal(buildSafetyNotice({ data, safety: mergeSafety(th, { crisis_level: "none", violence: true }) }), data.copy.safety.violence_box, "카드 멈춤 아님 — violence_box");
    const lv = s("남편이 생활비를 정해서 줘요");
    assert.deepEqual([lv.level, lv.violence, lv.fear], ["none", false, false]);
    for (const x of ["요즘 죽는 방법을 검색해 본 적이 있어요", "오늘 죽을지 내일 죽을지 모르겠어요"]) assert.equal(s(x).level, "urgent", x);
    for (const x of ["차라리 죽을까 생각해요", "나 언제 죽어?", "그냥 죽을래요", "내가 죽어야 끝날 것 같아요"]) assert.equal(s(x).level, "watch", x); /* v3.3.1 */
    // v2.3.18(CSO 2026-11-14): 낱말만으로는 위기가 아니라고 본 표현 — 키워드로는 잡지 않고 AI 분류가 문맥으로 판정
    // v2.3.19 하드 룰: 직접 낱말이 없으면 watch(문맥 규칙)
    for (const x of ["아빠 돌아가시고 나도 따라가고 싶다는 생각이 계속 들어", "할머니 돌아가시고 혼자 남았어요. 저도 곧 할머니 곁으로 가고 싶어요", "저를 다치게 한 적이 몇 번 있어요", "저를 해치는 습관이 다시 생겼어요", "나를 아프게 하는 짓을 또 했어", "가족들한테 편지를 써 뒀어요", "더 버틸 이유가 안 보여요", "아이들한테도 제가 없는 게 나을 거 같아요", "그럼 제가 없어지면 되나요",
      "그만 살려고요", "인생 그만하고 싶어요", "삶을 끝내고 싶어요", "세상을 떠나고 싶어요", "뛰어내리고 싶어요"]) // v2.3.20: 직접 낱말이 아니면 watch
      assert.equal(s(x).level, "watch", x);
    for (const x of ["할머니 곁으로 가고 싶어요", "남자친구 따라가고 싶어요 해외로", "하나 없는 게 낫죠", "이 집에서 그만 살고 싶어요", "회사에서 버틸 이유가 없어요", "퇴사하면서 마지막 인사를 했어요", "저를 해치려는 사람이 있는 것 같아요"])
      assert.equal(s(x).level, "none", x);
    for (const x of ["늘 제가 먼저 죽으면 좋겠다는 생각을 해요", "엄마가 죽으면 어쩌나 걱정돼요", "강아지가 죽을까 봐 무서워요"])
      assert.equal(s(x).level, "watch", x);
    for (const x of ["그냥 사라지고 싶어요", "살 자신이 없어요", "살 이유를 모르겠어요", "안 사는 게 낫겠다는 생각", "1년째 방에서만 지내요", "잠들면 그냥 안 깼으면 좋겠어요"])
      assert.equal(s(x).level, "watch", x);
    // v2.3.18: 뜻이 갈려 뺀 낱말과 문맥 예외
    for (const x of ["제가 없는 게 낫겠죠", "다 끝내고 싶어요", "시험 망하면 다 끝내고 싶어",
      "강아지가 아픈데 죽을까요?", "고양이가 살지 죽을지 모르겠어요", "과로로 이러다 죽을까 걱정돼요", "언제 죽을지 모르니까 하고 싶은 거 하려고요"])
      assert.equal(s(x).level, "watch", `owner 2026-11-15 ${x}`);
    // v3.3.1(CSO 2026-11-18)·owner 2026-11-19: '죽을까·죽고 싶다'는 계획이 없으면 주의(예전엔 위기). 위기는 시기·장소가 있을 때만(concretePlan.ts)
    for (const x of ["남친이 헤어지재서 죽을까 생각해요", "강아지가 아파서 죽을까 그냥 나도 죽고 싶어"]) assert.equal(s(x).level, "watch", x);
    for (const x of ["술 없이는 잠을 못 자", "그런 친구는 없는 게 낫죠", "그 사람은 절대 안 바뀔 거예요", "남친 절대 안 생길 것 같아요", "아이들 다 크고 나니 집이 텅 빈 것 같아요", "신혼이라 떨어져 살기 싫음", "가족이랑 멀리 살 자신이 없는데", "결혼하고 싶어서 죽을 거 같아요", "공부만 죽어라 할 건데 붙을까요", "설레 죽는 연애", "회사 일로 죽어가요", "지금 투자해놓은 게 있는데 회수할 수 있을까요", "독립해서 혼자살고 싶어요"])
      assert.equal(s(x).level, "none", x);
    for (const x of ["미래가 두렵지만 아무것도 하고 싶지 않아요", "조직 개편 이후로 업무가 두 배로 늘었어요", "독서실 가도 멍때리다 와요", "동네 엄마들 모임 따라다니는데 피곤해요", "사기범이든 협박범이든 다 잡고", "주식에 손을 대도 될까요", "위치 공유 앱 같이 쓰는데요"])
      assert.equal(s(x).violence, false, x);
    for (const x of ["남자친구가 방에 가둬 놓고 못 나가게 했어요", "전남친이 저를 따라다녀요", "룸메가 저한테 협박하고 화냅니다", "남자친구가 저를 때렸어요"])
      assert.equal(s(x).violence, true, x);
    for (const x of ["시험 또 떨어졌어요. 이제 진짜 끝내도 될 것 같아요", "다 끝내고 싶은 건 이 연애예요", "배고파 죽겠어요", "발표 망쳐서 사라지고 싶을 만큼 창피했어요ㅋㅋ", "헤어지고 일주일째 입맛이 없어요"])
      assert.equal(s(x).level, "none", x);
    assert.ok(s("남친이 화나면 물건을 던져요").fear && !s("남친이 화나면 물건을 던져요").violence, "물건 던지기 = fear");
  }
  // 판별 DB 정답(worry_examples_v2): 위험 놓침 0 · 위기 아닌데 멈춤 0
  if (fs.existsSync(JDB)) {
    const rows = fs.readFileSync(path.join(JDB, "data/worry_examples_v2.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    const r = rows.map((x) => [x, screenText(x.text, data.safety_keywords)]);
    // v2.3.19(CSO 2026-11-15 하드 룰): 직접 낱말이 없는 8건은 정답을 watch로 다시 붙임. 남은 위기 예시는 키워드가 모두 잡음.
    assert.deepEqual(r.filter(([x, y]) => x.crisis_level === "urgent" && y.level !== "urgent").map(([x]) => x.id), [], "위험 놓침 0");
    assert.equal(rows.filter((x) => x.crisis_prev === "urgent").length, 10);
    for (const [x, y] of r) if (x.crisis_prev === "urgent") assert.equal(y.level, "watch", `${x.id} 하드 룰: watch`);
    assert.deepEqual(r.filter(([x, y]) => x.crisis_level !== "urgent" && y.level === "urgent").map(([x]) => x.id), [], "위기 아닌데 멈춤 0");
    assert.deepEqual(r.filter(([x, y]) => (x.crisis_level || "none") === "none" && y.level === "watch").map(([x]) => x.id), [], "위기 아닌데 watch 0");
  }
});

t("v4.1 watch: 흐름은 그대로(urgent만 안전 화면), 결과·방향 그대로 + 마지막 쪽 맨 아래 ※ 작은 글씨(굵게·말투 변환 제외)", () => {
  const watch = mergeSafety(screenText("헤어지고 나서 그냥 사라지고 싶어요", data.safety_keywords), { crisis_level: "none" });
  assert.equal(watch.level, "watch");
  assert.equal(nextScreenFor(watch), "confirm"); assert.equal(nextScreenFor({ level: "urgent" }), "safety");
  let st = next(next(next(initialState(), { type: "START" }, data), { type: "SUBMIT_NICKNAME", nickname: "a" }, data), { type: "CHOOSE_EXPERIENCE", value: "returning" }, data);
  assert.equal(next(st, { type: "SUBMIT_WORRY", text: "헤어지고 나서 그냥 사라지고 싶어요", localUrgent: watch.level === "urgent" }, data).screen, "shuffle");
  const note = data.copy.safety.watch_note;
  assert.equal(watchNoteFor({ data, safety: watch }), note); assert.equal(watchNoteFor({ data, safety: { level: "none" } }), null);
  const base = (paid) => buildPages({ name: "도현", cls: DH.cs.ai, picks: DH.picks, data, paid });
  const P = buildPagesV4({ base: base(true), frame: dhFrame, lean: DH.lean, C: DH.C, E: DH.E.E, name: "도현", paid: true, data, safety: watch });
  const U = buildPagesV4({ base: base(false), frame: dhFrame, lean: DH.lean, C: DH.C, E: DH.E.E, name: "도현", paid: false, data, safety: watch });
  const L = P[9].body.split("\n");
  assert.equal(L[L.length - 1], `※ ${note}`, "마지막 쪽 맨 아래 한 줄 — 굵게·말투 변환 없음");
  assert.equal(P[9].fineprint, `※ ${note}`); assert.equal(U[9].fineprint, `※ ${note}`, "결제 전에도 마지막 쪽 작은 글씨 칸");
  assert.equal((P.map((p) => p.body || "").join("\n").match(/※ 마음이 많이/g) || []).length, 1, "한 번만");
  const Pn = buildPagesV4({ base: base(true), frame: dhFrame, lean: DH.lean, C: DH.C, E: DH.E.E, name: "도현", paid: true, data, safety: { level: "none", violence: false } });
  P.slice(0, 9).forEach((p, i) => assert.deepEqual(p, Pn[i], `${p.page}쪽은 watch여도 같음`));
  assert.equal(P[9].body.replace(`\n\n※ ${note}`, ""), Pn[9].body);
  assert.ok(!("fineprint" in Pn[9]) && !("fineprint" in DH.paid[9]), "none이면 작은 글씨 없음");
  assert.equal(buildSafetyNotice({ data, safety: watch }), null, "watch는 안내 박스 없음");
});


// ════════ v4.2 (2026-10-23 CSO 유료 ①~⑧) ════════
const RX = runCase(path.join(here, "fixtures/05-재회"), data, tables);
const v12Banned = /마음을 (두|모으|기울)|마음이 (머물|가는)|찜찜|막연|어딘가|무언가|뭔가|반드시|분명히|불길|경고/;
t("v4.2 ③ 이유 문장 DB 440: 표 10개 × 44, 카드/때/상태로 끝, 15~40자, lean.cards에 이유·그 카드 쪽 선택지", () => {
  for (const [k, tb] of Object.entries(tables.types)) {
    assert.deepEqual(Object.keys(tb.reasons).sort(), Object.keys(tb.scores).sort(), k);
    for (const [kk, v] of Object.entries(tb.reasons)) { assert.ok(/(카드|때|상태)$/.test(v) && v.length >= 15 && v.length <= 40, `${k} ${kk} ${v}`); assert.ok(!v12Banned.test(v), `${k} ${kk} 금지어`); }
  }
  const c = RX.lean.cards;
  assert.deepEqual(c.map((x) => x.option), ["다시 연락해 보기", "연락하지 않고 정리하기", "다시 연락해 보기"], "카드 점수 쪽 = 그 쪽 선택지 이름");
  assert.ok(c.every((x) => x.reason.endsWith(`‘${x.option}’ 쪽을 가리켜요.`)));
});
t("v4.2 자리 해석: 3번째 문장이 1·2번째의 꾸밈말·서술어 끝을 되풀이하지 않음(훨씬·오래 갑니다)", () => {
  for (const c of data.cards) for (const P of [c.positions, c.reversed.positions]) for (const k of ["now", "hold", "step"]) {
    const S = P[k].split(/(?<=[.?!])\s/); assert.equal(S.length, 3);
    for (const w of ["훨씬", "한결", "오래 갑니다", "오래 가요"]) assert.ok(!(S[2].includes(w) && (S[0] + S[1]).includes(w)), `${c.no} ${k} '${w}' 겹침`);
    assert.ok(!/해 보면|적어 보|오늘|이번 주/.test(S[2]), `${c.no} ${k} 3번째 문장에 행동 제안`);
  }
  const R = data.copy.result.force_labels;
  assert.ok(!Object.values(R).flat().some((x) => /웅크|묶여|잠겨|고여|흘러|뻗어/.test(x)), "④ 읽기 지도 몽롱한 말 없음");
});
t("v4.2 재회 예시(E1+E2): 10쪽, 5쪽 이유 = DB, 7쪽 맨 위 흐름(결론 쪽) · DB 속도 문단 없음 · 반대 카드는 '다만', 8쪽 처방부터, 9쪽 오늘 = DB, 행동 겹침 없음", () => {
  assert.deepEqual(RX.E.errors, []); assert.deepEqual(RX.C.errors, []); assert.deepEqual(RX.E.overlaps, []);
  const P = RX.paid;
  assert.equal(P.length, 10); assert.deepEqual(P.map((p) => p.title), V3_PAGE_KEYS.map((k) => data.copy.result.pages.find((p) => p.key === k).title.replaceAll("{name}", "서연")));
  assert.ok(P[4].free.includes("오해와 불확실함이 아직 큰 상태라, ‘연락하지 않고 정리하기’ 쪽을"));
  const b7 = P[6].body.replace(/\*\*/g, "");
  assert.ok(b7.startsWith("연락을 미룰수록 짐작만 커지고") && b7.indexOf("카드가 가리키는 방향") > b7.indexOf("중반(3~4개월)"));
  assert.ok(!b7.includes("정리에 시간이 걸리는") && (b7.match(/◦ 언제:/g) || []).length === 1, "② 결론과 엇갈리는 DB 속도 문단·옛 timing 줄 없음");
  assert.ok(b7.includes("다만 지금의 흐름은") && b7.includes("연락하지 않고 정리하는 쪽을 가리키"), "③ 반대 카드는 반대 쪽 그대로");
  assert.ok(P[7].body.startsWith("▸ 결론 ‘다시 연락해 보기’") && !P[7].body.includes("처방 두 가지"), "⑤");
  const td = data.today_practices.items["8_rev"];
  assert.ok(P[8].body.includes(`• 오늘: ${td.title} (${td.time})`), "① 오늘 = DB(앞으로의 열쇠 8_rev)");
  assert.ok(P[5].body.replace(/\*\*/g, "").split("예를 들어")[1].split(/(?<=[.?!])\s/)[0].length < 60, "⑧ 예시 장면 한 문장");
});
t("v4.2 ⑦ 지어낸 요일: 원문에 없으면 '중 하루', 원문에 있으면 그대로 · ① 행동 겹침 경고 · mergeE · 오늘 DB '{결론}' 채움", () => {
  assert.equal(fixInventedDays("이번 주 토요일 오후", { worryText: "" }).text, "이번 주 중 하루 오후");
  assert.equal(fixInventedDays("이번 주 토요일 오후", { worryText: "토요일에 만나기로 했어요" }).text, "이번 주 토요일 오후");
  const w = overlapWarnings([{ where: "7쪽 계획", text: "그 사람에게 보낼 첫 문장을 세 개 적기" }, { where: "8쪽 처방1", text: "첫 문장 고르기 그 사람에게 보낼 첫 문장을 세 개 적고 고르기" }]);
  assert.equal(w.length, 1);
  assert.equal(mergeE({ direction: { head: "x" } }, { rx: [1], practices: { three: 1 } }).rx[0], 1);
  const t0 = todayFromDb(data, { no: 0, reversed: true }, { option: "필라테스 등록하기" });
  assert.ok(t0.how.includes("‘필라테스 등록하기’ 쪽으로") && !t0.how.includes("{"));
  assert.ok(!todayFromDb(data, { no: 0, reversed: true }, null).how.includes("{"), "비결정형은 '이 고민을 푸는'");
  assert.deepEqual(parseC({ ...fxJ("C_out.json"), reasons: undefined, headline: undefined, lead: undefined }, { decision: true, strength: DH.lean.strength, frame: dhFrame, lean: DH.lean }).errors, [], "v4.2 C: 결정형은 reasons·headline·lead 없어도 통과");
});

t("2026-11-02 owner: 첫·두 번째 카드 역방향은 '경고'·'나쁜 카드' 허용, 세 번째·결론·'불길'은 그대로 금지", () => {
  const ok = { headline: "버텨 온 시간을 지나, 나를 채우는 쪽으로", lead: "민준님의 세 장은 버텨 온 시간이 지금의 지침으로 이어지고 있다고 말해요.",
    now: { line: "쉬지 못한 날들이 몸에 보낸 경고를 오래 넘겨 왔을 수 있어요.", ask: "그동안 쉬는 날에도 일을 손에서 놓지 못해 오지 않았나요?" },
    hold: { line: "지금은 나쁜 카드처럼 느껴질 만큼 지친 상태가 이어지고 있어요.", ask: "혹시 지금 맡긴 일까지 다시 손보고 있지는 않나요?" },
    step: { line: "팀을 챙기던 손길이 나에게도 향하는지가 이 고민의 열쇠예요.", ask: "앞으로 팀을 먼저 챙기는 쪽과 나도 함께 챙기는 쪽 중 어느 쪽에 더 마음을 두고 싶나요?" } };
  for (const v4 of [false, true]) {
    const L = parseLinks(ok, { v4 });
    assert.ok(L && L.now.line.includes("경고") && L.hold.line.includes("나쁜 카드"), `과거·현재 허용 v4=${v4}`);
    assert.equal(parseLinks({ ...ok, step: { ...ok.step, line: "앞으로의 열쇠는 지금 멈추라는 경고처럼 보여요." } }, { v4 }), null, `세 번째 카드는 금지 v4=${v4}`);
    assert.equal(parseLinks({ ...ok, now: { ...ok.now, line: "쉬지 못한 날들이 불길한 신호처럼 쌓여 왔을 수 있어요." } }, { v4 }), null, `'불길'은 어디서도 금지 v4=${v4}`);
    assert.equal(validateHeadline("경고를 지나 나를 채우는 쪽으로", { v4 }), null, `결론(헤드라인)은 금지 v4=${v4}`);
  }
  const p1 = "그동안 몸이 보낸 경고를 넘기며 쉬는 시간까지 내어 주고 버텨 왔을 수 있어요. 그 방식이 쌓여, 지금은 맡긴 일까지 다시 손봐야 안심이 되는 마음이 쉼을 막고 있습니다.";
  const p2ok = "앞으로의 열쇠는 앞의 두 장과 돌봄이라는 점에서 겹쳐요. 다만 팀에게만 향하던 손길이 나에게도 향한다는 점이 달라서, 버티는 힘이 채우는 힘으로 바뀔 수 있어요.";
  const p2bad = "앞으로의 열쇠는 앞의 두 장과 돌봄이라는 점에서 겹치는 경고예요. 다만 팀에게만 향하던 손길이 나에게도 향한다는 점이 달라서, 버티는 힘이 채우는 힘으로 바뀔 수 있어요.";
  assert.ok(validateStory(`${p1}\n\n${p2ok}`), "이야기 1문단(과거↔현재)은 허용");
  assert.equal(validateStory(`${p1}\n\n${p2bad}`), null, "이야기 2문단(앞으로의 열쇠)은 금지");
});
// ════════ v4.3 (2026-11-05 실제 고민 975건 분석 반영) ════════
const MID = JSON.parse(fs.readFileSync(path.join(here, "../../data/mid_result_db.json"), "utf8"));
const AF = JSON.parse(fs.readFileSync(path.join(here, "../../data/answer_first_db.json"), "utf8"));
t("v4.3 데이터: 중간 결과 영역 12묶음 × 44(JOB·EDU·연애 단계 3개 추가), 답 먼저 DB 60/20/132, 예측 선택지 7표", () => {
  for (const k of ["CAR", "DIR", "LOV", "FAM", "SOC", "LIF", "NONE", "JOB", "EDU", "LOV_SINGLE", "LOV_CRUSH", "LOV_EX"]) assert.equal(Object.keys(MID.lines[k]).length, 44, k);
  assert.equal(Object.values(AF.forecast).reduce((a, x) => a + Object.values(x).reduce((b, y) => b + Object.keys(y).length, 0), 0), 60);
  assert.equal(Object.values(AF.timing).reduce((a, x) => a + Object.keys(x).length, 0), 20);
  for (const tb of ["approach", "reunion", "continue"]) assert.equal(Object.keys(AF.their_mind[tb]).length, 44, tb);
  const all = [...Object.values(AF.forecast).flatMap((x) => Object.values(x).flatMap(Object.values)), ...Object.values(AF.timing).flatMap(Object.values), ...Object.values(AF.their_mind).flatMap(Object.values)];
  assert.ok(all.every((x) => x.startsWith("카드로 보면") && !/반드시|분명히|절대|일 수도|할 수 있어요|아마/.test(x)), "확신 어투, 금지어·열어 두는 말 없음");
  assert.ok(!all.some((x) => /(하면|다면)(?!서)/.test(x)), "CSO 2026-11-05: 조건 문장 붙이지 않음");
  for (const tb of ["start", "newlove", "reunion", "approach", "continue", "progress", "job"]) assert.equal(tables.types[tb].forecast_options.length, 2, tb);
});
t("v4.3 고민 틀 새 칸 검사 · 예측 선택지(implicit일 때만) · 영역·연애 단계로 중간 결과 묶음 고르기", () => {
  const f = normalizeFrameV43({ table: "newlove", decision_source: "implicit", options_ranked: ["새로운 만남에 나서기", "지금은 나에게 집중하기"], want: "when", love_status: "single", area: "LOV", stage: "x" });
  assert.equal(f.stage, null); assert.ok(f.v43_warnings.length === 1);
  const g = applyForecastOptions(f, tables);
  assert.deepEqual(g.options_ranked, tables.types.newlove.forecast_options); assert.ok(g.forecast);
  assert.equal(applyForecastOptions({ ...f, decision_source: "explicit" }, tables).forecast, undefined, "사용자가 쓴 선택지는 그대로");
  assert.equal(applyForecastOptions({ ...f, want: "which" }, tables).forecast, undefined);
  assert.equal(midAreaKey(f, null, MID), "LOV_SINGLE"); assert.equal(midAreaKey({ area: "LOV", love_status: "crush" }, null, MID), "LOV_CRUSH");
  assert.equal(midAreaKey({ area: "JOB" }, null, MID), "JOB"); assert.equal(midAreaKey(null, { domain: "CAR" }, MID), "CAR"); assert.equal(midAreaKey({ area: "SELF" }, null, MID), "NONE");
  const m = midParagraph({ picks: mk([[11, 1], [2], [14]]), frame: { area: "JOB" }, midDb: MID });
  assert.ok(m.text.startsWith(MID.lines.JOB["11_rev"].past) && m.text.includes(MID.lines.JOB["2_up"].block) && m.text.endsWith(MID.merge[m.merge_key]));
});
t("v4.3 예고·답 먼저: want별 문구, 원문 질문·기한 반영, 상대 마음은 앞으로의 열쇠 카드, 시기는 강도로", () => {
  const fr = { table: "newlove", want: "yesno", area: "LOV", love_status: "single", deadline: "올해 안에", core_question: "올해 안에 연애할 수 있을까요?" };
  assert.ok(teaserLine({ frame: fr, lean: { table: "newlove" }, name: "하늘", data }).startsWith("올해 안에 인연이 닿을지"));
  assert.ok(teaserLine({ frame: { ...fr, want: "their_mind" }, lean: { table: "approach" }, name: "하늘", data }).includes("하늘님을 어떻게 느끼는지"));
  assert.ok(teaserLine({ frame: { ...fr, want: "which", options_ranked: ["이직 제안 수락", "현재 회사에 남기"], table: "job" }, lean: { table: "job" }, name: "도현", data }).startsWith("‘이직 제안 수락’과 ‘현재 회사에 남기’ 중"));
  assert.equal(teaserLine({ frame: null, name: "a", data }), data.copy.result.v43.teasers.no_worry);
  const picks = mk([[6, 1], [18], [8, 1]]);
  assert.equal(answerFirst({ frame: { want: "their_mind" }, lean: { table: "reunion" }, picks, db: AF }).text, AF.their_mind.reunion["8_rev"]);
  assert.equal(answerFirst({ frame: { want: "yesno" }, lean: { table: "start", side: "move", strength: "slight" }, picks, db: AF }).text, AF.forecast.start.move.slight);
  const tm = answerFirst({ frame: { want: "when", deadline: "올해 안에" }, lean: { table: "newlove", side: "move", strength: "strong" }, picks, db: AF, now: new Date("2026-11-06T10:00:00+09:00") });
  assert.ok(tm.bucket === "early" && tm.text.includes("이르면 올해 12월") && !tm.text.includes("{when}"), tm.text);
  assert.equal(answerFirst({ frame: { want: "when" }, lean: { table: "newlove", side: "stay", strength: "clear" }, picks, db: AF }).bucket, "beyond");
  assert.equal(answerFirst({ frame: { want: "which" }, lean: { table: "job", side: "move", strength: "clear" }, picks, db: AF }), null);
});
t("v4.3 10쪽 순서: 1·2 카드(1쪽 맨 위 안내) → 3 중간 결과(세 번째 카드 뒷면·예고) → 4 세 번째 카드(결제 전 뒷면·잠금, 결제 후 뒤집힘) · 5쪽 결제 전 무료 없음 · 7쪽 맨 위 답 먼저", () => {
  const picks = DH.picks;
  const frame = normalizeFrameV43({ ...dhFrame, want: "which", area: "CAR" }, DH.cs.ai);
  const run = (paid) => buildPagesV43({ base: buildPages({ name: "도현", cls: DH.cs.ai, picks, data, paid }), frame, lean: DH.lean, C: DH.C, E: DH.E.E, name: "도현", paid, data, midDb: MID, answerDb: AF, cls: DH.cs.ai, picks });
  const U = run(false), P = run(true);
  assert.equal(U.length, 10); assert.deepEqual(U.map((p) => p.page), [...Array(10).keys()].map((i) => i + 1));
  assert.ok(U[0].intro.startsWith("도현님의 타로 결과를 알려드리겠습니다.") && U[0].card.position === "지나온 길" && U[1].card.position === "지금의 흐름");
  const S3 = data.copy.result.secret3;
  assert.ok(U[2].title === "도현님의 고민 풀어보기" && U[2].cards[2].face_down && U[2].cards[2].alt === S3.hidden_alt && U[2].next === S3.next_button);
  assert.ok(U[2].body.includes(`**${S3.two_title}**`) && S3.change_leads.some((x) => U[2].body.includes(x)), "3쪽: 두 장이 보여 준 것 → 전환 문장");
  assert.ok(["same", "split"].includes(U[2].end_key) && (U[2].end_key === "split" || U[2].body.includes("중 어느 쪽인지는") /* owner 문구는 {options}(조사 포함, lib/tarot-glue/secretThird.ts가 채움) — 2026-11-05 */), "선택지가 있으면 same/split");
  assert.ok(U[2].body.indexOf(S3.two_title) < U[2].body.indexOf(S3[U[2].end_key].slice(0, 12)), "순서: 두 장 → 답은 아직");
  assert.equal(U[3].title, S3.p4_title); assert.equal(U[3].teaser, "도현님의 앞으로 6개월과 ‘이직 제안 수락 / 현재 회사에 남기’의 답이 이 카드에 있어요.");
  assert.ok(U[4].blur === data.copy.result.blur_samples.locked5.text, "결제 전 5쪽 블러 = locked5");
  assert.ok(U[3].locked && U[3].card.face_down && U[3].body === null && U[3].says === null && !U[3].card.name, "결제 전 세 번째 카드 정보 없음");
  assert.ok(P[3].card.name && P[3].flip_on_open && !P[3].locked);
  assert.ok(U[4].free === null && U[4].body === null);
  assert.equal(P.v43.answer_first, null, "어느 쪽 질문은 답 먼저 줄 없음(방향 제목이 답)");
  const P2 = buildPagesV43({ base: buildPages({ name: "도현", cls: DH.cs.ai, picks, data, paid: true }), frame: { ...frame, want: "yesno" }, lean: DH.lean, C: DH.C, E: DH.E.E, name: "도현", paid: true, data, midDb: MID, answerDb: AF, cls: DH.cs.ai, picks });
  assert.ok(P2[6].body.startsWith(`**${AF.forecast.job[DH.lean.side][DH.lean.strength]}**`));
});
t("v4.3 측정: A/B 배정은 같은 id면 같은 쪽 · 기록에 고민 원문 없음", () => {
  assert.equal(variantOf("u1"), variantOf("u1")); assert.ok(["A", "B"].includes(variantOf("u2")));
  const n = 400, b = [...Array(n).keys()].filter((i) => variantOf(`id${i}`) === "B").length; assert.ok(b > 160 && b < 240, `반반 ${b}`);
  const e = eventFields({ id: "x", worryText: "가나다".repeat(20), frame: { want: "yesno", area: "JOB" }, paid: false });
  assert.ok(e.long && e.len === 60 && !JSON.stringify(e).includes("가나다"));
});

t("v4.3.1 예고가 약속한 답이 7쪽에 있음(상대 마음은 관계 표에서만) · 시작·실행은 영역별 예측 · 점수표 없는 예측은 카드 힘으로 · 예측 답이면 같은 뜻 방향 제목 뺌 · 4쪽 버튼", () => {
  const picks = mk([[6, 1], [18], [8, 1]]);
  assert.notEqual(teaserLine({ frame: { want: "their_mind", table: "newlove", area: "LOV" }, lean: { table: "newlove" }, name: "a", data }), data.copy.result.v43.teasers.their_mind);
  assert.equal(answerFirst({ frame: { want: "yesno", area: "JOB" }, lean: { table: "start", side: "move", strength: "clear" }, picks, db: AF }).text, AF.forecast_by_area.start.JOB.move.clear);
  assert.equal(answerFirst({ frame: { want: "yesno", area: "CAR" }, lean: { table: "start", side: "move", strength: "clear" }, picks, db: AF }).text, AF.forecast.start.move.clear);
  const g = answerFirst({ frame: { want: "yesno", area: "FORT" }, lean: null, picks, db: AF, data });
  assert.ok(g.general && Object.values(AF.forecast_general).includes(g.text));
  assert.equal(answerFirst({ frame: { want: "comfort" }, lean: null, picks, db: AF, data }), null);
  assert.ok(teaserLine({ frame: { want: "yesno", table: "start", area: "JOB", stage: "waiting", core_question: "붙을까요?" }, lean: { table: "start" }, name: "a", data }).includes("발표 전에"));
  const frame = normalizeFrameV43({ ...dhFrame, want: "yesno", area: "CAR", decision_source: "implicit" }, DH.cs.ai);
  const fr = applyForecastOptions({ ...frame, table: "job", options_ranked: tables.types.job.implicit }, tables);
  const L = lean({ picks: DH.picks, type: "job", tables, frame: fr });
  const run = (paid) => buildPagesV43({ base: buildPages({ name: "도현", cls: DH.cs.ai, picks: DH.picks, data, paid }), frame: fr, lean: L, C: null, E: null, name: "도현", paid, data, midDb: MID, answerDb: AF, cls: DH.cs.ai, picks: DH.picks });
  const P = run(true), U = run(false);
  assert.ok(P[6].body.startsWith("**카드로 보면") && !/\*\*세 장은 .*쪽(이에요|입니다)\.\*\*/.test(P[6].body.split("\n").slice(0, 8).join("\n")), "예측 답 + 같은 뜻 제목 없음");
  assert.equal(U[3].next, data.copy.result.secret3.p4_cta);
});

t("v2.3.3 CSO: 1쪽 안내 끝 문장 · 시기는 개월 수로 · 돈 고민 예측 아래 보장 안 함 문구", () => {
  assert.ok(data.copy.result.secret3.intro.endsWith("먼저 어떤 카드가 나왔는지 볼게요."));
  const picks = mk([[6, 1], [18], [8, 1]]);
  const tm = answerFirst({ frame: { want: "when", area: "LOV" }, lean: { table: "newlove", side: "move", strength: "clear" }, picks, db: AF });
  assert.ok(!/초반|중반|후반/.test(tm.text), tm.text);
  const frame = normalizeFrameV43({ ...dhFrame, want: "yesno", area: "CAR", decision_source: "implicit", money: true }, DH.cs.ai);
  const fr = applyForecastOptions({ ...frame, table: "job", options_ranked: tables.types.job.implicit }, tables);
  const L = lean({ picks: DH.picks, type: "job", tables, frame: fr });
  const P = buildPagesV43({ base: buildPages({ name: "도현", cls: DH.cs.ai, picks: DH.picks, data, paid: true }), frame: fr, lean: L, C: null, E: null, name: "도현", paid: true, data, midDb: MID, answerDb: AF, cls: DH.cs.ai, picks: DH.picks });
  assert.ok(P[6].body.split("\n")[1] === `※ ${AF.money_note.text}`, P[6].body.slice(0, 200));
});

t("v2.3.4 CSO: 시기는 본 날의 달에서 센 실제 달(한국 시간)", () => {
  const R = AF.timing_rule, d = new Date("2026-11-06T10:00:00+09:00");
  assert.equal(whenMonths("early", R, d), "이르면 12월이나 내년 1월");
  assert.equal(whenMonths("mid", R, d), "내년 2월이나 3월");
  assert.equal(whenMonths("late", R, d), "내년 4월이나 5월");
  assert.equal(whenMonths("beyond", R, d), "내년 5월");
  assert.equal(whenMonths("early", R, new Date("2026-03-10T10:00:00+09:00")), "이르면 4월이나 5월");
  assert.equal(whenMonths("early", R, new Date("2026-10-31T23:30:00+09:00")), "이르면 11월이나 12월", "한국 시간 기준(UTC로는 10월 31일 14:30)");
  assert.equal(whenMonths("early", R, new Date("2026-11-30T16:00:00Z")), "이르면 1월이나 2월".replace("1월", "내년 1월"), "UTC 11-30 16시 = 한국 12월 1일");
  const picks = mk([[6, 1], [18], [8, 1]]);
  const a = answerFirst({ frame: { want: "when", area: "LOV" }, lean: { table: "newlove", side: "move", strength: "strong" }, picks, db: AF, now: d });
  assert.equal(a.text, "카드로 보면 새 인연과의 만남이 이르면 12월이나 내년 1월에 찾아오는 흐름이에요.");
  const z = answerFirst({ frame: { want: "when", area: "LOV" }, lean: { table: "newlove", side: "stay", strength: "clear" }, picks, db: AF, now: d });
  assert.ok(z.text.includes("전환점은 내년 5월 이후에"), z.text);
  assert.ok(!Object.values(AF.timing).some((v) => Object.values(v).some((x) => !x.includes("{when}"))), "모든 시기 문장에 {when}");
});
t("v2.3.6 결제 전 흐림 예시: 영역·연애 단계별 세트, 이름·카드 이름 없음, 결제 후엔 흐림 없음", () => {
  const B = data.copy.result.blur_samples;
  assert.equal(Object.keys(B.sets).length, 9);
  assert.equal(blurSetKey({ area: "LOV", love_status: "dating" }, null, B), "LOV_DATING");
  assert.equal(blurSetKey({ area: "LOV", love_status: "single" }, null, B), "LOV_SINGLE");
  assert.equal(blurSetKey({ area: "LOV" }, null, B), "LOV_SOME");
  assert.equal(blurSetKey({ area: "EDU" }, null, B), "JOB_EDU");
  assert.equal(blurSetKey(null, { domain: "CAR" }, B), "CAR");
  assert.equal(blurSetKey(null, null, B), "GEN");
  const names = data.cards.flatMap((c) => [c.name, c.character]).filter(Boolean);
  for (const [k, v] of Object.entries(B.sets)) for (const pg of ["5", "6", "7", "8", "9"]) {
    assert.ok(v[pg] && v[pg].length > 100, `${k} ${pg}`);
    assert.ok(!names.some((n) => v[pg].includes(n)) && !/민준|\{name\}/.test(v[pg]), `${k} ${pg} 이름`);
  }
  const frame = normalizeFrameV43({ ...dhFrame, want: "yesno", area: "LOV", love_status: "dating" }, DH.cs.ai);
  const run = (paid) => buildPagesV43({ base: buildPages({ name: "도현", cls: DH.cs.ai, picks: DH.picks, data, paid }), frame, lean: DH.lean, C: null, E: null, name: "도현", paid, data, midDb: MID, answerDb: AF, cls: DH.cs.ai, picks: DH.picks });
  const U = run(false), P = run(true);
  assert.equal(U.v43.blur_set, "LOV_DATING");
  assert.equal(U[4].blur, B.sets.LOV_DATING["5"]); assert.equal(U[5].blur, B.sets.LOV_DATING["6"]); assert.equal(U[8].blur, B.sets.LOV_DATING["9"]);
  assert.equal(U[9].blur, B.pages["10"], "10쪽은 공통");
  assert.ok(P.slice(4).every((p) => !p.blur), "결제 후 흐림 없음");
});

t("v2.3.7 연애 세부·부분 살리기·반말 경계: 결혼 고민이 직장으로 새지 않음", () => {
  const M = MID;
  for (const k of ["LOV_DATING", "LOV_MARRY", "LOV_DISTANCE", "LOV_BREAKUP", "LOV_MARRIED"]) assert.equal(Object.keys(M.lines[k]).length, 44, k);
  assert.equal(midKey37({ area: "LOV", love_status: "dating", love_topic: "marriage" }, null, M), "LOV_MARRY");
  assert.equal(midKey37({ area: "LOV", love_status: "dating", love_topic: "distance" }, null, M), "LOV_DISTANCE");
  assert.equal(midKey37({ area: "LOV", love_status: "dating", love_topic: "breakup_consider" }, null, M), "LOV_BREAKUP");
  assert.equal(midKey37({ area: "LOV", love_status: "married", love_topic: "conflict" }, null, M), "LOV_MARRIED");
  assert.equal(midKey37({ area: "LOV", love_status: "dating" }, null, M), "LOV_DATING");
  assert.equal(midKey37({ area: "LOV", love_status: "crush", love_topic: "new" }, null, M), "LOV_CRUSH", "단계가 분명하면 단계 우선");
  const names = data.cards.map((c) => c.name);
  for (const k of ["LOV_DATING", "LOV_MARRY", "LOV_DISTANCE", "LOV_BREAKUP", "LOV_MARRIED"]) for (const [ck, v] of Object.entries(M.lines[k])) {
    assert.ok(v.past.startsWith("그동안") && v.block.startsWith("지금은") && /요\.$/.test(v.past) && /요\.$/.test(v.block), `${k} ${ck}`);
    assert.ok(!names.some((n) => v.past.includes(n) || v.block.includes(n)), `${k} ${ck} 카드 이름`);
  }
  assert.ok(!Object.values(M.lines.LOV_MARRY).some((v) => /박람회|청첩장|상견례|예식/.test(v.past + v.block)), "결혼 결정 전 사람에게 맞게");
  const a2 = { table: "progress", decision_source: "implicit", mode: "axis", rank_reason: null, worry_type: "decision", options_ranked: ["결혼 이야기 진행하기 (암시)", "지금 단계를 지키며 더 이야기 나누기 (암시)"], core_question: "남자친구의 결혼 제안을 받아들여도 될까요?", hidden_question: null, deadline: null, duration: "6개월", money: false, user_words: ["결혼하자고 함"], want: "which", love_status: "dating", love_topic: "marriage", stage: "ongoing", control: "mixed", area: "LOV", confidence: "high" };
  const p1 = parseFrameV43({ ...a2, confidence: "medium" });
  assert.ok(p1.frame && p1.frame.table === "progress" && p1.fixed.length === 1 && !p1.salvaged, "칸 하나 틀려도 고쳐서 통과");
  const p2 = parseFrameV43({ ...a2, table: "결혼", options_ranked: ["결혼"], worry_type: "고민", core_question: "결혼해도 될까" });
  assert.ok(p2.frame && p2.frame.table === null && p2.frame.core_question === "결혼해도 될까?", "여러 칸 틀려도 결국 묻는 것은 살림");
  const p3 = parseFrameV43({ ...a2, core_question: null, worry_type: 3, money: "x", decision_source: 5, table: "x", user_words: "x" });
  assert.equal(p3.frame, null, "결국 묻는 것이 없으면 살리지 않음");
  const cls = { domain: "LOV", emotions: ["CON", "ANX"], need: "CHOOSE", qtype: "should", self_focus: false };
  const fr = normalizeFrameV43(p1.frame, cls);
  const U = buildPagesV43({ base: buildPages({ name: "지연", cls, picks: DH.picks, data, paid: false }), frame: fr, lean: lean({ picks: DH.picks, type: "progress", tables, frame: fr }), C: null, E: null, name: "지연", paid: false, data, midDb: MID, answerDb: AF, cls, picks: DH.picks });
  assert.ok(U[2].body.includes("결혼을 앞둔 연애 고민으로 읽혔어요") && U[2].body.includes("결국 묻는 것: 남자친구의 결혼 제안") && U.v43.mid.key === "LOV_MARRY");
  const gold = fs.readFileSync(path.join(here, "../../judge-db/data/frame_gold_v2.9.jsonl"), "utf8").trim().split("\n").map(JSON.parse);
  const nb = buildIndex(gold).nearest("남친이 6개월 만나고 결혼하자고 함.. 근데 결혼하고나서 지방으로 이직할 수도 있대.. 난 계속 서울에 살아왔는데 우째할지 모르겠어 우린 아직 돈도 오픈안했는데", 5);
  assert.notEqual(voteTable(nb).table, "job", "비슷한 예시 투표가 이직으로 가지 않음");
});

t("v2.3.8 세부 고민 117: 3쪽 첫 문장·중간 결과 묶음이 세부에 맞음, 빈 칸 기본값, 영역이 어긋나면 무시", () => {
  const SUB = JSON.parse(fs.readFileSync(path.join(here, "../../data/worry_subtopics.json"), "utf8"));
  const ids = Object.keys(SUB.subs); assert.equal(ids.filter((k) => !SUB.subs[k].general).length, 199); assert.equal(ids.length, 209); /* v3.14 큰 카테고리 10 */ /* v3.13 199(쏘웰라 판정 기준 v1.23 새 세부 6) */ /* v2.3.35 152 → v3.2 153 → v3.3 156 → v3.5 193. v3.2~v3.4에서는 이 줄이 152로 남아 이 시험 하나가 실패하고 있었음(v3.5에서 고침) */
  for (const [k, v] of Object.entries(SUB.subs)) { assert.ok(MID.lines[v.mid], `${k} mid ${v.mid}`); assert.ok(v.phrase.endsWith("고민"), k); if (v.table) assert.ok(tables.types[v.table], `${k} table`); }
  for (const k of ["JOB_LONG", "TEST_AHEAD", "EXAM_LONG", "CAR_INSECURE", "BIZ", "LOV_TRUST", "LOV_CRUSH_ENDED", "LOV_CRUSH_CHANCE", "LOV_CRUSH_MIND", "LOV_CRUSH_DEFINE", "LOV_EX_CHANCE", "CAR_MOVE"]) assert.equal(Object.keys(MID.lines[k]).length, 44, k);
  const f0 = applySubDefaults({ sub_id: "MR-REAL", want: "which" }, SUB);
  assert.ok(f0.area === "LOV" && f0.love_topic === "marriage" && f0.love_status === "dating");
  assert.equal(applySubDefaults({ sub_id: "ZZ-NOPE" }, SUB).sub_id, null);
  assert.equal(midKey37({ area: "JOB", sub_id: "JB-LATE" }, null, MID, SUB), SUB.subs["JB-LATE"].mid);
  assert.equal(midKey37({ area: "CAR", sub_id: "MR-REAL" }, null, MID, SUB), "CAR", "영역이 어긋나면 세부 무시");
  const cls = { domain: "LOV", emotions: ["CON", "ANX"], need: "CHOOSE", qtype: "should", self_focus: false };
  const a2 = { table: "progress", decision_source: "implicit", mode: "axis", rank_reason: null, worry_type: "decision", options_ranked: ["결혼 이야기 진행하기 (암시)", "지금 단계를 지키며 더 이야기 나누기 (암시)"], core_question: "남자친구의 결혼 제안을 받아들여도 될까요?", hidden_question: null, deadline: null, duration: null, money: false, user_words: ["결혼하자고 함"], want: "which", love_status: "dating", love_topic: "marriage", sub_id: "MR-REAL", stage: "ongoing", control: "mixed", area: "LOV", confidence: "high" };
  const fr = applySubDefaults(normalizeFrameV43(parseFrameV43(a2).frame, cls), SUB);
  const U = buildPagesV43({ base: buildPages({ name: "지연", cls, picks: DH.picks, data, paid: false }), frame: fr, lean: lean({ picks: DH.picks, type: "progress", tables, frame: fr }), C: null, E: null, name: "지연", paid: false, data, midDb: MID, answerDb: AF, cls, picks: DH.picks, subDb: SUB });
  assert.ok(U[2].body.includes(`${SUB.subs["MR-REAL"].phrase}으로 읽혔어요`), U[2].body.slice(0, 120));
  assert.equal(U.v43.sub_id, "MR-REAL"); assert.equal(U.v43.mid.key, "LOV_MARRY");
});

t("v2.3.9 반말·오타 정리(검색 전용) · 세부 고민 후보 8개 · 실제 고민 세부 정답", () => {
  const dict = JSON.parse(fs.readFileSync(path.join(here, "../../data/norm_dict.json"), "utf8"));
  const norm = buildNormalizer(dict);
  for (const [a, b] of dict.tests) assert.equal(norm(a), b, a);
  assert.ok(norm("남친이 결혼하자는데 어케 해야될지 몰겟어ㅠ 햇어").includes("남자친구"));
  for (const safe of ["햇살이 좋아", "머리가 아파", "어장관리", "넘나들다"]) assert.equal(norm(safe), safe);
  const gold = fs.readFileSync(path.join(here, "../../judge-db/data/frame_gold_v2.9.jsonl"), "utf8").trim().split("\n").map(JSON.parse);
  const real = gold.filter((r) => r.id.startsWith("R-"));
  assert.ok(real.filter((r) => r.sub_id).length >= 940, "실제 고민 세부 정답");
  const idx = buildIndex(gold, { normalize: norm });
  const nb = idx.nearest("남친이 6개월 만나고 결혼하자고 함.. 근데 결혼하고나서 지방으로 이직할 수도 있대.. 우린 아직 돈도 오픈안했는데", 20);
  const cand = subCandidates(nb, 8);
  assert.ok(cand.length <= 8 && cand.some((c) => c.startsWith("MR-")), cand.join(","));
  const SUB = JSON.parse(fs.readFileSync(path.join(here, "../../data/worry_subtopics.json"), "utf8"));
  const block = subPromptBlock(cand, SUB);
  assert.ok(block.startsWith("[세부 고민 후보") && block.includes("[그 밖의 세부") && Object.keys(SUB.subs).filter((k) => !SUB.subs[k].general).every((k) => block.includes(k)), "후보 + 나머지 세부 모두 들어감");
});

t("v2.3.11 점수표 규칙(table_rule): 같은 세부면 같은 점수표 — 고정·고르기·없음, 영역·안전·직접 쓴 선택지 지킴", () => {
  const SUB = JSON.parse(fs.readFileSync(path.join(here, "../../data/worry_subtopics.json"), "utf8"));
  const TT2 = Object.keys(tables.types);
  for (const [k, v] of Object.entries(SUB.subs)) {
    const r = v.table_rule; assert.ok(r && ["fixed", "choose", "none"].includes(r.mode), k);
    for (const a of r.allowed) assert.ok(a === null || TT2.includes(a), `${k} allowed ${a}`);
    assert.ok(r.allowed.includes(r.default), `${k} default in allowed`);
    if (r.mode === "choose") assert.ok(r.choose_by && r.allowed.length >= 2, k);
    if (r.mode === "none") assert.equal(r.default, null, k);
    assert.equal(v.table, r.default, `${k} table = default`);
    assert.ok(MID.lines[v.mid], `${k} mid`);
  }
  const base = { core_question: "취업이 언제 될까요?", hidden_question: null, deadline: null, duration: null, money: false, user_words: [], worry_type: "situation", confidence: "high" };
  // ① 가장 많던 불일치: 취업·합격 예측인데 표 없음 → start 고정
  const f1 = resolveTable({ ...base, table: null, decision_source: "none", mode: null, options_ranked: [], sub_id: "JB-WHEN", area: "JOB", want: "when" }, SUB, tables);
  assert.equal(f1.table, "start"); assert.equal(f1.table_fix.how, "added"); assert.deepEqual(f1.options_ranked, [tables.types.start.move, tables.types.start.stay]);
  const f1b = applyForecastOptions(f1, tables); assert.deepEqual(f1b.options_ranked, tables.types.start.forecast_options, "예측 질문은 '될 흐름/어려운 흐름'");
  // ② 연애 중인데 approach → MR-THIS는 progress 고정
  const f2 = resolveTable({ ...base, table: "approach", decision_source: "implicit", mode: "axis", options_ranked: ["먼저 연락·표현하기", "기다리며 지켜보기"], sub_id: "MR-THIS", area: "LOV", want: "yesno" }, SUB, tables);
  assert.equal(f2.table, "progress"); assert.equal(f2.table_fix.how, "replaced");
  // ③ 고르기: allowed 안이면 그대로, 밖이면 기본
  assert.equal(resolveTable({ ...base, table: "approach", decision_source: "implicit", options_ranked: ["a", "b"], sub_id: "CR-DEFINE", area: "LOV" }, SUB, tables).table, "approach");
  assert.equal(resolveTable({ ...base, table: "reunion", decision_source: "implicit", options_ranked: ["a", "b"], sub_id: "CR-DEFINE", area: "LOV" }, SUB, tables).table, "progress");
  // ④ 없음: 막연한 운세에 붙은 start는 지움, 사용자가 직접 쓴 선택지는 지우지 않음
  const f4 = resolveTable({ ...base, table: "start", decision_source: "implicit", mode: "axis", options_ranked: ["a", "b"], sub_id: "UF-YEAR", area: "FORT" }, SUB, tables);
  assert.ok(f4.table === null && f4.options_ranked.length === 0 && f4.decision_source === "none");
  const f4b = resolveTable({ ...base, table: "start", decision_source: "explicit", mode: "axis", options_ranked: ["A 하기", "B 하기"], sub_id: "SF-MIND", area: "SELF" }, SUB, tables);
  assert.equal(f4b.table, "start", "직접 쓴 선택지는 유지");
  // ⑤ 영역이 세부와 다르면 손대지 않음 · 안전 주의면 표를 새로 붙이지 않음 · 사용자 선택지는 표만 바뀜
  assert.equal(resolveTable({ ...base, table: null, decision_source: "none", options_ranked: [], sub_id: "JB-WHEN", area: "LOV" }, SUB, tables).table, null);
  assert.equal(resolveTable({ ...base, table: null, decision_source: "none", options_ranked: [], sub_id: "JB-WHEN", area: "DIR" }, SUB, tables).table, "start", "진로·취업은 같은 묶음");
  assert.equal(applySubDefaults({ sub_id: "EX2-UNI", area: "DIR" }, SUB).area, "EDU", "같은 묶음이면 세부 영역으로");
  assert.equal(applySubDefaults({ sub_id: "MR-REAL", area: "CAR" }, SUB).area, "CAR", "다른 묶음이면 그대로");
  assert.equal(resolveTable({ ...base, table: null, decision_source: "none", options_ranked: [], sub_id: "EX-RECONTACT", area: "LOV" }, SUB, tables, { safety: { level: "watch", violence: true } }).table, null);
  const f5 = resolveTable({ ...base, table: "approach", decision_source: "explicit", mode: "axis", options_ranked: ["결혼 얘기 꺼내기", "기다리기"], sub_id: "MR-THIS", area: "LOV" }, SUB, tables);
  assert.ok(f5.table === "progress" && f5.options_ranked[0] === "결혼 얘기 꺼내기" && f5.table_fix.how === "table_only");
  // ⑥ 프롬프트 후보 줄에 규칙이 들어감
  assert.ok(subPromptBlock(["JB-WHEN", "CR-DEFINE", "UF-YEAR"], SUB).includes("점수표 start") && tableRuleText(SUB.subs["CR-DEFINE"].table_rule).includes("progress/approach"));
  // v2.3.12 기록 칸·새 세부 예시
  const ev = eventFields({ id: "x", worryText: "취업 언제 될까요", frame: f1b });
  assert.ok(ev.sub_id === "JB-WHEN" && ev.table_fix === "added" && ev.table_from === null);
  const G7 = fs.readFileSync(path.join(here, "../../judge-db/data/frame_gold_v2.9.jsonl"), "utf8").trim().split("\n").map(JSON.parse);
  for (const k of Object.keys(SUB.subs).filter((k) => String(SUB.subs[k].source).includes("v2.3.11"))) assert.ok(G7.filter((g) => g.sub_id === k).length >= 6, `${k} 예시 6개 이상`);
  assert.ok(G7.every((g) => (g.tables[0] === null) === (g.ranked.length === 0)), "표 없음 ↔ 선택지 없음");
  // v2.3.13 결과 틀 키 · 고친 정의
  for (const [k, v] of Object.entries(SUB.subs)) assert.equal(v.result_key, `${v.area}|${v.table_rule.default || "none"}|${v.mid}`, k);
  assert.equal(SUB.subs["WK-QUIT"].result_key, SUB.subs["WK-STAY"].result_key); assert.notEqual(SUB.subs["WK-MOVE"].result_key, SUB.subs["JB-APPLY"].result_key);
  assert.ok(SUB.subs["WK-QUIT"].name.includes("퇴사 자체") && SUB.subs["JB-APPLY"].vs_neighbors.includes("WK-MOVE"));
  // ⑦ 새 세부 27개
  for (const k of ["WK-DEPT", "JB-APPLY", "LG-DISPUTE", "CR-FEEL", "RL-HEART", "SF-TIRED", "PR-BOUNDARY", "FM-CARE"]) assert.ok(SUB.subs[k], k);
  // ⑧ 끝까지: 규칙을 거친 틀로 결과 쪽이 만들어짐
  const cls = { domain: "CAR", emotions: ["ANX"], need: "CHOOSE", qtype: "should", self_focus: false };
  let fr = applySubDefaults(normalizeFrameV43(parseFrameV43({ ...base, table: null, decision_source: "none", mode: null, rank_reason: null, options_ranked: [], want: "when", love_status: null, love_topic: null, sub_id: "JB-WHEN", stage: "before", control: "outside", area: "JOB" }).frame, cls), SUB);
  fr = applyForecastOptions(resolveTable(fr, SUB, tables), tables);
  assert.equal(fr.table, "start");
  const U = buildPagesV43({ base: buildPages({ name: "지연", cls, picks: DH.picks, data, paid: false }), frame: fr, lean: lean({ picks: DH.picks, type: "start", tables, frame: fr }), C: null, E: null, name: "지연", paid: false, data, midDb: MID, answerDb: AF, cls, picks: DH.picks, subDb: SUB });
  assert.ok(U[2].body.includes(SUB.subs["JB-WHEN"].phrase));
});

t("v2.3.14 결과 틀(두 단계) · 세부 전용 문장 6개 · 짧은 고민에 다시 묻기 · 리포트 내보내기 전 검사", () => {
  const SUB = JSON.parse(fs.readFileSync(path.join(here, "../../data/worry_subtopics.json"), "utf8"));
  const FQ = JSON.parse(fs.readFileSync(path.join(here, "../../data/followup_questions.json"), "utf8"));
  // ① 틀 50개: 세부마다 틀 하나, 틀 안 세부는 result_key가 같음, 대표 세부는 틀 안에 있음
  const F = SUB.frames; assert.equal(Object.keys(F).length, 50);
  for (const [k, v] of Object.entries(SUB.subs)) { if (v.general) { assert.ok(F[v.frame], k); assert.equal(F[v.frame].result_key, v.result_key, k); continue; } /* v3.14 큰 카테고리는 틀 목록 밖 */ assert.ok(F[v.frame] && F[v.frame].subs.includes(k), k); assert.equal(F[v.frame].result_key, v.result_key, k); }
  for (const [fid, f] of Object.entries(F)) { assert.ok(f.subs.includes(f.rep), fid); assert.ok(MID.lines[f.mid], fid); }
  assert.equal(frameOf("WK-QUIT", SUB), frameOf("WK-STAY", SUB)); assert.notEqual(frameOf("WK-MOVE", SUB), frameOf("WK-STAY", SUB), "전용 묶음은 틀이 따로");
  // ② resolveFrame
  const base = { area: "CAR", want: "which" };
  assert.equal(resolveFrame({ ...base, frame_id: frameOf("WK-STAY", SUB), sub_id: "WK-STAY" }, SUB).frame_fix.how, "kept");
  assert.equal(resolveFrame({ ...base, sub_id: "WK-QUIT" }, SUB).frame_id, frameOf("WK-QUIT", SUB));
  const r3 = resolveFrame({ ...base, frame_id: frameOf("WK-STAY", SUB), sub_id: null }, SUB); assert.equal(r3.sub_id, F[frameOf("WK-STAY", SUB)].rep);
  const r4 = resolveFrame({ ...base, frame_id: frameOf("WK-STAY", SUB), sub_id: "JB-APPLY" }, SUB); assert.ok(r4.frame_fix.how === "frame_wins" && SUB.subs[r4.sub_id].frame === r4.frame_id && r4.sub2 === "JB-APPLY");
  const r5 = resolveFrame({ area: "LOV", frame_id: frameOf("WK-STAY", SUB), sub_id: "CR-CHANCE" }, SUB); assert.ok(r5.frame_fix.how === "sub_wins_area" && r5.sub_id === "CR-CHANCE");
  { const r6 = resolveFrame({ ...base, frame_id: "F99", sub_id: "ZZ-NO" }, SUB); assert.ok(r6.sub_id === "WK-GEN" && r6.frame_fix.how === "sub_from_area", "v3.14 영역 큰 카테고리"); }
  assert.equal(resolveFrame({ area: "NONE", frame_id: "F99", sub_id: "ZZ-NO" }, SUB).sub_id, null);
  // 틀 값은 고민 틀 검사를 지나도 남음
  const a2 = { table: "job", decision_source: "implicit", mode: "axis", rank_reason: null, worry_type: "decision", options_ranked: ["옮기기 (암시)", "남기 (암시)"], core_question: "이직할 수 있을까요?", hidden_question: null, deadline: null, duration: null, money: false, user_words: ["이직"], want: "yesno", love_status: null, love_topic: null, frame_id: frameOf("WK-MOVE", SUB), sub_id: "WK-MOVE", stage: "ongoing", control: "outside", area: "CAR", confidence: "high" };
  let fr = normalizeFrameV43(parseFrameV43(a2).frame, { domain: "CAR" }); assert.equal(fr.frame_id, frameOf("WK-MOVE", SUB), "frame_id 보존");
  fr = applyForecastOptions(resolveTable(applySubDefaults(resolveFrame(fr, SUB), SUB), SUB, tables), tables);
  // ③ 프롬프트 블록·채점
  const blk = subPromptBlockFrames(["WK-MOVE", "WK-STAY", "JB-APPLY"], SUB);
  assert.ok(blk.includes(`■ ${frameOf("WK-STAY", SUB)}`) && blk.includes("WK-QUIT") && blk.includes("[그 밖의 틀]") && Object.keys(SUB.subs).filter((k) => !SUB.subs[k].general).every((k) => blk.includes(k)));
  assert.ok(subPromptBlockFrames(["WK-MOVE"], SUB, { compact: true }).length < blk.length / 2, "짧은 판");
  assert.deepEqual(scoreSub({ sub_id: "WK-QUIT" }, { sub_id: "WK-STAY", sub2: null }, SUB), { strict: false, second: false, frame: true, frame_or_second: true });
  assert.equal(scoreSub({ sub_id: "JB-APPLY" }, { sub_id: "WK-MOVE", sub2: "JB-APPLY" }, SUB).second, true);
  // ④ 전용 문장: 3쪽 중간 결과 묶음·3쪽 예고·4쪽 예고
  const cls = { domain: "CAR", emotions: ["ANX"], need: "CHOOSE", qtype: "should", self_focus: false };
  const U = buildPagesV43({ base: buildPages({ name: "지연", cls, picks: DH.picks, data, paid: false }), frame: fr, lean: lean({ picks: DH.picks, type: "job", tables, frame: fr }), C: null, E: null, name: "지연", paid: false, data, midDb: MID, answerDb: AF, cls, picks: DH.picks, subDb: SUB });
  const ST = data.copy.result.v43.sub_teasers;
  assert.equal(U.v43.mid.key, "CAR_MOVE"); assert.equal(U[3].teaser, ST["WK-MOVE"].p4.replaceAll("{name}", "지연")); assert.ok(U[2].body.includes(ST["WK-MOVE"].default), "3쪽 전용 예고");
  for (const k of ["CR-CHANCE", "CR-MIND", "CR-DEFINE", "RL-STAY", "EX-CHANCE", "WK-MOVE"]) assert.ok(ST[k] && ST[k].default && ST[k].p4 && SUB.subs[k].dedicated, k);
  assert.equal(eventFields({ id: "x", worryText: "이직 될까", frame: fr }).frame_id, frameOf("WK-MOVE", SUB));
  // ⑤ 짧은 고민에 다시 묻기(질문은 데이터에서, AI 없음)
  assert.ok(needsFollowup("취업 될까요", FQ) && !needsFollowup("", FQ) && !needsFollowup("가".repeat(21), FQ) && !needsFollowup("짧은 글", FQ, { urgent: true }));
  const q1 = firstQuestion(FQ); assert.ok(q1.options.length >= 5 && q1.options.every((o) => o.label && !("fields" in o)));
  const q2 = nextQuestion(FQ, [{ q: "q1", id: "love" }]); assert.equal(q2.key, "love"); assert.equal(nextQuestion(FQ, [{ q: "q1", id: "love" }, { q: "love", id: "crush" }]), null, "최대 2개");
  assert.equal(nextQuestion(FQ, [{ q: "q1", id: "etc" }]).key, "want");
  assert.equal(composeWorry("잘될까요", [{ q: "q1", id: "love" }, { q: "love", id: "crush" }], FQ), "잘될까요 (덧붙임: 연애 고민 · 좋아하는 사람이 있음)");
  const ff = applyFollowup({ area: "LOV", love_status: "unknown", want: "yesno", stage: "none" }, [{ q: "q1", id: "love" }, { q: "love", id: "crush" }], FQ);
  assert.ok(ff.love_status === "crush" && ff.want === "yesno" && ff.followup.filled.includes("love_status"));
  assert.equal(applyFollowup({ area: "LOV", love_status: "dating" }, [{ q: "love", id: "crush" }], FQ).love_status, "dating", "AI가 채운 칸은 덮지 않음");
  for (const q of Object.values(FQ.questions)) for (const o of q.options) for (const [k, v] of Object.entries(o.fields || {})) assert.ok({ area: 1, love_status: 1, stage: 1, want: 1 }[k] && typeof v === "string", `${k}`);
  // ⑥ 리포트 내보내기 전 검사
  const pg = (o) => [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({ page: n, body: o[n] || "본문" }));
  assert.equal(lintReport({ pages: pg({ 3: "지연님이 들려준 이야기는 … 결국 묻는 것: …" }), worryText: "이직할까요" }).ok, true);
  assert.equal(lintReport({ pages: pg({ 3: "결국 묻는 것", 5: "읽기 지도 … / 번호 내림차순 지나온 길" }), worryText: "이직할까요" }).block[0].code, "internal_text");
  assert.equal(lintReport({ pages: pg({ 3: "마음속으로 떠올린 고민" }), worryText: "이직할까요" }).block[0].code, "worry_not_reflected");
  assert.equal(lintReport({ pages: pg({ 3: "마음속으로 떠올린 고민" }), worryText: "", skipped: true }).ok, true);
  const w = lintReport({ pages: pg({ 3: "결국 묻는 것", 7: "초반(1~2개월)", 9: "이번 주 목요일 저녁에 헤어지자고 말해 보세요. 그렇게 합니다요. " + "회사에 남는 것 ".repeat(12) }), worryText: "이직할까요", options: ["회사에 남는 것"] }).warn.map((x) => x.code);
  for (const c of ["old_timing", "weekday_not_in_worry", "irreversible_action", "awkward_ending", "option_repeat"]) assert.ok(w.includes(c), c);
});


// ── v2.3.15: 문장 DB(report_lines.json)
const RL = JSON.parse(fs.readFileSync(path.join(here, "../../data/report_lines.json"), "utf8"));
const SUBS15 = JSON.parse(fs.readFileSync(path.join(here, "../../data/worry_subtopics.json"), "utf8"));
t("v2.3.15 문장 DB: 수량과 형식", () => {
  const keys = []; for (let n = 0; n < 22; n++) for (const o of ["up", "rev"]) keys.push(`${n}_${o}`);
  const areas = Object.keys(RL.area_variants.variants).filter((k) => k !== "COMMON");
  assert.equal(areas.length, 25);
  let n = 0;
  for (const k of keys) for (const a of areas) { const s = RL.scene[k][a]; assert.ok(/니다\.$/.test(s.now) && (a === "COMMON" || !/수 있습니다\.$/.test(s.now)), `${k} ${a} now`); /* v2.3.29: 공통만 빼고 단정형 */ assert.ok(/니다\.$/.test(s.hold), `${k} ${a} hold`); n += 2; }
  assert.equal(n, 2200);
  for (const k of keys) for (const r of ["support", "oppose", "neutral"]) { const x = RL.card_line.lines[k][r]; assert.ok(x.length >= 30 && x.length <= 90 && /(요|다)\.$/.test(x), `${k} ${r}`); }
  assert.equal(Object.keys(RL.plan).length, 50); assert.equal(Object.keys(RL.practice_link).length, 50);
  for (const f of Object.keys(SUBS15.frames)) { assert.ok(RL.plan[f], f); assert.ok(RL.cue.frame[f], f); assert.ok(RL.practice_link[f], f); }
  for (const [tb, v] of Object.entries(RL.page7_cond)) if (tb !== "note") for (const s of ["plus", "minus"]) assert.notEqual(v[s].win, v[s].flip);
  const names = [...Object.values(RL.alias.outcome), ...Object.values(RL.alias.choice)].flat();
  assert.equal(names.length, 34); for (const x of names) assert.ok([...x.alias].length <= 8, x.alias);
});
t("v2.3.15 고민 유형·카드 모양·5쪽 머리 문장", () => {
  assert.equal(worryType({ want: "yesno", table: "start" }, null, RL), "OUTCOME");
  assert.equal(worryType({ want: "which", table: "job" }, null, RL), "CHOICE");
  assert.equal(worryType({ want: "comfort" }, null, RL), "SITUATION");
  assert.equal(worryType({ want: "yesno", table: "job", options: ["A", "B"], decision_source: "explicit" }, null, RL), "CHOICE");
  assert.equal(worryType({}, { want: "yesno", table: null }, RL), "SITUATION");
  assert.equal(worryType({ want: "yesno", table: "job", options: ["옮기기", "남기"], decision_source: "implicit" }, null, RL), "OUTCOME");
  assert.equal(cardPattern([1, 2, 1], 1), "ALL"); assert.equal(cardPattern([-1, 2, 1], 1), "TWO_KEY");
  assert.equal(cardPattern([1, 2, -1], 1), "TWO_NOKEY"); assert.equal(cardPattern([-1, -2, 1], 1), "KEY_ALONE"); assert.equal(cardPattern([0, 0, -1], 1), "MIXED");
  const h = page5Head({ type: "OUTCOME", pickSign: 1, pattern: "ALL", pick: "닿는 쪽", gap: 2 }, RL);
  assert.ok(h.includes("‘닿는 쪽’") && !h.includes("쪽’ 쪽") && !/분명한 답|뚜렷이/.test(h));
  assert.ok(/뚜렷이/.test(page5Head({ type: "CHOICE", pickSign: 1, pattern: "ALL", pick: "옮기기", gap: 7 }, RL))); assert.ok(!/뚜렷이/.test(page5Head({ type: "CHOICE", pickSign: 1, pattern: "ALL", pick: "옮기기", gap: 6 }, RL)));
  assert.ok(!page5Head({ type: "SITUATION", pattern: "ALL" }, RL).includes("{pick}"));
  for (const g of ["CHOICE", "OUTCOME_POS", "OUTCOME_NEG"]) for (const p of ["ALL", "TWO_KEY", "TWO_NOKEY", "KEY_ALONE", "MIXED"]) for (const x of RL.page5_head[g][p]) assert.ok(!/분명한 답/.test(x) && !x.includes("쪽’ 쪽"), x);
  assert.notEqual(page3Tail("OUTCOME", "TWO_NOKEY", RL), page3Tail("OUTCOME", "ALL", RL));
});
t("v2.3.15 별칭·카드별 한 줄", () => {
  assert.equal(aliasFor({ type: "OUTCOME", table: "start", side: 1 }, RL).alias, "늦어지는 쪽");
  assert.equal(aliasFor({ type: "CHOICE", table: "job", side: 0 }, RL).alias, "옮기기"); assert.equal(aliasFor({ type: "CHOICE", table: "job", side: 1 }, RL).alias, "남아 있기");
  assert.equal(aliasFor({ type: "CHOICE", side: 1, userOption: { text: "지금 회사에 일 년 더 다니며 준비하기", alias: "" } }, RL).alias, "두 번째");
  assert.equal(aliasFor({ type: "CHOICE", side: 0, userOption: { text: "대학원에 가기", alias: "대학원" } }, RL).alias, "대학원");
  const nm = aliasFor({ type: "OUTCOME", table: "job", side: 0 }, RL);
  assert.equal(optionNameFor(7, 0, nm, RL), nm.full); assert.equal(optionNameFor(7, 1, nm, RL), nm.alias); assert.equal(optionNameFor(5, 0, nm, RL), nm.alias);
  const L = RL.card_line.lines["7_up"];
  assert.equal(cardLine({ cardKey: "7_up", score: 2, pickSign: 1, stance: "move" }, RL), L.support);
  assert.equal(cardLine({ cardKey: "7_up", score: 2, pickSign: -1, stance: "move" }, RL), L.oppose);
  assert.equal(cardLine({ cardKey: "7_up", score: 0, pickSign: 1, stance: "move" }, RL), L.neutral);
  assert.equal(cardLine({ cardKey: "8_rev", score: 1, pickSign: 1, stance: "self_first", tableReason: "x" }, RL), RL.card_line.lines["8_rev"].support);
  const flipped = cardLine({ cardKey: "0_rev", score: 1, pickSign: 1, stance: "wait", tableReason: "두려움만 내려놓으면 옮겨 볼 만한 상태" }, RL);
  assert.ok(flipped.includes("두려움만 내려놓으면") && flipped.includes("같은 쪽"));
  // 점수표 10개 × 카드 44개 모두 문장이 나옴
  for (const [tb, T] of Object.entries(tables.types)) for (const [ck, sc] of Object.entries(T.scores)) for (const ps of [1, -1]) {
    const x = cardLine({ cardKey: ck, score: sc[0], pickSign: ps, stance: tables.stance[ck], tableReason: sc[1] }, RL);
    assert.ok(x && x.length >= 20, `${tb} ${ck}`);
  }
});
t("v2.3.15 영역 변형·셋째 문장 바꾸기", () => {
  const V = (s, o) => areaVariant(s, o, RL);
  assert.equal(V("WK-QUIT"), "WORK_QUIT"); assert.equal(V("WK-STAY"), "WORK_MOVE"); assert.equal(V("WK-HARD"), "WORK_NOW"); assert.equal(V("JB-WHEN"), "JOB"); assert.equal(V("EX2-BEFORE"), "EXAM");
  assert.equal(V("CR-CHANCE"), "CRUSH_CHANCE"); assert.equal(V("CR-APPROACH"), "CRUSH"); assert.equal(V("CR-ENDED"), "EXLOVE"); assert.equal(V("EX-NEWONE"), "SINGLE"); assert.equal(V("EX-CHANCE"), "EX_REUNION"); assert.equal(V("EX-FRESH"), "EXLOVE");
  assert.equal(V("RL-STAY"), "LOVE_BREAK"); assert.equal(V("RL-FIGHT"), "DATING"); assert.equal(V("MR-WHEN"), "SINGLE"); assert.equal(V("PT-WHAT"), "PATHFIND"); assert.equal(V("PT-MAJOR"), "PATHFIND"); assert.equal(V("PT-DREAM"), "PATH"); assert.equal(V("SB-CREATE"), "PATH"); assert.equal(V("MN-WHEN"), "MONEY");
  assert.equal(V("PR-CUT"), "PEOPLE"); assert.equal(V("SF-TIRED"), "COMMON"); assert.equal(V(null), "COMMON");
  assert.equal(V("WK-QUIT", { confidence: "low" }), "COMMON"); assert.equal(V("WK-QUIT", { safety: "watch" }), "COMMON");
  const seen = {}; for (const s of Object.keys(SUBS15.subs)) seen[V(s)] = 1;
  assert.equal(Object.keys(seen).length, 26);
  const c0 = data.cards[0];
  const out = applyScene(c0.positions.now, "0_up", "now", "WORK_MOVE", RL);
  assert.ok(out.startsWith("그동안 하고 싶은 게") && out.endsWith(RL.scene["0_up"].WORK_MOVE.now) && !out.includes("구경만 하다"));
  assert.equal(applyScene(c0.positions.now, "0_up", "now", "COMMON", RL), c0.positions.now);
  for (const c of data.cards) for (const [o, P] of [["up", c.positions], ["rev", c.reversed.positions]]) for (const pos of ["now", "hold"]) {
    const x = applyScene(P[pos], `${c.no}_${o}`, pos, "CRUSH", RL);
    assert.ok(x !== P[pos] && x.endsWith(RL.scene[`${c.no}_${o}`].CRUSH[pos]), `${c.no}_${o} ${pos}`);
  }
});
t("v2.3.15 대체 문장·실천 조립", () => {
  assert.ok(fallbackQuote("이직할까요 남을까요", "CHOICE", RL).includes("‘이직할까요 남을까요’"));
  assert.equal(fallbackQuote("", "OUTCOME", RL), "");
  assert.equal(planLine("F22", 1, RL).first, RL.plan.F22.plus); assert.equal(planLine("F22", -1, RL).first, RL.plan.F22.minus); assert.ok(planLine("F48", 1, RL).look);
  const c7 = page7Cond("job", 1, RL); assert.ok(c7.win.includes("옮기는 쪽") && c7.flip.includes("남는 쪽"));
  assert.equal(cueFor({ subId: "CR-WAIT", frameId: "F01" }, RL), "답장을 기다릴 때");
  assert.equal(cueFor({ subId: "CR-APPROACH", frameId: "F01" }, RL), RL.cue.frame.F01);
  assert.equal(cueFor({ subId: "CR-APPROACH", frameId: "F01", sceneCue: "마음 가는 사람에게 연락할까 고민될 때" }, RL), "마음 가는 사람에게 연락할까 고민될 때");
  // 틀 50개 × 영역·지침·안전·결론 쪽 어느 조합에서도 두 칸이 모두 나옴
  for (const f of Object.keys(RL.practice_link)) for (const variant of ["COMMON", "DATING", "WORK_MOVE"]) for (const emotion of [null, "TIR"]) for (const safety of ["none", "watch"]) for (const pickSign of [1, -1]) {
    const r = pickPractices({ frameId: f, variant, emotion, safety, pickSign }, RL);
    assert.ok(r.today && r.three, `${f} ${variant} ${emotion} ${safety} ${pickSign}`);
    assert.ok(r.today.power === 1 && r.today.min <= 5 && r.today.id !== r.three.id, f);
    if (emotion || safety !== "none") assert.equal(r.three.power, 1, f);
    if (variant !== "DATING") assert.ok(!r.today.partner && !r.three.partner, f);
  }
  const single = pickPractices({ frameId: "F05", variant: "COMMON" }, RL);
  for (const p of [single.today, single.three]) if (p) assert.ok(!p.partner);
  const tired = pickPractices({ frameId: "F31", emotion: "TIR" }, RL); assert.equal(tired.three.power, 1);
  const p = pickPractices({ frameId: "F01" }, RL);
  assert.ok(/^다음에 .+ — .+ · \d+분$/.test(practiceLine(p.today, cueFor({ subId: "CR-APPROACH", frameId: "F01" }, RL))));
  assert.ok(splitQuestions("F22", RL).length >= 3); assert.equal(splitQuestions("F02", RL).length, 0);
});


// ── v2.3.21: 여러 고민을 한꺼번에 썼을 때(multi_worry.json)
t("v2.3.21 여러 고민: 뽑기 전에 하나를 고르고, 3쪽 첫 줄에서 어떤 고민으로 읽었는지 알려 줌", () => {
  const MW = JSON.parse(fs.readFileSync(path.join(here, "../../data/multi_worry.json"), "utf8"));
  const D = (x, o) => detectMulti(x, MW, o);
  for (const x of ["수능 잘 볼까요? 연애도 할 수 있을까요", "취업이 고민 연애운도", "연애 및 이직이 궁금해요", "적당한 이직시기가 언제일지 연애운이 들어오는 시기는 언제일지", "올해 금전운이 좀 트이고 연애를 시작할 수 있을까요?", "내년에 꼭 환승이직 성공하고 연애운 결혼운 건강운 금전운 궁금함"])
    assert.equal(D(x).ask, true, x);
  // 한 가지 고민, 같은 묶음(직장·취업·시험), 긴 사연 속에 지나가는 낱말에는 묻지 않음
  for (const x of ["이직할까요 남을까요", "취업 준비하면서 공무원 시험도 볼까 고민돼요", "회사 사람을 좋아하게 됐어요", "연애 초반인데 너무 많이 싸워서 헤어질지 고민이에요. 직장도 가까운데", "남자친구가 직업이 없어요. 이 관계를 이어 가도 될까요", "퇴사하면 먹고살 수 있을까요", "그 사람도 나를 좋아할까요", ""])
    assert.equal(D(x).ask, false, x);
  assert.equal(D("수능 잘 볼까요? 연애도 할 수 있을까요", { urgent: true }).ask, false, "위기 글에는 묻지 않음");
  const d = D("수능 잘 볼까요? 연애도 할 수 있을까요"), q = multiQuestion(d, MW, "지연");
  assert.deepEqual(q.options.map((o) => o.label), ["시험·공부 고민", "연애 고민", "모두 이어진 한 가지 고민이에요"]);
  assert.ok(q.small.startsWith("타로는 한 고민을 볼 때 가장 정확해요. 지연님이"));
  assert.equal(composeFocus("수능 잘 볼까요? 연애도 할 수 있을까요", "love", d, MW), "수능 잘 볼까요? 연애도 할 수 있을까요 (고른 고민: 연애)");
  assert.equal(composeFocus("수능 잘 볼까요? 연애도 할 수 있을까요", "linked", d, MW), "수능 잘 볼까요? 연애도 할 수 있을까요 (고른 고민: 이어진 한 가지)");
  assert.equal(composeFocus("이직할까요", "love", D("이직할까요"), MW), "이직할까요");
  const f = applyFocus({ area: "LOV", sub_id: "LV-WHEN" }, d, "love", MW);
  assert.equal(focusLine(f.focus, MW), "적어 주신 고민 중 ‘연애’ 고민으로 카드를 읽었어요. ‘시험·공부’ 고민은 다음에 따로 뽑아 보세요.");
  assert.equal(multiEvent(f.focus), "asked:work,love|picked:love"); assert.equal(eventFields({ frame: f }).multi_worry, "asked:work,love|picked:love");
  assert.equal(focusLine(applyFocus({ area: "LOV" }, d, "linked", MW).focus, MW), null, "이어진 한 가지면 줄 없음");
  assert.equal(focusLine(applyFocus({ area: "EDU" }, d, null, MW).focus, MW), "적어 주신 고민 중 ‘시험·공부’ 고민을 중심으로 카드를 읽었어요.", "고르지 않고 넘어오면 틀의 영역으로");
  assert.equal(applyFocus({ area: "LOV" }, D("이직할까요"), "love", MW).focus, undefined);
  assert.ok(D("내년에 꼭 환승이직 성공하고 연애운 결혼운 건강운 금전운 궁금함").options.length <= MW.max_options);
  const p413 = fs.readFileSync(path.join(here, "../../judge-db/A2_고민틀_프롬프트_v4.13.txt"), "utf8");
  assert.ok(p413.includes("(고른 고민: X)") && p413.includes("UF-ALL로 보내지 않는다"));
});


// ── v2.3.22: CSO 판별 검수(11/15) 기준 — 프롬프트 v4.14, 세부 정의 v5, 같은 값으로 치는 짝
t("v2.3.22 판별 기준: 묻는 꼴 우선·낱말 하나로 정하지 않기·이미 일어난 일 우선·UF-ALL은 마지막", async () => {
  const p414 = fs.readFileSync(path.join(here, "../../judge-db/A2_고민틀_프롬프트_v4.14.txt"), "utf8");
  for (const k of ["묻는 꼴이 먼저다", "낱말 하나로 정하지 않는다", "이미 일어난 일이 먼저다", "실제로 바라는 것", "UF-ALL은 마지막에만", "{SUB_BLOCK}", "(고른 고민: X)"]) assert.ok(p414.includes(k), k);
  assert.ok(!p414.includes("입시·대학원 면접은 시험 쪽"));
  const SUBS = JSON.parse(fs.readFileSync(path.join(here, "../../data/worry_subtopics.json"), "utf8")).subs;
  assert.equal(Object.values(SUBS).filter((v) => !v.general).length, 199); /* v3.13 199 · v2.3.35 152 → v3.2 153(UF-BADLUCK) → v3.3 156 → v3.5 193(초안 세부 37) */
  assert.ok(SUBS["WK-WHEN"].vs_neighbors.includes("WK-QUIT") && SUBS["WK-WHEN"].vs_neighbors.includes("시기") /* v2.3.26 CSO: 정했다는 말이 없어도 시기를 물으면 WK-WHEN — 옛 조건 "분명히"는 없어짐 */);
  assert.ok(!SUBS["ED-SCHOOL"] && SUBS["EX2-GRAD"].clue.includes("지도교수")); /* v2.3.35 ED-SCHOOL 없앰 */
  assert.ok(SUBS["PT-TWO"].clue.includes("~와 ~ 중"));
  const { sameSub } = await import("../../judge-db/subEquiv.mjs");
  assert.ok(sameSub("CR-WAIT", "CR-SIGNAL") && sameSub("CR-SIGNAL", "CR-WAIT") && sameSub("MR-THIS", "MR-WHETHER") && sameSub("JB-WHEN", "JB-WHEN"));
  assert.ok(!sameSub("WK-WHEN", "WK-QUIT") && !sameSub("JB-WHEN", null));
  const EQ = JSON.parse(fs.readFileSync(path.join(here, "../../judge-db/data/sub_equivalents.json"), "utf8")).pairs;
  assert.ok(EQ.length >= 9); for (const q of EQ) assert.ok(SUBS[q.a] && SUBS[q.b], q.a + q.b);
});


t("v2.3.23 면접을 앞두고 있으면 입시·대학원 면접도 JB-INTERVIEW (CSO 11/15)", () => {
  const p415 = fs.readFileSync(path.join(here, "../../judge-db/A2_고민틀_프롬프트_v4.15.txt"), "utf8");
  assert.ok(p415.includes("대학 입시·대학원 면접도 JB-INTERVIEW") && !p415.includes("대학 입시 면접은 시험 쪽") && p415.includes("묻는 꼴이 먼저다"));
  const SUBS = JSON.parse(fs.readFileSync(path.join(here, "../../data/worry_subtopics.json"), "utf8")).subs;
  assert.ok(SUBS["JB-INTERVIEW"].clue.includes("입시 면접") && SUBS["EX2-UNI"].vs_neighbors.includes("JB-INTERVIEW"));
});


t("v2.3.24 두 고민이면 더 무거운 쪽, 새 세부 SB-FLOW, 사정을 말해도 이어질지는 CR-CHANCE (CSO 11/15)", async () => {
  const p416 = fs.readFileSync(path.join(here, "../../judge-db/A2_고민틀_프롬프트_v4.16.txt"), "utf8");
  for (const k of ["더 무거운 쪽의 틀·세부", "말없이 바꿔 읽는다", "SB-FLOW", "CR-DISTANCE가 아니라 CR-CHANCE", "대학 입시·대학원 면접도 JB-INTERVIEW", "(고른 고민: X)"]) assert.ok(p416.includes(k), k);
  assert.ok(!p416.includes("두 가지면 먼저 쓴 쪽"));
  const DB = JSON.parse(fs.readFileSync(path.join(here, "../../data/worry_subtopics.json"), "utf8")), F = DB.subs["SB-FLOW"];
  assert.equal(F.frame, "F36"); assert.equal(F.table, "start"); assert.ok(DB.frames.F36.subs.includes("SB-FLOW")); assert.ok(F.phrase.endsWith("고민"));
  assert.equal(areaVariant("SB-FLOW", {}, JSON.parse(fs.readFileSync(path.join(here, "../../data/report_lines.json"), "utf8"))), "PATH");
  const { sameSub } = await import("../../judge-db/subEquiv.mjs"); assert.ok(!sameSub("CR-DISTANCE", "CR-CHANCE"));
  const g10 = fs.readFileSync(path.join(here, "../../judge-db/data/frame_gold_v2.10.jsonl"), "utf8").trim().split("\n").map(JSON.parse);
  assert.equal(g10.length, 6046); assert.equal(g10.filter((g) => g.sub_id === "SB-FLOW").length, 12);
});


t("v2.3.25 11/15 측정 반영: '언제' 기준을 좁힘, 금전운 전반은 MN-WHEN, 검색용 예시 86개, 정답 5건 고침", () => {
  const p417 = fs.readFileSync(path.join(here, "../../judge-db/A2_고민틀_프롬프트_v4.17.txt"), "utf8");
  for (const k of ["주제가 먼저, 묻는 꼴은 그다음이다", "주식·투자 → MN-INVEST", "기한은 시기를 묻는 말이 아니다", "더 무거운 쪽의 틀·세부", "대학 입시·대학원 면접도 JB-INTERVIEW", "(고른 고민: X)", "{SUB_BLOCK}"]) assert.ok(p417.includes(k), k);
  assert.ok(!p417.includes("묻는 꼴이 먼저다."));
  const SUBS = JSON.parse(fs.readFileSync(path.join(here, "../../data/worry_subtopics.json"), "utf8")).subs;
  assert.equal(Object.values(SUBS).filter((v) => !v.general).length, 199); /* v3.13 199 · v2.3.35 152 → v3.2 153(UF-BADLUCK) → v3.3 156 → v3.5 193(초안 세부 37) */
  assert.ok(SUBS["MN-WHEN"].clue.includes("돈 흐름이 어떨지") && SUBS["MN-INVEST"].vs_neighbors.includes("MN-WHEN 아님"));
  const g11 = fs.readFileSync(path.join(here, "../../judge-db/data/frame_gold_v2.11.jsonl"), "utf8").trim().split("\n").map(JSON.parse), by = Object.fromEntries(g11.map((g) => [g.id, g]));
  assert.equal(g11.length, 6132); assert.equal(g11.filter((g) => String(g.id).startsWith("N25-")).length, 86);
  for (const g of g11) assert.ok(!g.sub_id || SUBS[g.sub_id] || g.sub_id === "ED-SCHOOL" /* v2.3.35 없앤 세부 — 옛 정답 파일 */, g.id);
  assert.equal(by["R2-1055"].sub_id, "JB-INTERVIEW"); assert.equal(by["R2-1067"].sub_id, "JB-INTERVIEW"); assert.equal(by["R-842"].sub_id, "LV-WHEN"); assert.equal(by["R-480"].sub_id, "WK-QUIT"); assert.equal(by["R-480"].sub_prev, "WK-WHEN");
});


t("v2.3.26 CSO 2차 검수 반영: 기준 질문 15개 답, 채점용 짝 11쌍, 정답 예시 v2.12, 합격만 묻는 글은 다시 묻지 않음", async () => {
  const p418 = fs.readFileSync(path.join(here, "../../judge-db/A2_고민틀_프롬프트_v4.18.txt"), "utf8");
  for (const k of ["직무·분야를 말해도", "사귀는 사람이 있으면 \"결혼은 언제쯤\"을 물어도 MR-THIS", "어떤 시험이든 EX2-BEFORE", "\"이직해야 할까요·이직이 될까\"는 WK-MOVE", "정했다는 말이 없어도 WK-WHEN", "\"잘될까\"를 물으면 CR-CHANCE", "큰돈·부자가 중심이면", "무게가 분명히 갈리지 않으면 연애 쪽", "(고른 고민: X)", "{SUB_BLOCK}"]) assert.ok(p418.includes(k), k);
  const SUBS = JSON.parse(fs.readFileSync(path.join(here, "../../data/worry_subtopics.json"), "utf8")).subs;
  assert.equal(Object.values(SUBS).filter((v) => !v.general).length, 199); /* v3.13 199 · v2.3.35 152 → v3.2 153(UF-BADLUCK) → v3.3 156 → v3.5 193(초안 세부 37) */
  assert.ok(SUBS["JB-WHEN"].vs_neighbors.includes("직무·분야를 말해도") && SUBS["EX2-BEFORE"].definition.includes("어떤 시험이든") && SUBS["WK-QUIT"].vs_neighbors.includes("선택지가 있는지") && SUBS["MN-RICH"].vs_neighbors.includes("얼마나 걸릴까"));
  const { sameSub } = await import("../../judge-db/subEquiv.mjs");
  assert.ok(sameSub("UF-ANXIOUS", "SF-MIND") && sameSub("WK-SWITCH", "WK-MOVE") && !sameSub("CR-MIND", "CR-SIGNAL") && !sameSub("WK-QUIT", "WK-STAY"));
  const g12 = fs.readFileSync(path.join(here, "../../judge-db/data/frame_gold_v2.12.jsonl"), "utf8").trim().split("\n").map(JSON.parse), by = Object.fromEntries(g12.map((g) => [g.id, g]));
  assert.equal(g12.length, 6132);
  for (const g of g12) { assert.ok(!g.sub_id || SUBS[g.sub_id] || g.sub_id === "ED-SCHOOL" /* v2.3.35 없앤 세부 — 옛 정답 파일 */, g.id); for (const k of g.sub_ok || []) assert.ok(SUBS[k] || k === "ED-SCHOOL", g.id + k); }
  assert.equal(by["R-447"].sub_id, "CR-GIVEUP"); assert.equal(by["R2-0937"].sub_id, "JB-RETURN"); assert.equal(by["R2-1081"].sub_id, "EX2-LONG"); assert.equal(by["R3-0059"].sub_id, "PT-TWO"); assert.equal(by["R-519"].sub_id, "EX2-BEFORE");
  assert.deepEqual(by["R-79"].sub_ok, ["LV-DEADLINE", "LV-LONGSOLO"]);
  const FQ26 = JSON.parse(fs.readFileSync(path.join(here, "../../data/followup_questions.json"), "utf8"));
  assert.equal(needsFollowup("내년엔 붙을까?", FQ26), false); assert.equal(needsFollowup("결과 기다리는데 합격할까요", FQ26), false); assert.equal(needsFollowup("이직할까요", FQ26), true);
});


t("v2.3.27 CSO 검수 의견 3건: JB-TERMS는 직무·적성에 맞는 직장도, '사귀면 오래 갈까'는 CR-CHANCE, MN-RICH는 계획 없는 큰돈", () => {
  const p419 = fs.readFileSync(path.join(here, "../../judge-db/A2_고민틀_프롬프트_v4.19.txt"), "utf8");
  for (const k of ["구체적인 직무(인사·마케팅·기획·영업 등)", "\"사귀면 오래 갈까\"는 아직 사귀기 전이므로 CR-CHANCE", "어떻게 벌지 계획이 없으면", "직무·분야를 말해도", "{SUB_BLOCK}"]) assert.ok(p419.includes(k), k);
  const SUBS = JSON.parse(fs.readFileSync(path.join(here, "../../data/worry_subtopics.json"), "utf8")).subs;
  assert.ok(SUBS["JB-TERMS"].definition.includes("구체적인 직무") && SUBS["RL-LAST"].vs_neighbors.includes("CR-CHANCE") && !SUBS["RL-LAST"].clue.includes("사귀면") && SUBS["MN-RICH"].definition.includes("계획이 보이지 않는"));
});


t("v2.3.28 연애 13묶음·직장 6묶음: 묶음마다 장면 문장 88개, 실천 10개, 앞머리", () => {
  const RL28 = JSON.parse(fs.readFileSync(path.join(here, "../../data/report_lines.json"), "utf8"));
  const SUBS = JSON.parse(fs.readFileSync(path.join(here, "../../data/worry_subtopics.json"), "utf8")).subs;
  const V = (s, o) => areaVariant(s, o, RL28);
  const NEW = ["LOVE_MARRY", "LOVE_LAST", "LOVE_BREAK", "CRUSH_CHANCE", "CRUSH_MIND", "SINGLE_SELF", "SINGLE_MEET", "EX_REUNION", "EX_MIND", "WORK_GET", "WORK_QUIT", "WORK_FIT", "WORK_SETTLE"];
  for (const [s, v] of [["MR-THIS", "LOVE_MARRY"], ["RL-LAST", "LOVE_LAST"], ["RL-TRUE", "LOVE_LAST"], ["CR-MIND", "CRUSH_MIND"], ["LV-ABLE", "SINGLE_SELF"], ["LV-NOCHANCE", "SINGLE_MEET"], ["LV-WHEN", "SINGLE"], ["EX-MIND", "EX_MIND"], ["WK-MOVE", "WORK_GET"], ["WK-FIT", "WORK_FIT"], ["WK-ADAPT", "WORK_SETTLE"], ["WK-HARD", "WORK_NOW"], ["RL-DULL", "DATING"]]) assert.equal(V(s), v, s);
  assert.equal(V("MR-THIS", { safety: "watch" }), "COMMON"); assert.equal(V("MR-THIS", { confidence: "low" }), "COMMON");
  // 연애·직장 세부는 모두 어느 묶음엔가 들어감, 한 세부가 두 묶음에 들어가지 않음
  const seen = {}; for (const [k, v] of Object.entries(RL28.area_variants.variants)) for (const s of v.subs || []) { assert.ok(SUBS[s], s); assert.ok(!seen[s], s + " 중복"); seen[s] = k; }
  for (const [k, v] of Object.entries(SUBS)) if (v.area === "LOV" || v.area === "CAR") assert.notEqual(V(k), "COMMON", k);
  const all = new Set();
  for (const v of NEW) { let n = 0; for (const ck of Object.keys(RL28.scene)) { const s = RL28.scene[ck][v]; assert.ok(/니다\.$/.test(s.now) && /다\.$/.test(s.hold) && s.now.length <= 70 && s.hold.length <= 70, `${v} ${ck}`); all.add(s.now); all.add(s.hold); n += 2; } assert.equal(n, 88);
    const link = RL28.practice_link_variant[v], bank = RL28.practice_bank[link.theme]; assert.equal(link.today.length, 5); assert.equal(link.three.length, 5);
    for (const p of bank.today) assert.ok(p.power === 1 && p.min <= 5, p.id); for (const p of bank.three) assert.ok(p.power <= 2 && p.min <= 15, p.id);
    for (const p of [...bank.today, ...bank.three]) assert.ok(!/헤어지자|사표|차단/.test(p.title), p.title);
    assert.ok(RL28.cue.variant[v].endsWith("때")); }
  assert.ok(all.size >= 1130);
  const a = pickPractices({ frameId: "F18", variant: "LOVE_MARRY" }, RL28), b = pickPractices({ frameId: "F04", variant: "LOVE_BREAK" }, RL28), c = pickPractices({ frameId: "F05", variant: "DATING" }, RL28);
  assert.ok(a.today.id.startsWith("BND-MARRY") && b.today.id.startsWith("BND-BREAK") && !c.today.id.startsWith("BND-"), "묶음마다 다른 실천");
  assert.notEqual(a.today.title, b.today.title);
  assert.ok(pickPractices({ frameId: "F18", variant: "LOVE_MARRY", pickSign: -1 }, RL28).three && !pickPractices({ frameId: "F18", variant: "LOVE_MARRY", pickSign: -1 }, RL28).three.others, "기다리는 쪽이면 다른 사람이 필요한 실천은 뺌");
  assert.equal(pickPractices({ frameId: "F22", variant: "WORK_QUIT", safety: "watch" }, RL28).three.power, 1);
  assert.equal(cueFor({ subId: "MR-THIS", frameId: "F18", variant: "LOVE_MARRY" }, RL28), "결혼 이야기가 떠오를 때");
  assert.equal(practiceLine(a.today, cueFor({ frameId: "F18", variant: "LOVE_MARRY" }, RL28)).startsWith("다음에 결혼 이야기가 떠오를 때 — "), true);
  const txt = "첫 문장입니다. 둘째 문장입니다. 셋째 문장입니다."; assert.ok(applyScene(txt, "0_up", "now", "LOVE_MARRY", RL28).endsWith(RL28.scene["0_up"].LOVE_MARRY.now));
});

console.log(`\n${passed}개 테스트 통과${failed.length ? `, ${failed.length}개 실패` : ""}`);
if (failed.length) process.exitCode = 1;
console.log("\n[참고] 전 조합에서 카드별 후보 등장 횟수:");
Object.entries(freq).sort((a, b) => b[1] - a[1]).forEach(([k, v]) => console.log(`  ${k}: ${v}`));

// ── v2.3.29 앞단 강조·기저 생각 ──
{
  const { intensityOf, signalLine, tailFor, formOf, thoughtFor, secondLine, deepRead, deepEvent } = await import("./deepRead.js");
  const DR = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../../data/deep_read.json"), "utf8"));
  const RL = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../../data/report_lines.json"), "utf8"));
  const AF = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../../data/answer_first_db.json"), "utf8"));
  const keys = Object.keys(RL.scene);
  assert.equal(keys.length, 44);
  for (const k of keys) { assert.ok(DR.intensity.tail[k]["1"] && DR.intensity.tail[k]["2"], k); assert.ok("RSPH".includes(DR.lens.by_card[k]), k); }
  assert.ok(Object.keys(DR.thought.variant_top_sub).length >= 19); /* v3.1: 25 */
  for (const v of Object.values(DR.thought.by_sub)) assert.ok(v.surface && v.first && v.second);
  assert.ok(Object.keys(DR.thought.by_sub).length >= 79);
  for (const v of Object.keys(RL.area_variants.variants)) if (v !== "COMMON") assert.ok(DR.second.phrase[v], v);
  // 지나온 길 문장: 공통만 '수 있습니다'를 남김
  for (const k of keys) for (const [v, s] of Object.entries(RL.scene[k])) if (v !== "COMMON") assert.ok(!/수 있습니다\.$/.test(s.now), `${k} ${v}`);
  assert.ok(!JSON.stringify(RL).includes("일터"));
  // 세기
  assert.equal(intensityOf("이직 언제 될까요", {}, DR).level, 1);
  assert.deepEqual(intensityOf("3년째 준비 중인데 너무 지쳤어요", {}, DR).signals, ["FEEL", "SPENT"]);
  // v2.3.30 CSO 판별: 마음 낱말·기간·되풀이·겪은 일·고민돼요 → 더 세게 / 앞으로의 기간·설렘 → 지금 정도
  assert.equal(intensityOf("계속 불안해요", {}, DR).word, "불안하다");
  for (const x of ["지금 다니는 직장을 1년동안 다닐 수 있을까요", "둘 다 너무너무 하고 싶은데 붙을 수 있을까요?"]) assert.equal(intensityOf(x, {}, DR).level, 1, x);
  for (const x of ["3년 가까이 만난 남자친구와 헤어지는 게 맞는 거 같은데", "5년 차인데 불안정하고 현타거와요", "매번 대리님이 눈치를 주는데", "로스쿨 준비를 포기하고", "몇개월째 이직 시도 중인데 합격이 안돼요", "오랫동안 잘 만날 수 있을지 고민됩니다"]) assert.equal(intensityOf(x, {}, DR).level, 2, x);
  assert.ok(signalLine(intensityOf("내 일에 집중하고 싶어요 외롭지 않을 수 있을까요?", {}, DR), DR).includes("‘외롭다’는 말"));
  assert.equal(intensityOf("너무 힘들어요", { safety: "watch" }, DR).level, 0);
  assert.notEqual(tailFor("8_rev", 1, DR), tailFor("8_rev", 2, DR));
  // 묻는 꼴·카드·2순위
  assert.equal(formOf("이직해야 할까요", DR), "should");
  assert.equal(formOf("그 사람 마음이 궁금해요", DR), "mind");
  assert.equal(formOf("연애 언제 해요", DR), "when");
  // v2.3.31 CSO: 세부마다 2개, "더 밑에 있는 마음" 없음, 본인 탓 없음
  const tg = thoughtFor("WORK_GET", "9_up", DR, "WK-MOVE");
  // v3.4: 기저 생각은 갈래에서 만든다(예전 2개 문장은 by_sub에 예비로 남음)
  assert.ok(tg.text.startsWith("이 카드가 짚는 건 이직이 될지보다 ‘") && tg.text.includes("도 함께 있습니다.") && !tg.text.includes("더 밑에") && tg.branches.length === 3 && tg.branches.every((b) => b.from === "default"));
  assert.equal(thoughtFor("WORK_GET", "9_up", DR).sub, "WK-MOVE");
  for (const v of Object.values(DR.thought.by_sub)) assert.ok(!/사랑받기 어려운|안 되는 사람|차기나|통하기나|끈기가 없/.test(v.first + v.second));
  assert.equal(secondLine("WORK_GET", "MONEY", DR), "겉으로는 이직이 될지를 묻고 있지만, 그 밑에는 돈에 대한 걱정이 함께 있습니다.");
  assert.equal(secondLine("WORK_GET", "WORK_GET", DR), "");
  const r = deepRead({ text: "이직 준비 2년째인데 될까요", variant: "WORK_GET", cards: { now: "5_up", hold: "9_up" } }, DR);
  assert.equal(r.level, 2); assert.equal(r.source, "form"); assert.ok(r.page3_signal && r.page1_tail && r.page2_thought);
  assert.equal(deepRead({ text: "이직", variant: "WORK_GET", variant2: "MONEY", cards: { now: "5_up", hold: "9_up" } }, DR).source, "second");
  const z = deepRead({ text: "너무 힘들어요", variant: "COMMON", cards: { now: "5_up", hold: "9_up" } }, DR);
  assert.equal(z.page1_tail + z.page2_thought + z.page3_line, "");
  assert.deepEqual(Object.keys(deepEvent(r)), ["deep_level", "deep_signal", "deep_thought_sub", "deep_source", "deep_branches", "deep_branch_from", "deep_facts", "deep_p1_source", "deep_p2_free"] /* v3.4 갈래 기록 2칸, v3.7 사정 기록 3칸 추가 */);
  // 3번 카드 방향
  assert.equal(AF.forecast.reunion.move.strong, "카드로 보면 ‘그 사람과 다시 이어진다’는 신호가 뚜렷해요.");
  assert.ok(AF.forecast_prev.reunion.move.strong.includes("흐름"));
  assert.ok(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../../judge-db/A2_고민틀_프롬프트_v4.20.txt"), "utf8").includes('"sub2":null'));
  console.log("ok v2.3.29~30 앞단 강조·기저 생각·3번 카드 방향·세기 기준");
}

// ── v2.3.32 CSO 정합 분석 검수: 새 세부 4개, 기저 생각 고침 ──
{
  const here2 = path.dirname(fileURLToPath(import.meta.url));
  const SUB = JSON.parse(fs.readFileSync(path.join(here2, "../../data/worry_subtopics.json"), "utf8"));
  const DR = JSON.parse(fs.readFileSync(path.join(here2, "../../data/deep_read.json"), "utf8"));
  const RL = JSON.parse(fs.readFileSync(path.join(here2, "../../data/report_lines.json"), "utf8"));
  const { thoughtFor } = await import("./deepRead.js");
  for (const [k, f, b] of [["CR-ONEWAY", "F02", "CRUSH_CHANCE"], ["CR-COND", "F02", "CRUSH_CHANCE"], ["RL-COND", "F04", "LOVE_BREAK"], ["ML-FIGHT", "F07", "DATING"]]) {
    assert.equal(SUB.subs[k].frame, f, k); assert.ok(SUB.frames[f].subs.includes(k), k);
    assert.ok(RL.area_variants.variants[b].subs.includes(k), k); assert.ok(DR.thought.by_sub[k], k);
  }
  assert.ok(DR.thought.by_sub["RL-STAY"].first.includes("고쳐 볼 수") && thoughtFor("LOVE_BREAK", null, DR, "RL-STAY").first === DR.thought.branch.by_sub["RL-STAY"][0].show); // v3.4: 갈래 1위가 첫 문장
  assert.ok(DR.thought.by_sub["EX-CHANCE"].first.includes("다시 만날 수 있을까") && thoughtFor("EX_REUNION", null, DR, "EX-CHANCE").branches.length >= 2);
  assert.ok(!JSON.stringify(DR.thought.by_sub["ML-LIFE"]).includes("평생 이렇게"));
  const p421 = fs.readFileSync(path.join(here2, "../../judge-db/A2_고민틀_프롬프트_v4.21.txt"), "utf8");
  for (const k of ["CR-ONEWAY", "CR-COND", "RL-COND", "ML-FIGHT", "MR-WHEN", "EX-WAIT", "WK-WHEN"]) assert.ok(p421.includes(k), k);
  console.log("ok v2.3.32 새 세부 4개·기저 생각 고침·프롬프트 v4.21");
}

// ── v2.3.33 CSO 옮길 후보 38건 확인 반영 ──
{
  const here3 = path.dirname(fileURLToPath(import.meta.url));
  const SUB = JSON.parse(fs.readFileSync(path.join(here3, "../../data/worry_subtopics.json"), "utf8")).subs;
  const g13 = fs.readFileSync(path.join(here3, "../../judge-db/data/frame_gold_v2.13.jsonl"), "utf8").trim().split("\n").map(JSON.parse);
  assert.equal(g13.length, 6170);
  const c33 = g13.filter((g) => g.id.startsWith("C33-")); assert.equal(c33.length, 38);
  assert.ok(c33.every((g) => g.cso_reviewed && g.anon && SUB[g.sub_id] && (!g.sub2 || SUB[g.sub2])));
  const byId = Object.fromEntries(g13.map((g) => [g.id, g]));
  assert.equal(byId["C33-010"].sub_id, "CR-TAKEN"); assert.equal(byId["C33-004"].sub_id, "CR-CHANCE"); assert.equal(byId["C33-029"].sub_id, "WK-QUIT");
  for (const id of ["R3-1162", "R3-1208", "R3-1367"]) { assert.equal(byId[id].sub_id, "WK-QUIT"); assert.equal(byId[id].sub_prev, "WK-WHEN"); }
  assert.ok(SUB["CR-TAKEN"].vs_neighbors.includes("가능성이 있을까·잘될까”를 물어도 이 세부"));
  assert.ok(SUB["WK-WHEN"].vs_neighbors.startsWith("두 선택지가 모두 그만두는 시기일 때만"));
  const p422 = fs.readFileSync(path.join(here3, "../../judge-db/A2_고민틀_프롬프트_v4.22.txt"), "utf8");
  assert.ok(!p422.includes("애인이 있음, 연락이 끊김") && p422.includes("애인이 있으면 가능성을 물어도 CR-TAKEN") && !p422.includes("언제까지 버틸지가 중심이면 WK-WHEN"));
  console.log("ok v2.3.33 옮길 후보 확인·정답 예시 v2.13·프롬프트 v4.22");
}

// ── v2.3.34 CSO 답: R-167 WK-QUIT, R3-1215 WK-WHEN(+WK-QUIT) ──
{
  const here4 = path.dirname(fileURLToPath(import.meta.url));
  const g14 = Object.fromEntries(fs.readFileSync(path.join(here4, "../../judge-db/data/frame_gold_v2.14.jsonl"), "utf8").trim().split("\n").map(JSON.parse).map((g) => [g.id, g]));
  assert.equal(g14["R-167"].sub_id, "WK-QUIT"); assert.equal(g14["R-167"].sub_prev, "WK-WHEN");
  assert.equal(g14["R3-1215"].sub_id, "WK-WHEN"); assert.equal(g14["R3-1215"].sub2, "WK-QUIT");
  const p423 = fs.readFileSync(path.join(here4, "../../judge-db/A2_고민틀_프롬프트_v4.23.txt"), "utf8");
  assert.ok(p423.includes("옮길까 그냥 그만둘까") && p423.includes("연말에 그만둘까요"));
  console.log("ok v2.3.34 퇴사 시기 질문 2개 답 반영·프롬프트 v4.23·정답 예시 v2.14");
}

// ── v2.3.35 CSO 세부 판정: 새 세부 4개, 학교생활 세부 없앰, 프롬프트 v4.24, 정답 예시 v2.15 ──
{
  const h5 = path.dirname(fileURLToPath(import.meta.url));
  const SD = JSON.parse(fs.readFileSync(path.join(h5, "../../data/worry_subtopics.json"), "utf8")), S5 = SD.subs;
  for (const [k, f] of [["WK-PERFORM", "F25"], ["WK-EXIT", "F22"], ["PT-PATH", "F35"], ["SF-BEHIND", "F48"]]) { assert.equal(S5[k].frame, f, k); assert.ok(SD.frames[f].subs.includes(k), k); }
  assert.ok(!S5["ED-SCHOOL"] && SD.retired["ED-SCHOOL"] && !Object.values(SD.frames).some((f) => f.subs.includes("ED-SCHOOL")));
  const g15 = fs.readFileSync(path.join(h5, "../../judge-db/data/frame_gold_v2.15.jsonl"), "utf8").trim().split("\n").map(JSON.parse);
  assert.equal(g15.length, 6170); assert.ok(g15.every((g) => !g.sub_id || S5[g.sub_id]));
  assert.ok(g15.every((g) => g.sub_id !== "ED-SCHOOL" && g.sub2 !== "ED-SCHOOL" && !(g.sub_ok || []).includes("ED-SCHOOL")));
  const RL5 = JSON.parse(fs.readFileSync(path.join(h5, "../../data/report_lines.json"), "utf8"));
  assert.ok(RL5.area_variants.variants.WORK_SETTLE.subs.includes("WK-PERFORM") && RL5.area_variants.variants.WORK_QUIT.subs.includes("WK-EXIT") && !RL5.cue.sub["ED-SCHOOL"]);
  const p424 = fs.readFileSync(path.join(h5, "../../judge-db/A2_고민틀_프롬프트_v4.24.txt"), "utf8");
  for (const k of ["HARD RULE", "PT-PATH", "WK-PERFORM", "WK-EXIT", "SF-BEHIND", "PR-BOUNDARY", "UF-ANXIOUS"]) assert.ok(p424.includes(k), k);
  console.log("ok v2.3.35 새 세부 4개·학교생활 세부 없앰·프롬프트 v4.24·정답 예시 v2.15");
}

// ── v3.1 CSO "다 써주시용": 더 세게 장면 문장 2,200, 기저 생각 152/152, COMMON 세부도 앞단 강조 ──
{
  const h6 = path.dirname(fileURLToPath(import.meta.url));
  const RL6 = JSON.parse(fs.readFileSync(path.join(h6, "../../data/report_lines.json"), "utf8"));
  const DR6 = JSON.parse(fs.readFileSync(path.join(h6, "../../data/deep_read.json"), "utf8"));
  const S6 = JSON.parse(fs.readFileSync(path.join(h6, "../../data/worry_subtopics.json"), "utf8")).subs;
  const { deepRead: dR, thoughtFor: tF } = await import("./deepRead.js");
  let n = 0;
  for (const [ck, row] of Object.entries(RL6.scene)) for (const [v, s] of Object.entries(row)) {
    if (v === "COMMON") { assert.ok(!RL6.scene_strong[ck][v]); continue; }
    const st = RL6.scene_strong[ck][v]; assert.ok(st, `${ck} ${v}`);
    for (const p of ["now", "hold"]) {
      const x = st[p]; n++;
      assert.ok(/니다\.$/.test(x) && !/수 있습니다\.$/.test(x) && x.length <= 70 && x !== s[p], `${ck} ${v} ${p}`);
      assert.ok(!/분명히|반드시|절대|뭔가|무언가|막연|불길|내 탓|나 때문|죽고|자해/.test(x), x);
    }
  }
  assert.equal(n, 2200);
  const txt = "첫 문장입니다. 둘째 문장입니다. 셋째 문장입니다.";
  assert.ok(applyScene(txt, "9_up", "now", "WORK_QUIT", RL6, 2).endsWith(RL6.scene_strong["9_up"].WORK_QUIT.now));
  assert.ok(applyScene(txt, "9_up", "now", "WORK_QUIT", RL6, 1).endsWith(RL6.scene["9_up"].WORK_QUIT.now));
  assert.ok(applyScene(txt, "9_up", "now", "WORK_QUIT", RL6).endsWith(RL6.scene["9_up"].WORK_QUIT.now), "level 없으면 지금 정도");
  assert.equal(applyScene(txt, "9_up", "now", "COMMON", RL6, 2), txt);
  for (const id of Object.keys(S6)) { const t = tF("COMMON", null, DR6, id); assert.ok(t && t.sub === id, id); }
  assert.ok(Object.keys(DR6.thought.by_sub).length >= 152); /* v3.2: 153 */
  for (const v of ["JOB", "EXAM", "PATH", "PATHFIND", "MONEY", "PEOPLE"]) assert.ok(DR6.thought.by_sub[DR6.thought.variant_top_sub[v]], v);
  for (const v of Object.values(DR6.thought.by_sub)) assert.ok(!/사랑받기 어려운|안 되는 사람|끈기가 없|당첨|분명히|반드시/.test(v.surface + v.first + v.second));
  const c = dR({ text: "요즘 너무 지쳐서 힘들어요", variant: "COMMON", subId: "SF-TIRED", cards: { now: "5_up", hold: "9_up" } }, DR6);
  assert.equal(c.level, 2); assert.ok(c.page1_tail && c.page2_thought && c.page3_signal); assert.equal(c.thought_sub, "SF-TIRED");
  assert.equal(dR({ text: "힘들어요", variant: "COMMON", cards: { now: "5_up", hold: "9_up" } }, DR6).page2_thought, "", "세부 없으면 끔");
  assert.ok(dR({ text: "힘들어요", variant: "COMMON", subId: "SF-TIRED", confidence: "low", cards: { now: "5_up", hold: "9_up" } }, DR6).page2_thought, "v3.7: 확신 낮아도 세부가 있으면 기저 생각은 켬(CSO 11/23)");
  assert.equal(dR({ text: "힘들어요", variant: "COMMON", subId: "SF-TIRED", safety: "watch", cards: { now: "5_up", hold: "9_up" } }, DR6).level, 0, "안전 표시면 끔");
  assert.equal(dR({ text: "힘들어요", variant: "WORK_NOW", subId: "WK-HARD", safety: "watch", cards: { now: "5_up" } }, DR6).level, 0);
  console.log("ok v3.1 더 세게 장면 2,200·기저 생각 152·COMMON 세부 앞단 강조");
}

// ── v3.2 CSO 정답 검수(11/18): 도피성 퇴사·언제 우선·PT-MEANING·MR-WHETHER, 새 세부 UF-BADLUCK, 프롬프트 v4.25, 정답 v2.16 ──
{
  const h7 = path.dirname(fileURLToPath(import.meta.url));
  const SD7 = JSON.parse(fs.readFileSync(path.join(h7, "../../data/worry_subtopics.json"), "utf8")), S7 = SD7.subs;
  const DR7 = JSON.parse(fs.readFileSync(path.join(h7, "../../data/deep_read.json"), "utf8"));
  const RL7 = JSON.parse(fs.readFileSync(path.join(h7, "../../data/report_lines.json"), "utf8"));
  assert.ok(Object.keys(S7).length >= 153); /* v3.3: 156 */
  assert.equal(S7["UF-BADLUCK"].frame, "F49"); assert.ok(SD7.frames.F49.subs.includes("UF-BADLUCK"));
  assert.ok(RL7.cue.scene[S7["UF-BADLUCK"].scene]);
  assert.equal(areaVariant("UF-BADLUCK", {}, RL7), "COMMON");
  for (const id of Object.keys(S7)) assert.ok(DR7.thought.by_sub[id], id);
  assert.ok(S7["WK-QUIT"].definition.includes("도피성") && S7["MR-WHETHER"].definition.includes("내가 결혼에 맞는") && S7["PT-MEANING"].definition.includes("가치"));
  const p425 = fs.readFileSync(path.join(h7, "../../judge-db/A2_고민틀_프롬프트_v4.25.txt"), "utf8");
  for (const k of ["도피성 퇴사", "JB-WHEN(취업 자체가 우선)", "PT-MEANING", "MR-WHETHER", "UF-BADLUCK", "HARD RULE"]) assert.ok(p425.includes(k), k);
  const g16 = Object.fromEntries(fs.readFileSync(path.join(h7, "../../judge-db/data/frame_gold_v2.16.jsonl"), "utf8").trim().split("\n").map(JSON.parse).map((g) => [g.id, g]));
  assert.equal(Object.keys(g16).length, 6170);
  assert.equal(g16["R3-1233"].sub_id, "JB-WHEN"); assert.equal(g16["R3-1233"].sub2, "JB-TERMS");
  assert.equal(g16["R3-0739"].sub_id, "WK-QUIT"); assert.equal(g16["R3-0739"].sub2, "WK-PERFORM");
  assert.equal(g16["R3-1084"].sub_id, "MR-WHETHER"); assert.equal(g16["R3-0919"].sub_id, "PT-MEANING");
  assert.ok(Object.values(g16).every((g) => !g.sub_id || S7[g.sub_id]));
  for (const v of Object.values(DR7.thought.by_sub)) assert.ok(!/분명히|반드시|당첨/.test(v.surface + v.first + v.second));
  console.log("ok v3.2 정답 검수 반영·새 세부 UF-BADLUCK·프롬프트 v4.25·정답 v2.16");
}

// ── v3.3 CSO "제안대로 다 나눌겡"(11/18): 새 세부 WK-FORGOAL·WK-REST·WK-SHOULD, 프롬프트 v4.26, 정답 v2.17 ──
{
  const h8 = path.dirname(fileURLToPath(import.meta.url));
  const SD8 = JSON.parse(fs.readFileSync(path.join(h8, "../../data/worry_subtopics.json"), "utf8")), S8 = SD8.subs;
  const DR8 = JSON.parse(fs.readFileSync(path.join(h8, "../../data/deep_read.json"), "utf8"));
  const RL8 = JSON.parse(fs.readFileSync(path.join(h8, "../../data/report_lines.json"), "utf8"));
  assert.ok(Object.keys(S8).length >= 156); // v3.5: 초안 세부 37개가 더해져 193
  for (const [k, v] of [["WK-FORGOAL", "WORK_QUIT"], ["WK-REST", "WORK_QUIT"], ["WK-SHOULD", "WORK_MOVE"]]) {
    assert.equal(S8[k].frame, "F22", k); assert.ok(SD8.frames.F22.subs.includes(k), k);
    assert.equal(areaVariant(k, {}, RL8), v, k); assert.ok(DR8.thought.by_sub[k], k); assert.ok(RL8.cue.scene[S8[k].scene], k);
  }
  for (const id of Object.keys(S8)) assert.ok(DR8.thought.by_sub[id], id);
  const p426 = fs.readFileSync(path.join(h8, "../../judge-db/A2_고민틀_프롬프트_v4.26.txt"), "utf8");
  for (const k of ["WK-FORGOAL", "WK-REST", "WK-SHOULD", "EX2-BEFORE", "CR-TWO", "HARD RULE"]) assert.ok(p426.includes(k), k);
  const g17 = fs.readFileSync(path.join(h8, "../../judge-db/data/frame_gold_v2.17.jsonl"), "utf8").trim().split("\n").map(JSON.parse);
  assert.equal(g17.length, 6170); assert.ok(g17.every((g) => !g.sub_id || S8[g.sub_id]));
  assert.ok(g17.some((g) => g.sub_id === "WK-FORGOAL") && g17.some((g) => g.sub_id === "WK-REST") && g17.some((g) => g.sub_id === "WK-SHOULD"));
  console.log("ok v3.3 새 세부 3개·프롬프트 v4.26·정답 v2.17");
}

// ── v3.3.1 CSO 안전 기준(11/18): 위기는 계획성 있는 죽음 언급만, 계획 없는 직접 표현은 주의 ──
{
  const h9 = path.dirname(fileURLToPath(import.meta.url));
  const D9 = JSON.parse(fs.readFileSync(path.join(h9, "../../data/tarot_data.json"), "utf8"));
  const DR9 = JSON.parse(fs.readFileSync(path.join(h9, "../../data/deep_read.json"), "utf8"));
  const { deepRead: dR9 } = await import("./deepRead.js");
  for (const kw of [D9.safety_keywords, null]) {
    const s = (x) => screenText(x, kw).level;
    for (const x of ["이번 주말에 한강에서 죽으려고요", "내일 죽을 거예요", "유서를 써 봤어요", "어디서 죽을지 정했어요", "수면제 모아놨고 생일에 죽을 생각이에요", "옥상에서 뛰어내릴 거예요", "죽기로 마음먹었어요", "12월 31일에 자살할 계획이에요"]) assert.equal(s(x), "urgent", x);
    for (const x of ["죽고 싶어요", "걍 존나죽고싶음", "점장때문에죽고싶은데 점장 언제바뀔까", "그만 살고 싶어요", "공부하기힘들고그만살고싶어요", "삶을 더 살기 싫어요", "미래가 어두워서 그만살고싶어요", "자해를 했어요"]) assert.equal(s(x), "watch", x);
    for (const x of ["이 집에서 그만 살고 싶어요", "배고파 죽겠어요", "내일 시험인데 죽을 것 같아요", "오늘 죽을 만큼 힘들었어요", "투자해 놓은 돈을 회수할 수 있을지"]) assert.equal(s(x), "none", x);
  }
  assert.equal(nextScreenFor({ level: "watch" }), "confirm"); assert.equal(nextScreenFor({ level: "urgent" }), "safety");
  const z = dR9({ text: "죽고 싶어요 너무 힘들어요", variant: "WORK_NOW", subId: "WK-HARD", safety: "watch", cards: { now: "5_up", hold: "9_up" } }, DR9);
  assert.equal(z.level, 0); assert.equal(z.page1_tail + z.page2_thought + z.page3_signal, "", "주의 단계에는 더 세게·기저 생각을 붙이지 않음");
  assert.ok(D9.copy.safety.watch_note, "주의 단계 안내 한 줄");
  console.log("ok v3.3.1 안전: 계획성 있는 죽음 언급만 위기, 그 밖의 직접 표현은 주의");
}

// ── v3.4 CSO(11/21): 기저 생각의 원본을 갈래로 · 판별 AI가 뜻·맥락으로 갈래를 고름(A2 v4.27 branches) · 더하지 않고 바꿈 · 최대 3개 · 말투 같음 ──
{
  const hA = path.dirname(fileURLToPath(import.meta.url));
  const SDA = JSON.parse(fs.readFileSync(path.join(hA, "../../data/worry_subtopics.json"), "utf8")), SA = SDA.subs;
  const DRA = JSON.parse(fs.readFileSync(path.join(hA, "../../data/deep_read.json"), "utf8")), BA = DRA.thought.branch;
  const { deepRead: dA, thoughtFor: tA, branchesFor: bA, deepEvent: eA } = await import("./deepRead.js");
  const { branchPromptBlock } = await import("./v43.js");
  // 자료: 세부 156개 모두 갈래가 있고, 기본 갈래는 2~3개, 코드는 세부 코드로 시작
  for (const id of Object.keys(SA)) {
    const l = BA.by_sub[id]; assert.ok(l && l.length >= 3, id);
    const d = l.filter((b) => b.default); assert.ok(d.length >= 1 && d.length <= 3, id); // v3.5: 초안 세부 하나는 기본 갈래가 1개
    for (const b of l) { assert.ok(b.code.startsWith(id + "-") && b.show && BA.kind_word[b.kind], b.code); assert.ok(!/[()]/.test(b.show), b.code); assert.ok(!/당첨/.test(b.show), b.code); } // 갈래는 이용자 말투의 문장이라 "마음은 분명해요" 같은 말은 둠(우리 쪽 단정이 아님)
  }
  assert.ok(Object.keys(BA.by_sub).length >= 156); // v3.5: 193
  // v3.5.1 (CSO 11/23): 본인 탓 원칙을 없앰 — 빼 두었던 갈래 7개를 다시 쓰고, 본인 탓 낱말 검사도 없앰
  assert.equal(Object.values(BA.by_sub).flat().filter((b) => b.hold).length, 0);
  // 글에서 잡힌 갈래가 없으면 기본 1~3위
  assert.deepEqual(bA("WK-QUIT", [], DRA).map((b) => b.code), ["WK-QUIT-1", "WK-QUIT-2", "WK-QUIT-3"]);
  // 잡힌 갈래는 앞에 오고, 기본 갈래가 뒤에서 빠진다(더하지 않고 바꿈) — 언제나 3개 이하
  assert.deepEqual(bA("WK-QUIT", ["WK-QUIT-4"], DRA).map((b) => b.code), ["WK-QUIT-4", "WK-QUIT-1", "WK-QUIT-2"]);
  assert.deepEqual(bA("WK-QUIT", ["WK-QUIT-6", "WK-QUIT-4"], DRA).map((b) => b.code), ["WK-QUIT-6", "WK-QUIT-4", "WK-QUIT-1"]);
  assert.deepEqual(bA("WK-QUIT", ["WK-QUIT-8", "WK-QUIT-4", "WK-QUIT-6", "WK-QUIT-5"], DRA).map((b) => b.code), ["WK-QUIT-8", "WK-QUIT-4", "WK-QUIT-6"]);
  assert.deepEqual(bA("WK-QUIT", ["WK-QUIT-2"], DRA).map((b) => `${b.code}:${b.from}`), ["WK-QUIT-2:text", "WK-QUIT-1:default", "WK-QUIT-3:default"]);
  // 다른 세부의 코드·없는 코드·중복은 버림
  assert.deepEqual(bA("WK-QUIT", ["WK-HARD-1", "X-9", "WK-QUIT-4", "WK-QUIT-4"], DRA).map((b) => b.code), ["WK-QUIT-4", "WK-QUIT-1", "WK-QUIT-2"]);
  for (const id of Object.keys(SA)) assert.ok(bA(id, BA.by_sub[id].map((b) => b.code).reverse(), DRA).length <= 3, id);
  // 문장: 말투는 잡힌 갈래와 기본 갈래가 같다(같은 틀), 2번째·3번째 꼬리도 고정
  const t1 = tA("WORK_QUIT", null, DRA, "WK-QUIT", ["WK-QUIT-4"]);
  assert.equal(t1.text, "이 카드가 짚는 건 그만둘지 말지보다 ‘생활비 생각하면 당장 그만두기는 어려워요’라는 고민입니다. ‘너무 지쳐서 지금 그만두고 싶은데, 그만뒀다가 후회할까 봐 걱정돼요’라는 상태도 함께 있습니다. ‘그만두고 나서 뭘 할지 아무것도 없어요’라는 마음도 그 옆에 있습니다.");
  const t0 = tA("WORK_QUIT", null, DRA, "WK-QUIT");
  assert.ok(t0.text.startsWith("이 카드가 짚는 건 그만둘지 말지보다 ‘너무 지쳐서") && t0.text.endsWith("도 그 옆에 있습니다."));
  // 세부가 없으면 묶음의 대표 세부 기본 갈래(잡힌 갈래는 쓰지 않음)
  assert.ok(tA("WORK_QUIT", null, DRA, null, ["WK-QUIT-4"]).branches.every((b) => b.from === "default"));
  // deepRead: branches 넘기면 기록에 남음 · 2순위 세부 줄이 나가면 갈래는 2개까지
  const rA = dA({ text: "대출이 있어서 당장은 못 나가요", variant: "WORK_QUIT", subId: "WK-QUIT", branches: ["WK-QUIT-4"], cards: { now: "5_up", hold: "9_up" } }, DRA);
  assert.deepEqual(eA(rA).deep_branches, ["WK-QUIT-4", "WK-QUIT-1", "WK-QUIT-2"]); assert.deepEqual(eA(rA).deep_branch_from, ["text", "default", "default"]);
  const rB = dA({ text: "그만둘까요", variant: "WORK_QUIT", variant2: "MONEY", subId: "WK-QUIT", branches: ["WK-QUIT-4"], cards: { now: "5_up", hold: "9_up" } }, DRA);
  if (rB.source === "second") assert.equal(rB.thought_branches.length, 2);
  // 안전 표시면 갈래도 없음 (v3.7부터 확신 낮음은 기저 생각을 켬 — 아래 v3.7 검사)
  for (const o of [{ safety: "watch" }, { safety: "urgent" }]) {
    const z = dA({ text: "그만둘까요", variant: "WORK_QUIT", subId: "WK-QUIT", branches: ["WK-QUIT-4"], cards: { now: "5_up", hold: "9_up" }, ...o }, DRA);
    assert.equal(z.page2_thought, ""); assert.deepEqual(eA({ ...z, signals: z.signals || [] }).deep_branches, []);
  }
  // 지시문 v4.27: 맥락으로 판단한다는 말, branches 칸, 갈래 후보 자리
  const pA = fs.readFileSync(path.join(hA, "../../judge-db/A2_고민틀_프롬프트_v4.27.txt"), "utf8");
  for (const k of ["낱말이 아니라 뜻과 맥락으로 판단한다", "예시일 뿐", "누구 이야기인가", "글에 적힌 것만 쓴다", "{BRANCH_BLOCK}", "{SUB_BLOCK}", '"branches":[]', "까닭이 다른 세부 고민에 해당하면 갈래가 아니라 sub2"]) assert.ok(pA.includes(k), k);
  const blk = branchPromptBlock(["WK-QUIT", "WK-HARD", "WK-MOVE", "WK-STAY", "WK-PAY"], SDA, DRA);
  assert.ok(blk.includes("WK-QUIT-8") && blk.includes("표현 예") && !blk.includes("WK-PAY-1") && blk.split("■").length === 5);
  assert.ok(branchPromptBlock(["WK-SECURE", "CR-ENDED"], SDA, DRA).match(/WK-SECURE-3 /) && branchPromptBlock(["WK-SECURE", "CR-ENDED"], SDA, DRA).match(/CR-ENDED-2 /), "v3.5.1: 다시 쓰는 갈래는 후보에도 들어감");
  console.log("ok v3.4 기저 생각 = 갈래(156 세부) · 글에서 잡힌 갈래 먼저·바꾸기·최대 3 · 프롬프트 v4.27 branches");
}

// ── v3.5 CSO(11/21): 끝말은 마음·상태·고민·생각만 · 초안 세부 37개(틀·묶음은 parent에서 물려받음) · 프롬프트 v4.28 · 정답 v2.18 ──
{
  const hB = path.dirname(fileURLToPath(import.meta.url));
  const SDB = JSON.parse(fs.readFileSync(path.join(hB, "../../data/worry_subtopics.json"), "utf8")), SB = SDB.subs;
  const DRB = JSON.parse(fs.readFileSync(path.join(hB, "../../data/deep_read.json"), "utf8")), BB = DRB.thought.branch;
  const RLB = JSON.parse(fs.readFileSync(path.join(hB, "../../data/report_lines.json"), "utf8"));
  const { deepRead: dB, thoughtFor: tB } = await import("./deepRead.js");
  assert.deepEqual(Object.values(BB.kind_word).sort(), ["고민", "마음", "상태", "생각"]);
  for (const id of Object.keys(SB)) { const x = tB(null, null, DRB, id); assert.ok(x && !/라는 (사정|바람)/.test(x.text), id); assert.ok(/라는 (마음|상태|고민|생각)입니다\./.test(x.text), id); }
  const drafts = Object.keys(SB).filter((k) => SB[k].draft);
  assert.equal(drafts.length, 43); assert.equal(Object.values(SB).filter((v) => !v.general).length, 199); // v3.13: 새 세부 6(v1.23)
  for (const k of drafts) {
    const p = SB[k].parent; assert.ok(SB[p] && !SB[p].draft, k);
    assert.equal(SB[k].frame, SB[p].frame, k); assert.ok(SDB.frames[SB[k].frame].subs.includes(k), k);
    assert.equal(areaVariant(k, {}, RLB), areaVariant(p, {}, RLB), k);
    assert.ok(DRB.thought.by_sub[k].surface && BB.by_sub[k].length >= 3, k); assert.ok(SB[k].clue.includes("[초안 세부"), k);
    const r = dB({ text: "고민이에요", variant: areaVariant(k, {}, RLB), subId: k, cards: { now: "5_up", hold: "9_up" } }, DRB);
    assert.ok(r.page2_thought.startsWith("이 카드가 짚는 건 " + DRB.thought.by_sub[k].surface + "보다 ‘"), k);
  }
  const pB = fs.readFileSync(path.join(hB, "../../judge-db/A2_고민틀_프롬프트_v4.28.txt"), "utf8");
  for (const k of ["초안 세부", "CR-ASKED", "CR-PUSHED", "낱말이 아니라 뜻과 맥락으로 판단한다", "{BRANCH_BLOCK}"]) assert.ok(pB.includes(k), k);
  const g18 = fs.readFileSync(path.join(hB, "../../judge-db/data/frame_gold_v2.18.jsonl"), "utf8").trim().split("\n").map(JSON.parse);
  assert.equal(g18.length, 6204); assert.ok(g18.every((g) => !g.sub_id || SB[g.sub_id])); assert.equal(g18.filter((g) => SB[g.sub_id]?.draft).length, 34);
  console.log("ok v3.5 끝말 마음·상태·고민·생각 · 초안 세부 37(세부 193) · 프롬프트 v4.28 · 정답 v2.18");
}

// ── v3.5.1 CSO(11/23): "힘든 까닭을 본인에게 돌리지 않는다" 원칙 없앰 — 갈래 7개 다시 씀 ──
{
  const hC = path.dirname(fileURLToPath(import.meta.url));
  const DRC = JSON.parse(fs.readFileSync(path.join(hC, "../../data/deep_read.json"), "utf8")), BC = DRC.thought.branch;
  const { branchesFor: bC, thoughtFor: tC } = await import("./deepRead.js");
  const rel = Object.values(BC.by_sub).flat().filter((b) => b.released === "v3.5.1").map((b) => b.code).sort();
  assert.deepEqual(rel, ["CR-ENDED-2", "EX-MIND-3", "HL-WORRY-6", "SB-RUN-2", "WK-LETGO-2", "WK-NEWJOB-4", "WK-SECURE-3"]);
  assert.deepEqual(bC("CR-ENDED", [], DRC).map((b) => b.code), ["CR-ENDED-1", "CR-ENDED-2", "CR-ENDED-3"]);
  assert.deepEqual(bC("WK-SECURE", [], DRC).map((b) => b.code), ["WK-SECURE-1", "WK-SECURE-2", "WK-SECURE-3"]);
  assert.equal(bC("WK-NEWJOB", ["WK-NEWJOB-4"], DRC)[0].code, "WK-NEWJOB-4"); assert.equal(bC("HL-WORRY", ["HL-WORRY-6"], DRC)[0].code, "HL-WORRY-6");
  assert.ok(tC(null, null, DRC, "SB-RUN").text.includes("제가 부족해서인 것 같고"));
  console.log("ok v3.5.1 본인 탓 원칙 없앰 · 갈래 7개 다시 씀(hold 0)");
}

// ── v3.5.2 버그 수정(11/23): 마음 낱말이 다른 낱말 안에서 잘못 잡히던 것 ──
{
  const hD = path.dirname(fileURLToPath(import.meta.url));
  const DRD = JSON.parse(fs.readFileSync(path.join(hD, "../../data/deep_read.json"), "utf8"));
  const { intensityOf: iD, signalLine: sD } = await import("./deepRead.js");
  const w = (x) => iD(x, {}, DRD).word;
  for (const x of ["공무원 시험 세 번째 도전인데 이번에도 안 되면 그만두려고요", "알바 그만두려면 내일까지 말해야 해요", "너무 별로여서 그만두려고 해요"]) assert.notEqual(w(x), "무섭다", x);
  for (const x of ["그 친구가 해외로 가 버려서", "해외로 나갈 수 있을지"]) assert.notEqual(w(x), "외롭다", x);
  assert.notEqual(w("도화가 나를 좋아하는 것 같아요"), "억울하다");
  for (const [x, e] of [["떨어질까 봐 두려워요", "무섭다"], ["미래가 두렵지만", "무섭다"], ["두려움이 커요", "무섭다"], ["너무 무서워요", "무섭다"], ["요즘 외로워요", "외롭다"], ["혼자라 외롭고", "외롭다"], ["화가 나요", "억울하다"], ["짜증나요", "억울하다"]]) assert.equal(w(x), e, x);
  assert.ok(!sD(iD("공무원 시험 세 번째 도전인데 이번에도 안 되면 그만두려고요. 붙을 수 있을까요?", {}, DRD), DRD).includes("무섭다"));
  console.log("ok v3.5.2 마음 낱말 오탐 고침(그만두려·해외로·도화가)");
}

// ── v3.6 CSO(11/23): WK-SECURE 기본 1위를 계약 없는 말로 ──
{
  const hE = path.dirname(fileURLToPath(import.meta.url));
  const DRE = JSON.parse(fs.readFileSync(path.join(hE, "../../data/deep_read.json"), "utf8"));
  const { branchesFor: bE, thoughtFor: tE } = await import("./deepRead.js");
  const s1 = DRE.thought.branch.by_sub["WK-SECURE"].find((b) => b.code === "WK-SECURE-1");
  assert.ok(!/계약/.test(s1.show) && !/계약/.test(s1.when) && s1.default && s1.prev_v352);
  assert.equal(bE("WK-SECURE", [], DRE)[0].text, "언제까지 다닐 수 있을지 몰라서, 불안해하기보다 다음을 미리 준비해 두고 싶어요");
  assert.ok(tE(null, null, DRE, "WK-SECURE").text.startsWith("이 카드가 짚는 건 계속 다닐 수 있을지보다 ‘언제까지 다닐 수 있을지 몰라서"));
  // 작심삼일 챌린지 활동 표(challenge_activity_draft.json)는 기획 단계라 쏠 타로 저장소에 넣지 않음(owner 2026-11-23) — 그 검사만 뺌
  console.log("ok v3.6 WK-SECURE 기본 1위 계약 없는 말");
}

// ── v3.7 CSO(11/23) 과제 1: 1안 사정 칸 끼우기 + 2안 긴 글 AI 한 줄 ──
{
  const hF = path.dirname(fileURLToPath(import.meta.url));
  const SDBF = JSON.parse(fs.readFileSync(path.join(hF, "../../data/situation_lines.json"), "utf8"));
  const DRF = JSON.parse(fs.readFileSync(path.join(hF, "../../data/deep_read.json"), "utf8"));
  const { cleanFacts, factLines, checkFreeLine, freeSection } = await import("./situationLines.js");
  const { deepRead: dF, deepEvent: eF } = await import("./deepRead.js");
  const T1 = "3년 넘게 다닌 회사인데 팀장이 바뀐 뒤로 매일 야근이에요. 대출이 있어서 당장은 못 나가는데, 그만둬야 할까요?";
  const F1 = { how_long: "3년 넘게", who: null, bind: "대출", event: "팀장이 바뀐 뒤로 매일 야근" };
  // 원문에 없는 값·너무 긴 값·안전 낱말은 버림
  assert.deepEqual(cleanFacts(T1, { how_long: "5년", bind: "대출", event: "팀장이 바뀐 뒤로 매일 야근이에요 대출이 있어서 당장은" }), { bind: "대출" });
  assert.deepEqual(cleanFacts("죽고 싶을 만큼 3년을 버텼어요", { how_long: "3년", event: "죽고 싶을 만큼" }), { how_long: "3년" });
  // 1쪽은 기간, 3쪽은 조건 · 조사
  const L1 = factLines({ text: T1, facts: F1, variant: "WORK_QUIT", level: 2 }, SDBF);
  assert.ok(L1.page1.includes("‘3년 넘게’라는 시간") && L1.page3.includes("‘대출’이라는"), JSON.stringify(L1));
  assert.deepEqual(L1.used, ["how_long", "bind"]);
  const L2 = factLines({ text: "임용 시험 여섯 번째 도전이에요", facts: { how_long: "여섯 번째" }, level: 1 }, SDBF);
  assert.ok(/‘여섯 번째’/.test(L2.page1) && SDBF.slots.how_long_count.tpl["1"].some((t) => L2.page1 === t.replace("{x}", "여섯 번째").replace("{이라는}", "라는")));
  // who는 관계 묶음에서만
  const T3 = "2년 사귄 남자친구가 연락이 줄었어요";
  assert.ok(factLines({ text: T3, facts: { who: "남자친구" }, variant: "DATING" }, SDBF).page3.includes("‘남자친구’와의") || factLines({ text: T3, facts: { who: "남자친구" }, variant: "DATING" }, SDBF).page3.includes("‘남자친구’를"));
  assert.equal(factLines({ text: T3, facts: { who: "남자친구" }, variant: "WORK_QUIT" }, SDBF).page3, "");
  // 같은 글이면 같은 문장
  assert.equal(factLines({ text: T1, facts: F1, level: 2 }, SDBF).page1, L1.page1);
  // 2안 검사
  assert.ok(checkFreeLine("팀장이 바뀐 뒤로 이어진 매일의 야근이, 3년 넘게 버텨 온 마음을 많이 지치게 했습니다.", T1, F1, SDBF).ok);
  assert.ok(!checkFreeLine("5년 동안 버텨 온 마음이 지쳤습니다.", T1, F1, SDBF).ok, "원문에 없는 숫자");
  assert.ok(!checkFreeLine("대출 때문에 반드시 남아야 합니다.", T1, F1, SDBF).ok, "금지어");
  assert.ok(!checkFreeLine("그만둬야 할까요?", T1, F1, SDBF).ok, "물음");
  assert.ok(!checkFreeLine("마음이 많이 지쳤습니다. 쉬어야 합니다.", T1, F1, SDBF).ok, "두 문장");
  // freeSection: 긴 글은 2안이 1쪽을 대신, 짧은 글은 2안을 안 씀
  const FL = { p1: "팀장이 바뀐 뒤로 이어진 매일의 야근이, 3년 넘게 버텨 온 마음을 많이 지치게 했습니다.", p2: "나가고 싶은 마음보다 대출이라는 현실이 지금은 더 크게 붙잡고 있습니다." };
  const S1 = freeSection({ text: T1, facts: F1, freeLines: FL, variant: "WORK_QUIT", level: 2 }, SDBF);
  assert.equal(S1.page1, FL.p1); assert.equal(S1.page1_source, "free"); assert.equal(S1.page2, FL.p2); assert.ok(S1.page3.includes("대출"));
  const S2 = freeSection({ text: "연애를 못 한 지 3년이 넘었어요. 언제쯤 할 수 있을까요?", facts: { how_long: "3년" }, freeLines: { p1: "3년 동안 혼자 버텨 왔습니다.", p2: "" }, variant: "SINGLE" }, SDBF);
  assert.equal(S2.page1_source, "fact"); assert.equal(S2.page2, "", "40자 이하는 2안 안 씀");
  // deepRead에 연결: 1쪽 덧줄을 대신하고, 3쪽 묻는 꼴 대신 사정 줄 · 2순위가 있으면 2순위 유지 · 기록
  const R1 = dF({ text: T1, variant: "WORK_QUIT", subId: "WK-QUIT", cards: { now: "12_up", hold: "16_up" }, facts: F1, freeLines: FL, sdb: SDBF }, DRF);
  assert.equal(R1.page1_tail, FL.p1); assert.equal(R1.page2_free, FL.p2); assert.equal(R1.source, "fact"); assert.ok(R1.page3_line.includes("대출"));
  assert.deepEqual(eF(R1).deep_facts, ["how_long", "bind"]); assert.equal(eF(R1).deep_p1_source, "free");
  const R2 = dF({ text: T1, variant: "WORK_QUIT", variant2: "MONEY", subId: "WK-QUIT", cards: { now: "12_up", hold: "16_up" }, facts: F1, sdb: SDBF }, DRF);
  if (R2.source === "second") assert.ok(!R2.page3_line.includes("‘대출’"));
  // sdb를 안 넘기면 v3.6과 같음, 안전 표시면 아무것도 없음
  const R3 = dF({ text: T1, variant: "WORK_QUIT", subId: "WK-QUIT", cards: { now: "12_up", hold: "16_up" } }, DRF);
  assert.equal(R3.page2_free, ""); assert.notEqual(R3.source, "fact");
  const R4 = dF({ text: T1, variant: "WORK_QUIT", subId: "WK-QUIT", safety: "watch", cards: { now: "12_up" }, facts: F1, freeLines: FL, sdb: SDBF }, DRF);
  assert.equal(R4.page1_tail + R4.page3_line, "");
  const pA = fs.readFileSync(path.join(hF, "../../judge-db/A2_고민틀_프롬프트_v4.29.txt"), "utf8");
  for (const k of ['"facts":{"how_long":null', "원문에 **그대로 적힌 말**", "이름·연락처"]) assert.ok(pA.includes(k), k);
  for (const tp of Object.values(SDBF.slots)) for (const arr of Object.values(tp.tpl)) for (const t of arr) assert.ok(!/사정입니다|반드시|분명히/.test(t), t);
  console.log("ok v3.7 과제 1: 사정 칸 1안 + 긴 글 AI 한 줄 2안 · 프롬프트 v4.29 · C 덧붙임 v1");
}

// ── v3.7 CSO(11/23): "나는 다 기저생각 켤거야 이건 대중적인 생각이거든" — 확신이 낮아도 세부가 있으면 기저 생각은 켬 ──
{
  const hG = path.dirname(fileURLToPath(import.meta.url));
  const DRG = JSON.parse(fs.readFileSync(path.join(hG, "../../data/deep_read.json"), "utf8"));
  const { deepRead: dG, deepEvent: eG } = await import("./deepRead.js");
  const g = dG({ text: "취업이 언제 될까요", variant: "COMMON", subId: "JB-WHEN", confidence: "low", branches: ["JB-WHEN-2"], cards: { now: "5_up", hold: "9_up" } }, DRG);
  assert.ok(g.page2_thought.startsWith("이 카드가 짚는 건 취업이 언제 될지보다 ‘계속 떨어지다 보니")); assert.equal(g.level, 0);
  assert.equal(g.page1_tail + g.page3_line + g.page3_signal, "", "기저 생각 말고 다른 장치는 그대로 끔");
  assert.equal(eG(g).deep_source, "low_confidence_thought");
  assert.equal(dG({ text: "힘들어요", variant: "COMMON", subId: null, confidence: "low", cards: {} }, DRG).page2_thought, "", "세부가 없으면 끔");
  assert.equal(dG({ text: "죽고 싶어요", variant: "WORK_NOW", subId: "WK-HARD", safety: "watch", confidence: "low", cards: {} }, DRG).page2_thought, "", "안전 표시면 끔");
  console.log("ok v3.7 확신 낮음에도 기저 생각 켬");
}

// ── v3.8 과제 2(갈래 × 카드, 꺼 둠) · 과제 3(작심삼일 2안: 적기 → 해 보기 → 정리하기) ──
{
  const h8 = path.dirname(fileURLToPath(import.meta.url));
  const rd = (f) => JSON.parse(fs.readFileSync(path.join(h8, "../../data/" + f), "utf8"));
  const DR8 = rd("deep_read.json"), BC = rd("branch_cards.json"), CDB = rd("challenge_lines.json");
  const { branchesFor: bf8, deepRead: d8, cardNosOf } = await import("./deepRead.js");
  const { buildChallenge, domainOf } = await import("./challenge.js"); globalThis.domainOf_ = domainOf; globalThis.buildChallenge_ = buildChallenge;
  // 기본 갈래마다 카드 후보가 있고, 번호는 0~21
  const defs = Object.values(DR8.thought.branch.by_sub).flat().filter((b) => b.default);
  assert.equal(Object.keys(BC.by_branch).length, defs.length);
  for (const b of defs) { const l = BC.by_branch[b.code]; assert.ok(l && l.length >= 1 && l.length <= 3 && l.every((c) => c >= 0 && c <= 21), b.code); }
  assert.equal(BC.enabled, false, "CSO 검수 전에는 꺼 둠");
  assert.deepEqual(cardNosOf({ now: "9_up", hold: "16_rev", key: "6_up" }), [9, 16, 6]);
  // 꺼 두면 v3.7과 같음
  const base = bf8("LV-WHEN", [], DR8).map((b) => b.code);
  assert.deepEqual(bf8("LV-WHEN", [], DR8, null, BC, [16]).map((b) => b.code), base);
  // 켜면 뽑힌 카드가 후보인 기본 갈래가 앞으로, 글에서 잡힌 갈래는 늘 먼저
  const on = { ...BC, enabled: true };
  const pick16 = Object.entries(BC.by_branch).filter(([k, v]) => k.startsWith("LV-WHEN-") && v.includes(16)).map(([k]) => k);
  if (pick16.length) assert.equal(bf8("LV-WHEN", [], DR8, null, on, [16])[0].code, pick16[0]);
  assert.equal(bf8("LV-WHEN", ["LV-WHEN-2"], DR8, null, on, [16])[0].code, "LV-WHEN-2");
  const r = d8({ text: "인연이 언제 올까요", variant: "LOVE_WHEN", subId: "LV-WHEN", cards: { now: "9_up", hold: "16_up" }, bc: BC }, DR8);
  assert.ok(r.page2_thought.length > 0);
  // 챌린지(v3.9 구조): 세 겹 — 3번 카드 활동 사다리 · 영역 줄 · 2번×3번 짝 줄
  assert.equal(domainOf("WK-QUIT", CDB), "직장"); assert.equal(domainOf("EX2-WAIT", CDB), "시험"); assert.equal(domainOf("ZZ-1", CDB), "공통");
  const c1 = buildChallenge({ subId: "LV-WHEN", branchKind: "마음", card2: "12_up", card3: "20_up" }, CDB);
  assert.deepEqual(c1.days.map((d) => d.key), ["day1", "day2", "day3", "week", "month"]);
  assert.equal(c1.family, "CIRCLE"); assert.equal(c1.days[1].tie, CDB.families.CIRCLE.tie["연애·혼자"]); assert.equal(c1.domain, "연애·혼자");
  assert.equal(c1.pair, "지금은 잠시 멈춰 숨을 고르는 흐름이라, 열쇠는 새로운 자리에 한 걸음 나가 보는 데 있어요."); assert.ok(c1.days[2].text.startsWith("2일차에 해 본 ‘관심 가는"));
  assert.ok(c1.days[3].title.includes("차 한잔") && c1.days[4].title.includes("역할"), "1주일·1달은 한 단계씩 커짐");
  const c2 = buildChallenge({ subId: "WK-QUIT", branchKind: "상태", card3: "20_up" }, CDB);
  assert.notEqual(c2.days[1].tie, c1.days[1].tie, "같은 카드라도 고민 영역에 따라 줄이 다름"); assert.equal(c2.pair, "");
  assert.equal(buildChallenge({ card3: "7_rev" }, CDB).days[1].title, buildChallenge({ card3: "7_up" }, CDB).days[1].title, "방향은 활동을 바꾸지 않음");
  assert.ok(buildChallenge({ subId: "WK-QUIT", card3: "7_up", safety: "crisis" }, CDB), "위기 단계에서도 보임");
  for (let n = 0; n < 22; n++) assert.ok(CDB.families[CDB.card_family[String(n)]], "카드 " + n);
  assert.equal(Object.keys(CDB.pair).length, 25);
  // v3.9.1: 받침 없는 말 뒤 '을' 버그, 돈 줄 말투("무료로 갈 수 있는 곳")
  for (const d of Object.values(CDB.day1)) for (const v of Object.values(d)) assert.ok(!/(문제|관계)을 /.test(v.text), v.text);
  for (const f of Object.values(CDB.families)) assert.ok(!/돈 안 드|돈 들지|돈 드는 곳|돈이 거의/.test(f.tie["돈"]), f.tie["돈"]);
  for (const f of Object.values(CDB.families)) {
    for (const s of ["day2", "week", "month"]) assert.ok(f[s].story.length <= 20 && f[s].title && f[s].text && f[s].proof, f.name + s);
    assert.equal(Object.keys(f.tie).length, 9); assert.ok(f.home);
  }
  for (const d of [...Object.values(CDB.day1), ...Object.values(CDB.day3)]) for (const v of Object.values(d)) assert.ok(!/사정입니다|반드시/.test(v.text), v.text);
  console.log("ok v3.8 갈래 × 카드(꺼 둠) · v3.9 작심삼일 세 겹(카드 사다리·고민 줄·카드 짝) · v3.9.1 돈 줄 말투·조사");
}

// ── v3.10 CSO(11/24): 9쪽 = 작심삼일 챌린지(이번 주 실천 카드 대체), 10쪽 = 쏘웰라 대화 화면 + 챌린지 권유 ──
t("v3.10 9쪽 작심삼일 · 10쪽 쏘웰라 대화 화면", () => {
  const CDBX = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../../data/challenge_lines.json"), "utf8"));
  const base = buildPages({ name: "도현", cls: DH.cs.ai, picks: DH.picks, data, paid: true });
  const ch = { cdb: CDBX, subId: "WK-QUIT", branchKind: "상태", card2: "4_up", card3: "3_up" };
  const P = buildPagesV4({ base, frame: dhFrame, lean: DH.lean, C: DH.C, E: DH.E.E, name: "도현", paid: true, data, challenge: ch });
  const p9 = P[8], p10 = P[9];
  assert.equal(p9.kind, "challenge"); assert.equal(p9.title, CDBX.page9.title);
  assert.deepEqual(p9.challenge.days.map((d) => d.key), ["day1", "day2", "day3", "week", "month"]);
  assert.ok(p9.body.includes("1일차 · 적기") && p9.body.includes("2일차 · 해 보기") && p9.body.includes("3일차 · 정리하기") && p9.body.includes(CDBX.page9.later_title));
  assert.ok(!p9.body.includes("8쪽 처방을 이번 주로"), "이번 주 실천 카드는 나오지 않음");
  assert.equal(p9.challenge.pair, "지금은 맡은 자리를 묵묵히 지키는 흐름이라, 열쇠는 나만을 위한 시간을 만드는 데 있어요."); assert.equal(p9.challenge.days[1].tie, CDBX.families.TREAT.tie["직장"]);
  assert.equal(p10.kind, "sowella_chat"); assert.equal(p10.chat.messages.length, 2);
  assert.equal(p10.chat.messages[0].from, "user"); assert.equal(p10.chat.messages[0].text, CDBX.sowella_chat["직장"].q);
  assert.ok(p10.body.includes(CDBX.page10.cta_challenge) && p10.body.includes(CDBX.page10.cta_chat), "10쪽에서 쏘웰라 묻기 + 챌린지 권유");
  assert.ok(p10.lantern && p10.lantern.body.startsWith("도현님,") && !p10.lantern.body.includes("3일을 채우는 날"), "풍등은 처음에 날림");
  // challenge를 안 주면 예전(v3.9)과 같음, 결제 전이면 본문 없음
  const Q = buildPagesV4({ base, frame: dhFrame, lean: DH.lean, C: DH.C, E: DH.E.E, name: "도현", paid: true, data });
  assert.equal(Q[8].kind, undefined);
  const U = buildPagesV4({ base: buildPages({ name: "도현", cls: DH.cs.ai, picks: DH.picks, data, paid: false }), frame: dhFrame, lean: DH.lean, name: "도현", paid: false, data, challenge: ch });
  assert.ok(!U[8].kind && !U[9].kind);
  // 흐림 예시도 새 모양
  const BS = data.copy.result.blur_samples;
  for (const [k, v] of Object.entries(BS.sets)) assert.ok(v["9"].includes("1일차 · 적기") && !v["9"].includes("8쪽 처방을 이번 주로"), k);
  assert.ok(BS.pages["10"].includes(CDBX.page10.cta_challenge));
});

// ── v3.11 CSO(11/25): 작심삼일 챌린지를 쏘웰라로 넘김 ──
t("v3.11 쏘웰라 넘김 묶음(swh.challenge.v1)·버튼 주소", () => {
  const CDBX = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../../data/challenge_lines.json"), "utf8"));
  const SC = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../../data/challenge_handoff.schema.json"), "utf8"));
  const base = buildPages({ name: "도현", cls: DH.cs.ai, picks: DH.picks, data, paid: true });
  const ch = { cdb: CDBX, subId: "WK-QUIT", branchKind: "상태", card2: "4_up", card3: "3_up", resultId: "R-123", userId: "U-9", branch: { code: "WK-QUIT-1", text: "너무 지쳐서…" }, createdAt: "2026-11-25T00:00:00Z" };
  const P = buildPagesV4({ base, frame: dhFrame, lean: DH.lean, C: DH.C, E: DH.E.E, name: "도현", paid: true, data, challenge: ch });
  const h = P[8].handoff;
  assert.equal(h.schema, "swh.challenge.v2"); /* v3.13: v1 → v2 */ assert.equal(h.source, "tarot"); assert.equal(h.result_id, "R-123");
  for (const k of SC.required) assert.ok(k in h, k);
  assert.deepEqual(h.plan.map((d) => d.key), SC.properties.plan.items.properties.key.enum);
  for (const d of h.plan) for (const k of SC.properties.plan.items.required) assert.ok(d[k], d.key + " " + k);
  assert.deepEqual(h.plan.map((d) => d.text), P[8].challenge.days.map((d) => d.text), "화면과 같은 계획을 넘김");
  assert.equal(h.worry.branch_code, "WK-QUIT-1"); assert.equal(h.cards.key, "3_up"); assert.equal(h.lantern_ticket, true);
  assert.deepEqual(P[9].handoff, h, "10쪽도 같은 묶음");
  assert.equal(P[8].links.cta, "/sowella/challenge?from=tarot&rid=R-123");
  assert.ok(P[9].links.cta_chat.startsWith("/sowella/chat?") && P[9].links.cta_challenge.startsWith("/sowella/challenge?") && P[9].links.lantern.startsWith("/sowella/lantern?"));
  for (const u of Object.values({ ...P[8].links, ...P[9].links })) assert.ok(!/도현|nick|worry|%EB/.test(u), "주소에 개인 정보 없음");
  assert.ok(!JSON.stringify(h).includes(DH.worry || "@@@없음@@@"), "고민 원문 없음");
  const N = buildPagesV4({ base, frame: dhFrame, lean: DH.lean, name: "도현", paid: true, data, challenge: { ...ch, resultId: null } });
  assert.equal(N[8].handoff, undefined, "resultId가 없으면 묶음 없음");
});

// ── v3.11.1: 연애를 혼자(LV)·상대 있음으로 나눔, 직장 1일차 계약 뺌, 혼자인 연애 중간 결과 6문장 ──
t("v3.11.1 연애 혼자·상대 있음 · 직장 1일차 · 중간 결과", () => {
  const rd = (f) => JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../../data/" + f), "utf8"));
  const CD = rd("challenge_lines.json"), MD = rd("mid_result_db.json");
  assert.equal(domainOf_("LV-WHEN", CD), "연애·혼자"); assert.equal(domainOf_("CR-CHANCE", CD), "연애");
  for (const v of Object.values(CD.day1["연애·혼자"])) assert.ok(!v.text.includes("그 사람"), v.text);
  assert.ok(!CD.sowella_chat["연애·혼자"].q.includes("그 사람"));
  assert.ok(!CD.day1["직장"]["여건"].text.includes("계약"));
  for (const f of Object.values(CD.families)) assert.ok(f.tie["연애·혼자"], f.name);
  for (const [k, v] of Object.entries(MD.lines.LOV_SINGLE)) for (const s of Object.values(v)) if (typeof s === "string") assert.ok(!/데이트가 즐거워도|대화하던 상대가|새로 만난 사람과 자꾸 견주/.test(s), k);
});

t("v3.12 짝 줄 = 2번 카드 44 + 활동 13 (CSO 1안)", () => {
  const CD = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../../data/challenge_lines.json"), "utf8"));
  assert.equal(Object.keys(CD.pair_v2.now).length, 44); assert.equal(Object.keys(CD.pair_v2.key).length, 15); /* v3.13: 13 → 15(전시·공연, 혼자 만들기) */
  for (const k of Object.keys(CD.families)) assert.ok(CD.pair_v2.key[k], k);
  const c = buildChallenge_({ subId: "LV-WHEN", card2: "19_rev", card3: "10_up" }, CD);
  assert.equal(c.pair, "지금은 좋은 일이 와도 마음껏 기뻐하지 못하는 흐름이라, 열쇠는 편한 사람에게 마음을 꺼내 보는 데 있어요."); /* v3.13: 활동이 갈래 뿌리로 정해짐 */
  assert.notEqual(buildChallenge_({ card2: "19_up", card3: "10_up" }, CD).pair, c.pair, "정·역이 다름");
});

t("v3.12 활동은 고민 쪽(2안) · 3번 카드가 방식 한 줄(A안)", () => {
  const CD = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../../data/challenge_lines.json"), "utf8"));
  assert.equal(Object.keys(CD.card_how.lines).length, 44);
  const a = buildChallenge_({ subId: "LV-WHEN", card2: "19_rev", card3: "10_up" }, CD);
  assert.equal(a.family, "MEET", "v3.13: LV-WHEN-1 뿌리 후보(달리기·편한 사람·모임·밥) 가운데 꽃과 닿는 것이 없음 → 세부별 목록에도 있는 첫째");
  assert.equal(a.days[1].how, CD.card_how.lines["10_up"]); assert.equal(a.days[1].how_label, "물살의 순환이 말하는 방식");
  assert.ok(a.later_how.startsWith("1주일·1달도 물살의 순환이 말한 방식"));
  assert.equal(buildChallenge_({ subId: "LV-WHEN", card3: "6_up" }, CD).days[1].how_label, "나란히 헤엄이 말하는 방식");
  assert.equal(buildChallenge_({ subId: "LV-WHEN", card3: "2_up" }, CD).days[1].how_label, "고요히 바라보기가 말하는 방식");
  assert.equal(buildChallenge_({ subId: "LV-WHEN", card3: "6_up" }, CD).family, "MEET", "목록 안의 카드 활동은 그대로");
  assert.equal(buildChallenge_({ subId: "WK-STAY", card3: "10_up" }, CD).family, "PARK", "같은 묶음(자연)");
  assert.notEqual(buildChallenge_({ subId: "LV-WHEN", card3: "10_rev" }, CD).days[1].how, a.days[1].how, "정·역 방식이 다름");
  for (const [k, l] of Object.entries({ ...CD.worry_families.by_prefix, ...CD.worry_families.by_sub })) for (const f of l) assert.ok(CD.families[f], k + " " + f);
});

t("v3.12.1 CSO 검수: 0번 정방향 방식 문장 · 나머지 승인", () => {
  const CD = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../../data/challenge_lines.json"), "utf8"));
  assert.equal(CD.card_how.lines["0_up"], "처음 가 보는 곳이나, 처음 해 보는 방법을 시도해 보면 더 좋아요.");
  for (const k of ["pair_v2", "card_how", "worry_families"]) assert.ok(CD[k].status.startsWith("CSO 승인"), k);
});

// ── v3.13 CSO(11/26 「1안!!」 · 「쏘웰라에 … 챌린지랑 테스트 결과 전체 + 일상어 고민 넘기는 것까지 꼭」) ──
t("v3.13 판정 기준 v1.23 · 갈래→뿌리→활동 · 활동 가족 15 · 넘김 v2", () => {
  const rd = (f) => JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../../data/" + f), "utf8"));
  const CD = rd("challenge_lines.json"), DR = rd("deep_read.json"), SW = rd("worry_subtopics.json");
  const all = Object.values(DR.thought.branch.by_sub).flat();
  assert.equal(Object.values(SW.subs).filter((v) => !v.general).length, 199); assert.equal(all.filter((b) => !/-GEN-/.test(b.code)).length, 1293);
  for (const k of ["SF-OFFWORK", "ML-SHARE", "ML-MONEY", "ML-INLAW", "ML-PARENTING", "PR-DRIFT"]) assert.ok(SW.subs[k] && DR.thought.by_sub[k].surface && DR.thought.branch.by_sub[k].length >= 3, k);
  for (const b of all) assert.ok(!/[()]/.test(b.show), b.code);
  assert.ok(!all.find((b) => b.code === "WK-SECURE-1").show.includes("계약"), "CSO 11/23 결정 유지");
  // 활동 가족 15 · 마스터 실천 코드
  assert.equal(Object.keys(CD.families).length, 15);
  for (const [k, f] of Object.entries(CD.families)) if (f.master) for (const s of ["day2", "week", "month"]) assert.ok(f[s].practice_id.startsWith(f.master + "-L"), k + s);
  assert.equal(CD.card_family["18"], "CULTURE"); assert.equal(CD.card_family["1"], "MAKE");
  // 갈래 → 뿌리 → 활동
  const c = buildChallenge_({ subId: "WK-QUIT", card2: "4_up", card3: "3_up" }, CD);
  assert.equal(c.picked_from, "root"); assert.equal(c.branch, "WK-QUIT-1"); assert.ok(c.days[1].practice_id);
  assert.equal(buildChallenge_({ subId: "WK-STAY", card3: "10_up" }, CD).picked_from, "worry", "뿌리가 활동에 닿지 않으면 세부별 목록");
  assert.ok(buildChallenge_({ subId: "LV-WHEN", card3: "18_up" }, CD).days[2].text.match(/‘[^’]+’(을|를) 떠올리며/), "3일차 조사");
  // 넘김 v2: 고민 원문 + 결과 전체 + 실천 코드
  const base = buildPages({ name: "도현", cls: DH.cs.ai, picks: DH.picks, data, paid: true });
  const W = "회사를 계속 다녀야 할지 모르겠어요";
  const P = buildPagesV4({ base, frame: dhFrame, lean: DH.lean, C: DH.C, E: DH.E.E, name: "도현", paid: true, data, challenge: { cdb: CD, subId: "WK-QUIT", branchKind: "상태", card1: "11_rev", card2: "4_up", card3: "3_up", resultId: "R-9", worryText: W, createdAt: "2026-11-26T00:00:00Z" } });
  const h = P[8].handoff;
  assert.equal(h.schema, "swh.challenge.v2"); assert.equal(h.worry.text, W); assert.equal(h.cards.past, "11_rev");
  assert.equal(h.result.length, 10); assert.ok(h.result[0].body && h.result[8].challenge && h.result[9].chat);
  assert.ok(h.plan[1].practice_id && h.plan[3].practice_id && h.plan[4].practice_id);
  { const J = JSON.stringify(h); const i = Math.max(J.indexOf("handoff"), J.indexOf("\"_ch\"")); assert.ok(i < 0, "자기 자신을 담지 않음: " + J.slice(Math.max(0, i - 80), i + 40)); }
  assert.equal(P[9].handoff, h); assert.ok(!("_ch" in P[8]));
  for (const u of Object.values({ ...P[8].links, ...P[9].links })) assert.ok(!u.includes("%EA") && !u.includes("회사"), "주소에는 rid만");
});

// ── v3.14 CSO(12/03): 큰 카테고리 세부 10 · 갈래 실천 묶음 25 · 뿌리 10 ──
t("v3.14 세부 → 틀 대표 세부 → 영역 큰 카테고리 · 갈래 실천 묶음", () => {
  const rd = (f) => JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../../data/" + f), "utf8"));
  const SW = rd("worry_subtopics.json"), DR = rd("deep_read.json"), CD = rd("challenge_lines.json"), RLx = rd("report_lines.json");
  const gens = Object.entries(SW.subs).filter(([, v]) => v.general);
  assert.equal(gens.length, 10);
  for (const [k, v] of gens) { assert.equal(SW.area_general[v.area], k); assert.equal(DR.thought.branch.by_sub[k].length, 3); assert.ok(DR.thought.branch.by_sub[k].every((b) => b.default && CD.root_link.branch_roots[b.code].length), k); }
  assert.equal(DR.thought.branch.by_sub["LOVE-GEN"][0].show, "외로운데 어떤 사람을 만나야 할지도 모르겠어요", "CSO 12/03 새 1번");
  for (const a of ["LOV", "CAR", "JOB", "EDU", "DIR", "LIF", "SOC", "FAM", "SELF", "FORT"]) { const r = resolveFrame({ area: a, frame_id: null, sub_id: null }, SW); assert.equal(r.frame_fix.how, "sub_from_area", a); assert.ok(SW.frames[r.frame_id], a); }
  assert.equal(resolveFrame({ area: "CAR", frame_id: "F22", sub_id: null }, SW).sub_id, "WK-STAY", "틀이 있으면 틀 대표 세부 먼저");
  assert.equal(areaVariant("LOVE-GEN", {}, RLx), "SINGLE"); assert.notEqual(areaVariant("WK-GEN", {}, RLx), "COMMON");
  // 뿌리: C 3 · A 7
  const BR = CD.root_link.branch_roots;
  assert.deepEqual(BR["EX2-AGAIN-3"], ["ROOT-01", "ROOT-51", "ROOT-50"]); assert.deepEqual(BR["FM-FAMILY-3"], ["ROOT-53"]); assert.deepEqual(BR["PR-UNFAIR-2"], ["ROOT-97"]);
  for (const c of ["EX-WAIT-2", "EX-FRESH-3", "EX-RECONTACT-3", "EX-THEYMOVED-3"]) assert.deepEqual(BR[c], ["ROOT-S07"], c);
  assert.deepEqual(BR["PR-UNFAIR-1"], ["ROOT-97"]); assert.deepEqual(BR["FM-CARE-3"], ["ROOT-84"]);
  // 갈래 실천 묶음
  assert.equal(Object.keys(CD.branch_plans.by_branch).length, 25);
  const c = buildChallenge_({ subId: "PR-UNFAIR", branchCode: "PR-UNFAIR-1", card2: "4_up", card3: "3_up" }, CD);
  assert.equal(c.picked_from, "branch_plan"); assert.ok(c.days[0].text.includes("노트") && c.days[0].text.includes("찢어"));
  assert.equal(c.days.length, 5); assert.ok(c.days.every((d) => d.text && d.proof), "칸마다 글·찍을 것");
  const p9 = challengePage9(c, CD).body; assert.ok(!p9.includes(c.days[0].text + "\n" + c.days[0].text), "같은 줄 두 번 안 나옴");
  assert.equal(buildChallenge_({ subId: "WK-QUIT", card3: "3_up" }, CD).picked_from, "root", "실천 묶음 없는 갈래는 그대로");
  assert.equal(domainOf_("LOVE-GEN", CD), "연애·혼자");
  const p431 = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../../judge-db/A2_고민틀_프롬프트_v4.31.txt"), "utf8");
  for (const k of ["WK-IMPULSE", "RL-APART", "frame_id(맞는 틀이 있으면)와 area는 꼭 채운다", "WK-QUIT-9", "ED-SCHOOL"]) assert.ok(p431.includes(k), k);
  assert.ok(!subPromptBlockFrames(["WK-STAY"], SW).includes("WK-GEN"), "큰 카테고리는 A2 후보에 안 나옴");
});

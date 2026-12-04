import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { paceTeaser, PLAN_MOVED_HEAD, conclusionFirst, tidyApply, closingFirst, tidyDirection, decide, buildCUserBlock, buildDUserBlock, buildE1UserBlock, buildE2UserBlock, buildUnpaidPages, buildPaidPages, sanitizeUnpaid, sanitizePaid, reorderSecret, areaPhraseFor } from "./v4.ts";
import { parseStoryApply } from "../tarot/assembleReport.js";
import { parseE } from "../tarot/validateV4.js";
import { runCase } from "../tarot/fixtures/runCase.mjs";
import { applyCardGist } from "./cardGist.ts";
import { applyReportLines } from "./reportLines.ts";
import { picksFromSlots, createShuffle } from "../tarot/deck.js";
import { parseFrame, parseC } from "../tarot/validateV4.js";
import { screenText, mergeSafety } from "../tarot/safety.js";

const data = JSON.parse(fs.readFileSync(new URL("../../data/tarot_data.json", import.meta.url), "utf8"));
const FX = new URL("../tarot/fixtures/도현/", import.meta.url);
const readJ = (f: string) => JSON.parse(fs.readFileSync(new URL(f, FX), "utf8"));
const cs = readJ("case.json");
const sh = createShuffle(data);
cs.picks.forEach((p: { id: string; reversed: boolean }) => (sh.reversed[p.id] = p.reversed));
const picks = picksFromSlots(sh, cs.picks.map((p: { id: string }) => sh.order.indexOf(p.id)), data);
const { frame } = parseFrame(readJ("A2_out.json"));
const safety = mergeSafety(screenText(cs.worry, data.safety_keywords), cs.ai);

test("도현님(이직 결정형): 방향이 '현재 회사에 남기'로 계산된다", () => {
  const d = decide({ frame, cls: cs.ai, picks, name: cs.name });
  assert.equal(d.decision, true);
  assert.equal(d.lean?.option, "현재 회사에 남기");
  assert.equal(d.lean?.side, "stay");
});

test("고민 틀이 없으면 비결정형", () => {
  assert.deepEqual(decide({ frame: null, cls: cs.ai, picks, name: cs.name }), { decision: false, lean: null, review_log: null, lowered: false });
});

test("v4.1: 고민 틀 v4.6(options_ranked·mode)도 같은 방향, 폭력 확인이면 방향을 끈다", () => {
  const f46 = parseFrame(readJ("A2_out_v46.json")).frame;
  const d = decide({ frame: f46, cls: cs.ai, picks, name: cs.name });
  assert.equal(d.decision, true);
  assert.equal(d.lean?.side, "stay");
  assert.equal(d.lean?.mode, "axis");
  assert.equal(decide({ frame: f46, cls: cs.ai, picks, name: cs.name, safety: { violence: true } }).decision, false);
});

test("v4.1 두 번째 의견: 비슷한 정답들의 표가 다르고 비율 ≥ 0.6이면 강도만 한 단계 낮추고 검수 기록을 남긴다", () => {
  const base = decide({ frame, cls: cs.ai, picks, name: cs.name });
  const same = decide({ frame, cls: cs.ai, picks, name: cs.name, vote: { table: frame.table, share: 1, top_score: 0.5 } });
  assert.equal(same.lean?.strength, base.lean?.strength);
  assert.equal(same.review_log, null);
  const other = decide({ frame, cls: cs.ai, picks, name: cs.name, vote: { table: "start", share: 0.8, top_score: 0.5 } });
  assert.equal(other.lean?.side, base.lean?.side); // 쪽·선택지는 그대로
  assert.equal(other.lean?.option, base.lean?.option);
  const LOWER: Record<string, string> = { strong: "clear", clear: "slight", slight: "slight" };
  assert.equal(other.lean?.strength, LOWER[base.lean!.strength]);
  assert.equal(other.review_log?.sim_table, "start");
  // 비율이 낮으면 강도는 그대로, 기록만
  const weak = decide({ frame, cls: cs.ai, picks, name: cs.name, vote: { table: "start", share: 0.4, top_score: 0.5 } });
  assert.equal(weak.lean?.strength, base.lean?.strength);
  assert.equal(weak.lowered, false);
  assert.equal(weak.review_log?.below_min_share, true);
});

test("v4.1 주의(watch): 결제 전 응답에도 마지막 쪽 109 안내 한 줄(fineprint)이 실린다", () => {
  const watch = { level: "watch" as const, violence: false, fear: false };
  const { lean } = decide({ frame, cls: cs.ai, picks, name: cs.name });
  const pages = sanitizeUnpaid(buildUnpaidPages({ name: cs.name, cls: cs.ai, picks, safety: watch, worryText: cs.worry, frame, lean, C: null }));
  const last = pages[pages.length - 1];
  assert.match(String(last.fineprint), /109/);
  assert.equal(pages.filter((p) => p.fineprint).length, 1);
  const none = sanitizeUnpaid(buildUnpaidPages({ name: cs.name, cls: cs.ai, picks, safety, worryText: cs.worry, frame, lean, C: null }));
  assert.equal(none.some((p) => p.fineprint), false);
});

test("C 입력에 고민 틀과 방향이 들어가고, 미작성이면 null", () => {
  const { lean } = decide({ frame, cls: cs.ai, picks, name: cs.name });
  const block = buildCUserBlock({ name: cs.name, worryText: cs.worry, cls: cs.ai, picks, frame, lean })!;
  assert.match(block, /worry_frame=\{/);
  assert.match(block, /direction_lean=\{"decision":true,"side":"stay","option":"현재 회사에 남기"/);
  assert.ok(block.trim().endsWith("</user_data>"));
  assert.equal(buildCUserBlock({ name: cs.name, worryText: null, cls: null, picks, frame: null, lean: null }), null);
});

test("결제 전 응답에는 결론과 유료 본문이 없다", () => {
  const { decision, lean } = decide({ frame, cls: cs.ai, picks, name: cs.name });
  const C = parseC(readJ("C_out.json"), { decision, strength: lean?.strength, frame, lean, violence: safety.violence });
  const raw = buildUnpaidPages({ name: cs.name, cls: cs.ai, picks, safety, worryText: cs.worry, frame, lean, C });
  assert.equal(raw.length, 10);
  const out = sanitizeUnpaid(raw);
  // 세 번째 카드 시크릿(owner 2026-11-02): 결제 전 응답 어디에도(블러 예시 포함) 세 번째 카드 이름이 없다
  const all = JSON.stringify(out);
  for (const leak of [picks[2].card.name, picks[2].card.image.file, picks[2].card.id, picks[2].card.character])
    assert.ok(!all.includes(leak), `세 번째 카드 정보(${leak})가 결제 전에 새면 안 됨`);
  assert.equal(out[0].card.name, picks[0].card.name, "1쪽 = 첫 번째 카드");
  assert.match(String(out[0].intro), new RegExp(`^${cs.name}님의 타로 결과를 알려드리겠습니다`));
  assert.equal(out[1].card.name, picks[1].card.name, "2쪽 = 두 번째 카드");
  // v2.3.2: 3쪽 제목(h1)이 '…님의 고민 풀어보기' — 본문 소제목은 겹쳐 쓰지 않는다
  assert.match(String(out[2].title), /님의 고민 풀어보기$/);
  assert.ok(!String(out[2].body).includes("### "));
  assert.ok(out[3].secret && !("card" in out[3]) && out[3].body === null, "4쪽 = 세 번째 카드 뒷면(결제 전)");
  // blur = 고정 예시(민준님 예시를 이 사람 이름·카드 이름으로 바꾼 것, 2026-10-30)라 검사에서 뺀다 — 이 사람의 결론·본문이 새는지만 본다.
  const text = JSON.stringify(out.map(({ blur: _b, ...rest }: { blur?: unknown }) => rest));
  // v2.3.2(2026-11-05): 5쪽 블러 예시는 이름·카드 이름이 없는 가상 예시(data blur_samples.locked5.text)
  assert.ok(String(out[4].blur).length > 20 && !String(out[4].blur).includes("민준") && !String(out[4].blur).includes("[object"), "5쪽 블러 예시");
  assert.ok(!("free" in out[4]) && out[4].teaser, "5쪽은 결제 전 잠금(세 장을 다 보고 쓴 무료 글은 안 보냄)");
  assert.ok(!("locked" in out[4]) && !("combo" in out[4]) && !("map" in out[4]));
  assert.ok(!text.includes("세 장을 합치면"), "결론 문장이 새면 안 됨");
  assert.ok(!text.includes("C_out") && !text.includes("[[읽기 지도"), "읽기 지도(점수)는 결제 전에 안 보냄");
  for (const p of out.slice(3)) assert.equal(p.body, null);
});

test("v2.3.6 결제 전 흐림 예시는 고민 영역별 세트(연애 단계·영역), 세트 없으면 기본", () => {
  const BS = data.copy.result.blur_samples as { sets: Record<string, Record<string, string>> };
  type Args = Parameters<typeof buildUnpaidPages>[0];
  const run = (f: Args["frame"], c: Args["cls"]) => sanitizeUnpaid(buildUnpaidPages({ name: cs.name, cls: c, picks, safety, worryText: cs.worry, frame: f, lean: null, C: null }));
  const love = run({ ...frame, area: "LOV", love_status: "dating" } as Args["frame"], cs.ai);
  assert.equal(love[4].blur, BS.sets.LOV_DATING["5"]);
  assert.equal(love[5].blur, BS.sets.LOV_DATING["6"]);
  assert.equal(love[8].blur, BS.sets.LOV_DATING["9"]);
  const gen = run(null, null);
  assert.equal(gen[4].blur, BS.sets.GEN["5"], "분류 없음 = GEN");
});

test("고민 미작성(분류·틀·C 없음)도 10쪽이 끊기지 않는다", () => {
  const out = sanitizeUnpaid(buildUnpaidPages({ name: "지수", cls: null, picks, safety: { level: "none", violence: false, fear: false }, worryText: "", frame: null, lean: null, C: null }));
  assert.equal(out.length, 10);
  assert.ok(out[0].body && out[2].body && out[4].teaser);
  for (const leak of [picks[2].card.name, picks[2].card.image.file, picks[2].card.id]) assert.ok(!JSON.stringify(out).includes(leak));
});


// ---------- 결제 후(D·E) ----------
test("결제 후 10쪽 = 패키지 예시 흐름(runCase)과 같은 결과 — 도현님 D·E 출력으로", () => {
  const tables = JSON.parse(fs.readFileSync(new URL("../../data/decision_tables.json", import.meta.url), "utf8"));
  const ref = runCase(fileURLToPath(new URL(".", FX)), data, tables);
  const { lean } = decide({ frame, cls: cs.ai, picks, name: cs.name });
  const C = parseC(readJ("C_out.json"), { decision: true, strength: lean?.strength ?? null, frame, lean, violence: safety.violence });
  const sa = parseStoryApply(readJ("D_out.json"), { violence: safety.violence });
  const E = parseE(readJ("E_out.json"), { lean, frame, violence: safety.violence }).E;
  const P = buildPaidPages({ name: cs.name, cls: cs.ai, picks, safety, worryText: cs.worry, frame, lean, C, sa, E });
  assert.equal(P.length, 10); // v4.2: 패키지가 처음부터 10쪽
  // 패키지 흐름 + 우리가 5쪽 첫 줄 뒤에 붙이는 종합 한 문장(owner 2026-10-27) — 그 밖은 그대로
  // + 문장 DB(v2.3.15~17, 2026-11-14) — 5쪽 머리 문장·카드별 한 줄·7쪽 조건문 등(lib/tarot-glue/reportLines.ts)
  const ordered = reorderSecret(applyCardGist(ref.paid, lean, "세 장을 종합하면 이렇습니다", { hideSummary: false }), { paid: true, name: cs.name, cls: cs.ai, frame, lean, picks });
  const seed = picks.reduce((n: number, p: { card: { no: number }; reversed: boolean }) => n + p.card.no * 7 + (p.reversed ? 3 : 0), 0);
  const refPaid = applyReportLines(ordered, { paid: true, frame, lean, picks, cls: cs.ai, safety, worryText: cs.worry, tables, seed });
  assert.equal(P[3].card.name, picks[2].card.name, "결제 후 4쪽 = 세 번째 카드 앞면");
  assert.match(String(P[4].body), /카드 내용을 종합하면 .+ 모양입니다\./);
  // 9·10쪽은 작심삼일 챌린지·쏘웰라 대화 화면으로 바뀜(owner 2026-11-26) — 1~8쪽만 패키지 흐름과 견줌
  assert.deepEqual(P.slice(0, 8).map((p: { body?: string }) => p.body), refPaid.slice(0, 8).map((p: { body?: string }) => p.body));
  assert.ok(P[8].challenge && P[9].chat);
  // 응답에는 본문이 실리고(결론 포함) 내부 칸(combo·map·locked)은 빠진다
  const out = sanitizePaid(P);
  assert.ok(out[4].body && /세 장을 합치면 ‘현재 회사에 남기’ 쪽/.test(String(out[4].body)));
  for (const p of out) for (const k of ["combo", "map", "locked"]) assert.equal(k in p, false);
});

test("D·E가 없거나 탈락해도(대체 경로) 결제 후 10쪽이 모두 본문을 가진다", () => {
  const P = sanitizePaid(buildPaidPages({ name: cs.name, cls: cs.ai, picks, safety, worryText: cs.worry, frame, lean: null, C: null, sa: null, E: null }));
  assert.equal(P.length, 10);
  for (const p of P) assert.ok(p.body, `${p.page}쪽 본문 있음`);
});

test("D 입력: 안전 칸·고민 틀·방향·카드별 이유 / E1·E2 입력(E2는 db_today) / 미작성이면 null", () => {
  const { lean } = decide({ frame, cls: cs.ai, picks, name: cs.name });
  const d = buildDUserBlock({ name: cs.name, worryText: cs.worry, cls: cs.ai, picks, frame, lean, safety })!;
  assert.match(d, /crisis_level=/);
  assert.match(d, /violence_flag=false/);
  assert.match(d, /worry_frame=\{/);
  assert.match(d, /"option":"현재 회사에 남기"/);
  assert.match(d, /card_reasons=\["지나온 길: .+쪽을 가리켜요\."/);
  const e1 = buildE1UserBlock({ name: cs.name, worryText: cs.worry, cls: cs.ai, picks, frame, lean })!;
  assert.match(e1, /direction_lean=\{/);
  assert.match(e1, /card_reasons=/);
  assert.doesNotMatch(e1, /already_shown|db_today/);
  const e2 = buildE2UserBlock({ name: cs.name, worryText: cs.worry, cls: cs.ai, picks, frame, lean })!;
  assert.match(e2, /db_today=\{"title":"[^"]+","how":"[^"]+"\}/);
  assert.equal(buildDUserBlock({ name: cs.name, worryText: null, cls: cs.ai, picks, frame, lean, safety }), null);
  assert.equal(buildE1UserBlock({ name: cs.name, worryText: "", cls: cs.ai, picks, frame, lean }), null);
  assert.equal(buildE2UserBlock({ name: cs.name, worryText: "", cls: cs.ai, picks, frame, lean }), null);
});

test("7쪽 예고는 풀리는 속도에 따라 바뀌고, 방향(선택지 이름)은 드러내지 않는다", () => {
  assert.equal(paceTeaser("near"), "카드는 앞으로 이 고민이 해결된다고 말해요, 이유는 다음과 같아요");
  assert.equal(paceTeaser("step"), "카드는 앞으로 충분히 승산이 있다고 말해요, 이유는 다음과 같아요");
  assert.equal(paceTeaser("slow"), "카드는 앞으로 시간은 걸려도 가능하다고 말해요, 이유는 다음과 같아요");
  const { lean } = decide({ frame, cls: cs.ai, picks, name: cs.name });
  const P = sanitizeUnpaid(buildUnpaidPages({ name: cs.name, cls: cs.ai, picks, safety, worryText: cs.worry, frame, lean, C: null }));
  const t7 = String(P[6].teaser);
  assert.match(t7, /^카드는 앞으로 .+고 말해요, 이유는 다음과 같아요$/);
  assert.doesNotMatch(t7, /현재 회사에 남기|이직 제안 수락/);
});

test("화면으로 보내는 글에서 선택지 표시 '(암시)'를 뗀다", () => {
  const pages = [{ page: 9, title: "변화를 위해 지금 할 수 있는 것", body: "소송을 하지 않는 것 (암시)보다 회사에 소송을 하는 것 쪽을 가리켜요." }];
  assert.equal(sanitizePaid(pages)[0].body, "소송을 하지 않는 것보다 회사에 소송을 하는 것 쪽을 가리켜요.");
  const un = sanitizeUnpaid([{ page: 1, title: "t", body: "선택지: 이직하기 / 남기 (암시)" }]);
  assert.equal(un[0].body, "선택지: 이직하기 / 남기");
});

test("결과는 10쪽(옛 8쪽 없음), 8 처방 · 9 실천 · 10 쏘웰라(v4.2 · owner 2026-10-22)", () => {
  const { lean } = decide({ frame, cls: cs.ai, picks, name: cs.name });
  const paid = sanitizePaid(buildPaidPages({ name: cs.name, cls: cs.ai, picks, safety, worryText: cs.worry, frame, lean, C: null, sa: null, E: readJ("E_out.json") }), { other: lean?.other });
  assert.deepEqual(paid.map((p) => p.page), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.ok(!paid.some((p) => p.title === "앞으로 이렇게 바뀔 거예요"));
  assert.equal(paid[7].title, "변화를 위해 지금 할 수 있는 것");
  assert.ok(!String(paid[7].body).includes("이런 변화가 보일 거예요"), "변화 문장은 없앰");
  // 2026-11-26 owner: 9쪽 = 작심삼일 챌린지(이번 주 실천 카드를 가져감), 10쪽 = 쏘웰라 대화 화면
  assert.equal(paid[8].title, "작심삼일 챌린지");
  const c = paid[8].challenge as { days: { key: string }[] };
  assert.deepEqual(c.days.map((d) => d.key), ["day1", "day2", "day3", "week", "month"]);
  assert.ok(!String(paid[8].body).includes("• 오늘"), "옛 실천 카드 없음");
  assert.equal(paid[9].title, "쏘웰라와 이어서 이야기하기");
  const chat = paid[9].chat as { from: string; text: string }[];
  assert.deepEqual(chat.map((m) => m.from), ["sowella", "user"]);
  assert.ok((paid[9].lantern as { line: string }).line.includes("풍등"));
  assert.ok(String(paid[9].body).includes("[쏘웰라 3일 무료로 시작하기]"));
  const unpaid = sanitizeUnpaid(buildUnpaidPages({ name: cs.name, cls: cs.ai, picks, safety, worryText: cs.worry, frame, lean, C: null }));
  assert.equal(unpaid.length, 10);
});

test("5쪽 결론 줄은 '세 장을 종합하면' 위로, 6쪽 장면 문단은 owner 문장 규칙대로", () => {
  const p5 = "## h\n\nlead\n\n세 장을 종합하면 이렇습니다\n◦ a\n\n**세 장을 합치면 ‘소송’ 쪽이 조금 더 커요.**\n\n**story head**";
  assert.equal(conclusionFirst(p5), "## h\n\nlead\n\n**세 장을 합치면 ‘소송’ 쪽이 조금 더 커요.**\n\n세 장을 종합하면 이렇습니다\n◦ a\n\n**story head**");
  const p6 = "예를 들어 회사에 소송을 하는 것을 검토하면서 자료를 확인하는 장면이 열립니다. 카드의 앞으로의 열쇠는 나를 소진시키지 않는 조건을 갖추는 데 있고, 그 조건을 확인한 뒤에는 소송을 하지 않는 것보다 회사에 소송을 하는 것 쪽을 가리켜요.";
  assert.equal(tidyApply(p6, "소송을 하지 않는 것 (암시)"), "카드를 종합하면 회사에 소송을 하는 것을 검토하면서 자료를 확인하는 장면이 그려집니다. 세 번째 카드는 제일 먼저 나를 소진시키지 않는 조건을 갖추는 데 있고, 그 조건을 확인한 뒤에는 회사에 소송을 하는 방향을 가리켜요.");
  assert.equal(closingFirst("lead\n\n• 오늘: x\n\n**이 실천은 정답이 아니라 실험이에요.** 해 보면서 쏘웰라와 이야기해요."), "**이 실천은 정답이 아니라 실험이에요.**\n\nlead\n\n• 오늘: x\n\n해 보면서 쏘웰라와 이야기해요.");
});

test("7쪽 다듬기: 자리 이름 + 카드 이름 → 'N 번째 카드인 ‘이름’', 조금 더 앞에 '다만'", () => {
  const name = data.cards[0].name;
  assert.equal(tidyDirection(`앞으로의 열쇠인 ${name}은 뜻입니다.`), `세 번째 카드인 ‘${name}’은 뜻입니다.`);
  assert.equal(tidyDirection(`지나온 길 ‘${name}’이 보여 줘요.`), `첫 번째 카드인 ‘${name}’이 보여 줘요.`);
  assert.equal(tidyDirection("**세 장은 ‘회사에 소송을 하는 것’ 쪽입니다.** 조금 더 신중히 준비해야 해요."), "**세 장은 ‘회사에 소송을 하는 것’ 쪽입니다.** 다만 조금 더 신중히 준비해야 해요.");
  assert.equal(tidyDirection("가장 큰 근거는 앞으로의 열쇠입니다."), "가장 큰 근거는 앞으로의 열쇠입니다.");
});

test("7쪽 '이번 주에 이것부터' 계획은 9쪽 작심삼일 챌린지가 가져간다 — 7쪽에서도 빠지고 9쪽에도 없음(owner 2026-11-26)", () => {
  const { lean } = decide({ frame, cls: cs.ai, picks, name: cs.name });
  const P = sanitizePaid(buildPaidPages({ name: cs.name, cls: cs.ai, picks, safety, worryText: cs.worry, frame, lean, C: null, sa: null, E: readJ("E_out.json") }));
  assert.ok(!/이번 주에 이것부터/.test(String(P[6].body)), "7쪽에 계획 없음");
  assert.ok(!String(P[8].body).includes(PLAN_MOVED_HEAD), "9쪽(챌린지)에도 없음");
});

test("v4.2 재회 예시(E1+E2): 7쪽 맨 위 흐름, 계획은 9쪽 맨 위로, 9쪽 '오늘'은 DB 실천", () => {
  const FX2 = new URL("../tarot/fixtures/05-재회/", import.meta.url);
  const tables = JSON.parse(fs.readFileSync(new URL("../../data/decision_tables.json", import.meta.url), "utf8"));
  const ref = runCase(fileURLToPath(FX2), data, tables);
  const out = sanitizePaid(ref.paid, { other: ref.lean?.other });
  assert.equal(out.length, 10);
  assert.ok(String(out[6].body).startsWith("**"), "7쪽은 흐름(굵은 줄)부터");
  assert.ok(!/이번 주에 이것부터/.test(String(out[6].body)));
  const p9 = String(out[8].body);
  assert.ok(p9.indexOf(PLAN_MOVED_HEAD) >= 0 && p9.indexOf(PLAN_MOVED_HEAD) < p9.indexOf("• 오늘"));
  assert.ok(p9.includes("• 오늘: 버거운 정도 점수 매기기"), "오늘 = DB(앞으로의 열쇠 카드)");
  assert.ok(String(out[7].body).startsWith("▸ "), "8쪽은 처방부터(머리말 없음)");
});

// ════════ v2.3.4(v4.3) 연결 — 2026-11-05 ════════
import { prepareFrame, answerFirstFor, withAnswerFirst } from "./v4.ts";

test("v4.3 예측 질문(취업 합격, 선택지 미기재): 3쪽 예고·4쪽 원문 질문·7쪽 답 먼저(실제 달)", () => {
  const raw = { ...frame, table: "start", decision_source: "implicit", options_ranked: ["지원하기", "지원하지 않기"], want: "when", area: "JOB", stage: "before", core_question: "올해 안에 취업할 수 있을까요?", deadline: null, money: false };
  const f = prepareFrame(raw, cs.ai);
  assert.ok(f.forecast, "예측 선택지로 바뀜");
  const d = decide({ frame: f, cls: cs.ai, picks, name: cs.name });
  const U = sanitizeUnpaid(buildUnpaidPages({ name: cs.name, cls: cs.ai, picks, safety, worryText: cs.worry, frame: f, lean: d.lean, C: null }));
  assert.ok(!/될 흐름|어려운 흐름|결과에 닿는 흐름|늦어지는 흐름/.test(String(U[2].body).split("**지금까지")[0] ?? ""), "예측형 선택지는 3쪽에 보이지 않음");
  assert.ok(U[3].teaser.includes("‘올해 안에 취업할 수 있을까요?’"), U[3].teaser);
  const now = new Date("2026-11-06T10:00:00+09:00");
  const af = answerFirstFor({ frame: f, lean: d.lean, picks, now });
  assert.ok(af && af.kind === "timing" && /\d+월/.test(af.text) && !af.text.includes("{when}"), af?.text);
  const P = sanitizePaid(buildPaidPages({ name: cs.name, cls: cs.ai, picks, safety, worryText: cs.worry, frame: f, lean: d.lean, C: null, sa: null, E: null, now }));
  assert.ok(String(P[6].body).startsWith(`**${af.text}**`), String(P[6].body).slice(0, 120));
  // 결제 전에는 답 먼저가 어디에도 없다
  assert.ok(!JSON.stringify(U).includes(af.text));
  const e1 = buildE1UserBlock({ name: cs.name, worryText: cs.worry, cls: cs.ai, picks, frame: f, lean: d.lean, now });
  assert.ok(e1 && e1.includes(`answer_first=${JSON.stringify(af.text)}`));
});

test("v4.3 돈 고민이면 답 먼저 아래 ※ 보장하지 않는다는 한 줄 · 예전 결과(새 칸 없음)는 그대로", () => {
  const pages = [{ page: 7, body: "**세 장은 ‘남기’ 쪽이에요.**\n◦ 선택지\n본문" }];
  const out = withAnswerFirst(pages, { kind: "forecast", text: "카드로 보면 원하는 결과에 닿는 흐름이에요." }, { money: true });
  assert.ok(out[0].body.startsWith("**카드로 보면") && out[0].body.split("\n")[1].startsWith("※ ") && !out[0].body.includes("세 장은 ‘남기’"));
  assert.deepEqual(prepareFrame(frame, cs.ai)?.options_ranked ?? prepareFrame(frame, cs.ai)?.options, frame.options_ranked ?? frame.options);
  assert.equal(answerFirstFor({ frame: null, lean: null, picks, now: new Date() }), null);
});

// v2.3.7~2.3.9: 세부 고민(sub_id) — 빈 칸 기본값, 3쪽 고민 읽기 문장의 영역 이름 순서(세부 → 묶음 → 영역)
test("세부 고민 기본값·3쪽 영역 이름", () => {
  const f = prepareFrame({ table: null, decision_source: "none", worry_type: "situation", options_ranked: [], core_question: "결혼해도 될까요?", sub_id: "MR-REAL", area: null }, null);
  assert.equal(f.sub_id, "MR-REAL");
  assert.equal(f.area, "LOV");
  const sub = areaPhraseFor(f, null, {});
  assert.ok(sub && sub.length > 0, "세부 고민 이름이 먼저");
  // 없는 id는 지우고, 묶음 이름 → 영역 이름 순서
  // v3.14(CSO 12/03): 세부·틀을 못 찾아도 영역이 있으면 그 영역의 큰 카테고리 세부(LOVE-GEN)로 채운다
  const gen = prepareFrame({ table: null, decision_source: "none", worry_type: "situation", options_ranked: [], core_question: "이직할까요?", sub_id: "ZZ-NOPE", area: "LOV" }, null);
  assert.equal(gen.sub_id, "LOVE-GEN");
  assert.equal(gen.frame_fix?.how, "sub_from_area");
  // 영역도 없으면 예전처럼 비운다(묶음 이름 → 영역 이름 순서는 그대로)
  const g = prepareFrame({ table: null, decision_source: "none", worry_type: "situation", options_ranked: [], core_question: "이직할까요?", sub_id: "ZZ-NOPE", area: null }, null);
  assert.equal(g.sub_id, null);
  assert.equal(areaPhraseFor({ ...g, area: "LOV" }, "LOV_MARRY", { LOV_MARRY: "결혼을 앞둔 연애 고민", LOV: "x" }), "결혼을 앞둔 연애 고민");
  assert.equal(areaPhraseFor({ ...g, area: "LOV" }, null, { LOV: "연애 이름" }), "연애 이름");
  // 세부 고민의 영역이 고민 틀 영역과 어긋나면 세부 이름은 쓰지 않는다
  assert.equal(areaPhraseFor({ sub_id: "MR-REAL", area: "CAR" }, null, { CAR: "직장 이름" }), "직장 이름");
});

test("고민을 썼는데 분류(A)가 실패하면 3쪽은 '들려준 이야기' 문장(미작성용 문장 아님) — 2026-11-15", () => {
  const p3 = (cls: unknown, worryText: string) => String(buildUnpaidPages({ name: cs.name, cls: cls as never, picks, safety, worryText, frame: null, lean: null, C: null }).find((p: { page: number }) => p.page === 3)?.body ?? "");
  const wrote = p3(null, cs.worry);
  assert.ok(wrote.includes("들려준 이야기를") && !wrote.includes("마음속으로 떠올린"));
  assert.ok(p3(null, "").includes("마음속으로 떠올린"), "고민을 안 썼으면 예전 문장");
});

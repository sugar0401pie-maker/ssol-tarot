// 2027 신년 테마 AI 확인(owner 2026-12-04 허락 "둘 다 해주쇼", 약 100~200원): 실제 고민(익명판) N건으로
// C·D·E1·E2를 신년 안내(NEWYEAR_PROMPT_ADDENDUM)를 붙여 부르고, 검증기 통과·옛 자리 이름·금지어·2027 언급 횟수를 센다.
// 고민 글은 출력하지 않는다. 실행: NODE_USE_ENV_PROXY=1 node --conditions=react-server scripts/eval_newyear.mjs 8
import fs from "node:fs";
import { C_SYSTEM, D_SYSTEM, E1_SYSTEM, E2_SYSTEM } from "../lib/server/prompts.ts";
import { NEWYEAR_PROMPT_ADDENDUM, themeText } from "../lib/theme/newYear.ts";
import { buildCUserBlock, buildDUserBlock, buildE1UserBlock, buildE2UserBlock, prepareFrame, decide } from "../lib/tarot-glue/v4.ts";
import { challengeFor } from "../lib/tarot-glue/challenge.ts";
import { parseC, parseE } from "../lib/tarot/validateV4.js";
import { parseStoryApply } from "../lib/tarot/assembleReport.js";
import { storyApplyReasons, scrubReason, retryNote, worryWordNote } from "../lib/tarot-glue/failReasons.ts";
import { latinMask, maskRaw } from "../lib/tarot-glue/worryWords.ts";
const TRIES = Number(process.env.TRIES || 1); // 3이면 운영처럼 다시 쓰기(이유 알려 주기)까지
import data from "../data/tarot_data.json" with { type: "json" };

const N = Number(process.argv[2] || 8), MODEL = process.env.TAROT_AI_MODEL || "gpt-5.6-luna";
const BASE = process.env.NO_ADDENDUM === "1"; // 1이면 신년 안내 없이(비교용)
const add = (s) => BASE ? s : `${s}\n\n${NEWYEAR_PROMPT_ADDENDUM}`;
const rows = fs.readFileSync(new URL("../judge-db/data/frame_gold_v2.18.jsonl", import.meta.url), "utf8").trim().split("\n").map(JSON.parse)
  .filter((r) => /^R/.test(r.id) && r.sub_id && (r.ranked || []).length >= 2 && (r.tables || []).length && [...r.text].length >= 30);
let seed = 27; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const test = rows.map((r) => [rnd(), r]).sort((a, b) => a[0] - b[0]).slice(0, N).map((x) => x[1]);
const POS = ["now", "hold", "step"];
let tokIn = 0, tokOut = 0;
async function call(system, user, label) {
  const res = await fetch("https://api.openai.com/v1/responses", {
    method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: JSON.stringify({ model: MODEL, input: [{ role: "system", content: system }, { role: "user", content: user }], max_output_tokens: 6000, ...(label === "C" ? { reasoning: { effort: "low" } } : {}), store: false }),
    signal: AbortSignal.timeout(60000),
  });
  const j = await res.json(); if (!res.ok) throw new Error(`${label} ${res.status} ${j?.error?.code ?? ""}`);
  tokIn += j.usage?.input_tokens ?? 0; tokOut += j.usage?.output_tokens ?? 0;
  return (j.output ?? []).flatMap((o) => o.content ?? []).filter((c) => c.type === "output_text").map((c) => c.text).join("");
}
const tally = { C: [0, 0], D: [0, 0], E1: [0, 0], E2: [0, 0] }, old = { 지나온길: 0, 앞으로의열쇠: 0, 앞으로6개월: 0 }, bad = { 운세: 0, 예언: 0, 운명: 0, 반드시: 0 };
const reasons = {}; const firstPass = { C: 0, D: 0, E1: 0, E2: 0 }; const tries = {}; const firstWhy = [];
let y2027 = 0, y2026 = 0, newyear = 0; const samples = [];
for (const r of test) {
  const dom = ["CAR", "DIR", "LOV", "FAM", "SOC", "LIF"].includes(r.domain) ? r.domain : "LIF";
  const cls = { domain: dom, emotions: ["ANX"], need: "REST" };
  const cards = [...data.cards].sort(() => rnd() - 0.5).slice(0, 3);
  const picks = cards.map((card, i) => ({ card, reversed: rnd() < 0.5, position: POS[i], positionName: data.positions.find((p) => p.code === POS[i]).name }));
  const frame = prepareFrame({ area: r.area, sub_id: r.sub_id, table: r.tables[0], tables: r.tables, mode: r.mode, options_ranked: r.ranked, want: r.want, confidence: r.sub_conf || "high", love_status: r.love_status, stage: r.stage }, cls, "ko", { level: "none", violence: false });
  const { decision, lean } = decide({ frame, cls, picks, name: "테스트", safety: { violence: false }, locale: "ko" });
  const args = { name: "테스트", worryText: r.text, cls, picks, frame, lean, locale: "ko", now: new Date("2026-12-20T12:00:00+09:00") };
  const ch = challengeFor({ frame, picks, safety: { level: "none", violence: false }, worryText: r.text });
  // 서비스와 같게: 고민 글의 영어 낱말은 검사 때만 가리고, 고민 글의 금지어는 D 첫 답부터 알린다(session.ts)
  const lm = latinMask(r.text), mk = (raw) => maskRaw(raw, lm), mf = lm.maskDeep(frame), ml = lm.maskDeep(lean), mw = lm.mask(r.text);
  const jobs = [
    ["C", add(C_SYSTEM), buildCUserBlock(args), (raw) => { const x = parseC(mk(raw), { decision, strength: lean?.strength ?? null, frame: mf, lean: ml, violence: false }); return [Boolean(x?.links), x?.errors ?? []]; }],
    ["D", add(D_SYSTEM), buildDUserBlock({ ...args, safety: { level: "none", violence: false } }), (raw) => { const x = parseStoryApply(mk(raw), { violence: false }); return [Boolean(x.story && x.apply), storyApplyReasons(mk(raw))]; }],
    ["E1", add(E1_SYSTEM), buildE1UserBlock(args), (raw) => { const x = parseE(mk(raw), { lean: ml, frame: mf, violence: false, part: "E1", worryText: mw }); return [Boolean(x.E), x.errors]; }],
    ["E2", add(E2_SYSTEM), buildE2UserBlock({ ...args, challenge: ch }), (raw) => { const x = parseE(mk(raw), { lean: ml, frame: mf, violence: false, part: "E2", worryText: mw, challenge: true }); return [Boolean(x.E), x.errors]; }],
  ];
  const outs = await Promise.all(jobs.map(async ([label, sys, user, ok]) => {
    if (!user) return [label, "", false, ["입력 없음"]];
    const wordNote = label === "D" ? worryWordNote(r.text) : "";
    let note = wordNote, raw = "", pass = false, why = [], first = null;
    for (let i = 0; i < (label === "C" ? 1 : TRIES); i++) {
      try { raw = await call(sys, user + note, label); [pass, why] = ok(raw); } catch (e) { pass = false; why = [`호출 실패 ${e.message}`]; }
      if (first === null) { first = pass; firstWhy.push(...(pass ? [] : why.map((w) => `${label}: ${scrubReason(String(w))}`))); }
      if (pass) break;
      note = wordNote + retryNote(why);
    }
    if (first) firstPass[label]++; tries[label] = (tries[label] || 0) + 1;
    return [label, raw, pass, pass ? [] : why];
  }));
  for (const [label, raw, ok, why] of outs) {
    tally[label][ok ? 0 : 1]++;
    if (!ok) for (const w of why) { const k = `${label}: ${scrubReason(String(w)).replace(/\d+자/g, "N자").replace(/\d+문장/g, "N문장")}`; reasons[k] = (reasons[k] || 0) + 1; }
    old.지나온길 += (raw.match(/지나온 길/g) || []).length; old.앞으로의열쇠 += (raw.match(/앞으로의 열쇠/g) || []).length; old.앞으로6개월 += (raw.match(/앞으로 (약 )?6개월/g) || []).length;
    for (const w of Object.keys(bad)) bad[w] += (raw.match(new RegExp(w, "g")) || []).length;
    y2027 += (raw.match(/2027/g) || []).length; y2026 += (raw.match(/2026/g) || []).length; newyear += (raw.match(/새해/g) || []).length;
    for (const m of raw.match(/[^."{}\\n]{0,40}(2027|새해)[^."{}\\n]{0,40}/g) || []) if (samples.length < 12) samples.push(`${label}: ${themeText(m).trim()}`);
  }
  console.log(r.id, outs.map(([l, , ok, why]) => `${l}:${ok ? "통과" : "탈락(" + why.map((w) => scrubReason(String(w))).join(" / ") + ")"}`).join(" "));
}
console.log("\n첫 답 통과:", JSON.stringify(firstPass), "/ 칸마다", N, "건");
console.log(`최종(다시 쓰기 ${TRIES}번까지) 통과/탈락:`, JSON.stringify(tally));
console.log("첫 답 탈락 이유:\n  " + firstWhy.join("\n  "));
console.log("탈락 이유(규칙별 횟수):\n" + Object.entries(reasons).sort((a, b) => b[1] - a[1]).map(([k, v]) => `  ${v}회 ${k}`).join("\n"));
console.log("AI가 그대로 쓴 옛 자리 이름(화면에서는 바꿔 보임):", JSON.stringify(old));
console.log("금지어:", JSON.stringify(bad));
console.log(`2027 ${y2027}회 · 2026 ${y2026}회 · 새해 ${newyear}회 (${N}건, 글 ${N * 4}개)`);
console.log(`토큰 입력 ${tokIn} · 출력 ${tokOut} · 약 ${Math.round(((tokIn * 0.2 + tokOut * 1.2) / 1e6) * 1400)}원`);
console.log("\n2027·새해가 들어간 문장 일부:\n" + samples.join("\n"));

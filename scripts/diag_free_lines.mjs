// 2쪽 AI 한 줄(free_lines.p2) 0건 원인 확인(owner 2026-12-03 허락, C 약 10번 ≈ 20원).
// 실제 고민(익명판) 41자 이상 10건으로, 서비스와 같은 C 지시문 + 덧붙임으로 부르고
// ① free_lines를 써 줬는지 ② 패키지 검사(checkFreeLine)에서 어디서 떨어지는지 본다. 고민 글은 출력하지 않는다.
import fs from "node:fs";
import { C_SYSTEM, C_FREE_ADDENDUM } from "../lib/server/prompts.ts";
import { buildCUserBlock } from "../lib/tarot-glue/v4.ts";
import { pickFreeLines } from "../lib/tarot-glue/freeLines.ts";
import { checkFreeLine } from "../lib/tarot/situationLines.js";
import data from "../data/tarot_data.json" with { type: "json" };
import sdb from "../data/situation_lines.json" with { type: "json" };

const N = Number(process.argv[2] || 10), MODEL = process.env.TAROT_AI_MODEL || "gpt-5.6-luna";
const rows = fs.readFileSync(new URL("../judge-db/data/frame_gold_v2.18.jsonl", import.meta.url), "utf8").trim().split("\n").map(JSON.parse)
  .filter((r) => /^R/.test(r.id) && r.sub_id && [...r.text].length >= sdb.free_line.min_chars);
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const test = rows.map((r) => [rnd(), r]).sort((a, b) => a[0] - b[0]).slice(0, N).map((x) => x[1]);
const POS = ["now", "hold", "step"];
let inTok = 0, outTok = 0;
const tally = { wrote: 0, p1ok: 0, p2ok: 0, timeout: 0, errs: {} };
for (const r of test) {
  const cards = [...data.cards].sort(() => rnd() - 0.5).slice(0, 3);
  const picks = cards.map((card, i) => ({ card, reversed: rnd() < 0.5, position: POS[i], positionName: data.positions.find((p) => p.code === POS[i]).name }));
  const frame = { sub_id: r.sub_id, area: r.area, confidence: r.sub_conf || "high" };
  const user = buildCUserBlock({ name: "테스트", worryText: r.text, cls: { domain: ["CAR","DIR","LOV","FAM","SOC","LIF"].includes(r.domain) ? r.domain : "LIF", emotions: ["ANX"], need: "REST" }, picks, frame, lean: null });
  const t0 = Date.now();
  let raw = "", err = null;
  try {
    const res = await fetch("https://api.openai.com/v1/responses", {
      method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({ model: MODEL, input: [{ role: "system", content: `${C_SYSTEM}\n\n${C_FREE_ADDENDUM}` }, { role: "user", content: user }], max_output_tokens: 2000, reasoning: { effort: "low" }, store: false }),
      signal: AbortSignal.timeout(30000),
    });
    const j = await res.json();
    if (!res.ok) throw new Error(`responses ${res.status} ${j?.error?.code ?? ""}`);
    inTok += j.usage?.input_tokens ?? 0; outTok += j.usage?.output_tokens ?? 0;
    raw = (j.output ?? []).flatMap((o) => o.content ?? []).filter((c) => c.type === "output_text").map((c) => c.text).join("");
  } catch (e) { err = e.message; }
  const ms = Date.now() - t0;
  if (ms > 12000) tally.timeout++;
  const fl = raw ? pickFreeLines(raw) : null;
  const c1 = fl ? checkFreeLine(fl.p1, r.text, {}, sdb) : null, c2 = fl ? checkFreeLine(fl.p2, r.text, {}, sdb) : null;
  if (fl) tally.wrote++; if (c1?.ok) tally.p1ok++; if (c2?.ok) tally.p2ok++;
  for (const e of [...(c1?.errors ?? []).map((x) => "p1 " + x), ...(c2?.errors ?? []).map((x) => "p2 " + x)]) tally.errs[e] = (tally.errs[e] || 0) + 1;
  let keys = []; try { keys = Object.keys(JSON.parse(raw.replace(/^\s*```(json)?/, "").replace(/```\s*$/, ""))); } catch { keys = ["(JSON 아님)"]; }
  console.log(r.id, `${ms}ms`, err ?? "", "응답 칸:", keys.join(","), "| free_lines:", fl ? "있음" : "없음", "| p1:", c1 ? (c1.ok ? "통과" : c1.errors.join("/")) : "-", "| p2:", c2 ? (c2.ok ? "통과" : c2.errors.join("/")) : "-", fl ? `| p2 글자 수 ${[...fl.p2].length}` : "");
}
console.log(JSON.stringify(tally), `토큰 입력 ${inTok} 출력 ${outTok}`);

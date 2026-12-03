// 3번 원인 확인 2(owner 2026-12-03 허락, C 5번 ≈ 10원): 운영처럼 고민 틀(점수표·선택지)과 방향(lean)을 넣고 C를 불러
// 걸린 시간·응답 칸·free_lines·parseC 결과를 본다. 고민 글은 출력하지 않는다.
import fs from "node:fs";
import { C_SYSTEM, C_FREE_ADDENDUM } from "../lib/server/prompts.ts";
import { buildCUserBlock, prepareFrame, decide } from "../lib/tarot-glue/v4.ts";
import { pickFreeLines } from "../lib/tarot-glue/freeLines.ts";
import { checkFreeLine } from "../lib/tarot/situationLines.js";
import { parseC } from "../lib/tarot/validateV4.js";
import data from "../data/tarot_data.json" with { type: "json" };
import sdb from "../data/situation_lines.json" with { type: "json" };

const N = Number(process.argv[2] || 5), MODEL = process.env.TAROT_AI_MODEL || "gpt-5.6-luna";
const rows = fs.readFileSync(new URL("../judge-db/data/frame_gold_v2.18.jsonl", import.meta.url), "utf8").trim().split("\n").map(JSON.parse)
  .filter((r) => /^R/.test(r.id) && r.sub_id && (r.ranked || []).length >= 2 && (r.tables || []).length && [...r.text].length >= 41);
let seed = 11; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const test = rows.map((r) => [rnd(), r]).sort((a, b) => a[0] - b[0]).slice(0, N).map((x) => x[1]);
const POS = ["now", "hold", "step"];
for (const r of test) {
  const dom = ["CAR", "DIR", "LOV", "FAM", "SOC", "LIF"].includes(r.domain) ? r.domain : "LIF";
  const cls = { domain: dom, emotions: ["ANX"], need: "REST" };
  const cards = [...data.cards].sort(() => rnd() - 0.5).slice(0, 3);
  const picks = cards.map((card, i) => ({ card, reversed: rnd() < 0.5, position: POS[i], positionName: data.positions.find((p) => p.code === POS[i]).name }));
  const raw0 = { area: r.area, sub_id: r.sub_id, table: r.tables[0], tables: r.tables, mode: r.mode, options_ranked: r.ranked, want: r.want, confidence: r.sub_conf || "high", love_status: r.love_status, stage: r.stage };
  const frame = prepareFrame(raw0, cls, "ko", { level: "none", violence: false });
  const { decision, lean } = decide({ frame, cls, picks, name: "테스트", safety: { violence: false }, locale: "ko" });
  const user = buildCUserBlock({ name: "테스트", worryText: r.text, cls, picks, frame, lean, locale: "ko" });
  const t0 = Date.now(); let raw = "", err = null, usage = null;
  try {
    const res = await fetch("https://api.openai.com/v1/responses", {
      method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({ model: MODEL, input: [{ role: "system", content: `${C_SYSTEM}\n\n${C_FREE_ADDENDUM}` }, { role: "user", content: user }], max_output_tokens: 2000, reasoning: { effort: "low" }, store: false }),
      signal: AbortSignal.timeout(40000),
    });
    const j = await res.json(); if (!res.ok) throw new Error(`responses ${res.status} ${j?.error?.code ?? ""}`);
    usage = j.usage; raw = (j.output ?? []).flatMap((o) => o.content ?? []).filter((c) => c.type === "output_text").map((c) => c.text).join("");
    if (j.status !== "completed") err = `status ${j.status}`;
  } catch (e) { err = e.message; }
  const ms = Date.now() - t0;
  const fl = raw ? pickFreeLines(raw) : null;
  const pc = raw ? parseC(raw, { decision, strength: lean?.strength ?? null, frame, lean, violence: false }) : null;
  let keys = []; try { keys = Object.keys(JSON.parse(raw.replace(/^\s*```(json)?/, "").replace(/```\s*$/, ""))); } catch { keys = ["(JSON 아님)"]; }
  console.log(r.id, `결정형=${decision}`, `${ms}ms`, ms > 12000 ? "⚠12초 초과" : "", err ?? "", `out=${usage?.output_tokens} reason=${usage?.output_tokens_details?.reasoning_tokens}`,
    "| 칸:", keys.join(","), "| free:", fl ? `p1 ${checkFreeLine(fl.p1, r.text, {}, sdb).ok ? "통과" : "탈락"} p2 ${checkFreeLine(fl.p2, r.text, {}, sdb).ok ? "통과" : "탈락"}` : "없음",
    "| parseC links:", pc?.links ? "있음" : "없음", pc?.errors?.length ? `오류 ${pc.errors.slice(0, 3).join("/")}` : "");
}

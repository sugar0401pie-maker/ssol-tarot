// 5-(나) 뜻 비교로 갈래 고르기 측정(owner 2026-12-03 허락, 갈래 문장 1,293개 임베딩 ≈ 10원).
// 세부 고민 안의 갈래만 비교한다. 실제 고민(R·R2·R3)의 뜻 값은 이미 있는 판별 DB 색인을 쓴다(추가 비용 없음).
// 갈래 뜻 값은 judge-db/data/branch_emb_v1.f16.bin(+meta)로 저장 — 서비스에 붙일 때 그대로 쓴다.
import fs from "node:fs";
import { decodeIndex } from "../lib/tarot-glue/embedSearch.ts";
const ROOT = new URL("..", import.meta.url);
const db = JSON.parse(fs.readFileSync(new URL("data/deep_read.json", ROOT), "utf8"));
const META = JSON.parse(fs.readFileSync(new URL("judge-db/data/frame_gold_v2.18.emb.meta.json", ROOT), "utf8"));
const V = decodeIndex(new Uint8Array(fs.readFileSync(new URL("judge-db/data/frame_gold_v2.18.emb.f16.bin", ROOT))), META.dim);
const rows = fs.readFileSync(new URL("judge-db/data/frame_gold_v2.18.jsonl", ROOT), "utf8").trim().split("\n").map(JSON.parse);
const BS = db.thought.branch.by_sub;
const all = Object.entries(BS).flatMap(([sub, list]) => list.map((b) => ({ sub, code: b.code, def: !!b.default, hold: !!b.hold, text: b.show || b.text, when: b.when || "" })));
const outBin = new URL("judge-db/data/branch_emb_v1.f16.bin", ROOT), outMeta = new URL("judge-db/data/branch_emb_v1.meta.json", ROOT);
let BV;
if (fs.existsSync(outBin)) { BV = decodeIndex(new Uint8Array(fs.readFileSync(outBin)), META.dim); console.log("저장된 갈래 뜻 값 사용"); }
else {
  BV = []; let tok = 0;
  for (let i = 0; i < all.length; i += 200) {
    const res = await fetch("https://api.openai.com/v1/embeddings", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({ model: META.model, dimensions: META.dim, input: all.slice(i, i + 200).map((b) => b.text) }) });
    const j = await res.json(); if (!res.ok) throw new Error(JSON.stringify(j.error));
    tok += j.usage.total_tokens; for (const d of j.data) BV.push(Float32Array.from(d.embedding));
  }
  // f16으로 저장(판별 색인과 같은 방식)
  const buf = new Uint16Array(BV.length * META.dim); const f = new Float32Array(1), u = new Uint32Array(f.buffer);
  const h = (x) => { f[0] = x; const v = u[0]; const s = (v >>> 16) & 0x8000; let e = ((v >>> 23) & 0xff) - 127 + 15; let m = (v >>> 13) & 0x3ff; if (e <= 0) return s; if (e >= 31) return s | 0x7c00; return s | (e << 10) | m; };
  BV.forEach((v, i) => v.forEach((x, k) => (buf[i * META.dim + k] = h(x))));
  fs.writeFileSync(outBin, Buffer.from(buf.buffer));
  fs.writeFileSync(outMeta, JSON.stringify({ model: META.model, dim: META.dim, source: "deep_read.thought.branch.by_sub (show||text)", codes: all.map((b) => b.code) }));
  console.log("갈래 임베딩 토큰", tok, "≈", (tok / 1e6 * 0.13 * 1400).toFixed(1), "원");
}
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const idx = new Map(META.ids.map((id, i) => [id, i]));
const real = rows.filter((r) => /^R/.test(r.id) && r.sub_id && BS[r.sub_id] && idx.has(r.id));
const res = real.map((r) => {
  const q = V[idx.get(r.id)];
  const cand = all.map((b, i) => [b, i]).filter(([b]) => b.sub === r.sub_id && !b.hold).map(([b, i]) => ({ b, s: dot(q, BV[i]) })).sort((x, y) => y.s - x.s);
  const top = cand[0], gap = cand[1] ? top.s - cand[1].s : 1;
  return { r, top, gap };
});
console.log("실제 고민", res.length);
for (const th of [0.40, 0.45, 0.50, 0.55, 0.60]) for (const g of [0, 0.02, 0.04]) {
  const hit = res.filter((x) => x.top.s >= th && x.gap >= g);
  console.log(`문턱 ${th} · 1·2위 차 ${g}: 잡힘 ${(100 * hit.length / res.length).toFixed(1)}% (기본 아닌 갈래 ${(100 * hit.filter((x) => !x.top.b.def).length / res.length).toFixed(1)}%)`);
}
const q = (p) => res.map((x) => x.top.s).sort((a, b) => a - b)[Math.floor(p * res.length)];
console.log("1위 점수 분포 p10/p50/p90", q(0.1).toFixed(3), q(0.5).toFixed(3), q(0.9).toFixed(3));
fs.writeFileSync(process.argv[2] || "/dev/null", JSON.stringify(res.map((x) => ({ id: x.r.id, text: x.r.text, branch: x.top.b.text, def: x.top.b.def, s: +x.top.s.toFixed(3), gap: +x.gap.toFixed(3) }))));

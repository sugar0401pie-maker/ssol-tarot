// 기저 생각 갈래를 글 단서로 고르기(owner 2026-12-03 "이번 주 수정사항 5-(가)", 목표: 글에서 잡힌 갈래 14% → 40%).
// 갈래는 세부 고민마다 따로 정해져 있어서(deep_read.thought.branch.by_sub[세부]) 그 세부 안의 갈래만 본다 —
// "눈치"처럼 직장·연애 어디에나 나오는 말도, 이미 고른 세부의 갈래 중에서만 고르므로 다른 영역 갈래로 새지 않는다.
// 단서는 기획이 갈래마다 써 둔 cues("A·B + C·D")를 그대로 쓴다: '·'는 '또는', '+'는 '그리고'(모든 묶음에서 하나 이상).
// AI 호출 없음. AI(A2)가 이미 고른 갈래가 앞, 단서로 잡힌 갈래가 그 뒤, 남는 자리는 기본 갈래(deepRead 규칙 그대로).
/* eslint-disable @typescript-eslint/no-explicit-any */

const MIN_STEM = 3; // 2글자 줄기("나가"·"어차")는 다른 말에 너무 쉽게 걸려서 쓰지 않는다
const squash = (s: string) => String(s ?? "").replace(/[\s.,!?~…'"“”‘’「」『』()\[\]]/g, "");

/** 단서 한 구절 → 글에서 찾을 줄기. 끝의 말맺음(해요·어요·까요·요·다 …)을 떼어 "한심해요" → "한심"처럼 뜻 부분만. 너무 짧으면 null. */
export function cueStem(phrase: string): string | null {
  let s = squash(phrase).replace(/^(그리고|근데|그래서|너무|진짜|정말)/, "");
  if (/[A-Za-z0-9{}…]/.test(s)) s = s.replace(/[A-Za-z0-9{}]/g, "");
  const ENDS = /(했어요|해야|해요|하고|하면|할까요|할지|어요|아요|에요|예요|이에요|까요|나요|네요|래요|대요|죠|요|다|어|아|고|게|지)$/;
  for (let i = 0; i < 2 && ENDS.test(s) && s.length - (s.match(ENDS)?.[0].length ?? 0) >= MIN_STEM; i++) s = s.replace(ENDS, "");
  return [...s].length >= MIN_STEM ? s : null;
}

/** cues 글 → 묶음(그리고) 안의 줄기 목록(또는). 줄기가 하나도 없는 묶음이 있으면 쓸 수 없는 단서(null). */
export function parseCues(cues: unknown): string[][] | null {
  if (typeof cues !== "string" || !cues.trim()) return null;
  const groups = cues.replace(/^[\s"“「]+|[\s"”」]+$/g, "").split("+").map((g) => g.split(/[·/]/).map(cueStem).filter((x): x is string => !!x));
  return groups.length && groups.every((g) => g.length) ? groups : null;
}

/** 이 세부의 갈래 중 글에 단서가 있는 것(점수 높은 순, 최대 max개). 점수 = 맞은 줄기 글자 수 합. hold 갈래는 빼고. */
export function cueBranches(text: string, subId: string | null | undefined, db: any, max = 2): string[] {
  const list: any[] = (subId && db?.thought?.branch?.by_sub?.[subId]) || [];
  const t = squash(text);
  if (!t || !list.length) return [];
  const scored: { code: string; score: number; rank: number }[] = [];
  for (const b of list) {
    if (!b || b.hold) continue;
    const groups = parseCues(b.cues);
    if (!groups) continue;
    let score = 0, ok = true;
    for (const g of groups) {
      const hit = g.filter((s) => t.includes(s));
      if (!hit.length) { ok = false; break; }
      score += hit.reduce((n, s) => n + [...s].length, 0);
    }
    if (ok) scored.push({ code: b.code, score, rank: Number(b.rank) || 99 });
  }
  return scored.sort((a, b) => b.score - a.score || a.rank - b.rank).slice(0, max).map((x) => x.code);
}

/** AI가 고른 갈래 뒤에 단서 갈래를 붙인다(중복 없이). */
export function mergeBranches(ai: unknown, cue: string[]): string[] {
  const a = Array.isArray(ai) ? ai.filter((x): x is string => typeof x === "string") : [];
  return [...new Set([...a, ...cue])];
}

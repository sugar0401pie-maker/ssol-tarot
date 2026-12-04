// 고민 글에서 그대로 따온 낱말 때문에 AI 글이 검사에서 떨어지지 않게(owner 2026-12-04 "리포트가 비면 안 되지, DB로 채울 거면 AI를 왜 써").
// 패키지 검사기(lib/tarot)는 영어 낱말([A-Za-z]{3,})을 막는다 — 영어 학술어·틀 이름이 새어 나오지 않게 하려는 규칙이다.
// 그런데 고객이 직접 쓴 'SNS'·'MBTI' 같은 말을 AI가 옮겨 쓰면 C·D·E1·E2가 모두 떨어졌다(실제 고민 2,860건 중 11건).
// 검사기는 그대로 두고, 고민 글에 있던 영어 낱말만 검사 전에 잠시 기호로 가렸다가 통과한 글에서 되돌린다.
// 고민 글에 없는 영어(학술어 등)는 가리지 않으므로 예전처럼 걸린다.

const OPEN = "";
const CLOSE = "";
const LATIN = /[A-Za-z]{3,}/g;

/** 고민 글에 있는 영어 낱말(3글자 이상, 대소문자 무시). */
export function worryLatinWords(worry: string | null | undefined): Set<string> {
  return new Set((String(worry ?? "").match(LATIN) || []).map((w) => w.toLowerCase()));
}

export type LatinMask = {
  active: boolean;
  mask: (s: string) => string;
  maskDeep: <T>(v: T) => T;
  unmaskDeep: <T>(v: T) => T;
};

function deep<T>(v: T, f: (s: string) => string): T {
  if (typeof v === "string") return f(v) as unknown as T;
  if (Array.isArray(v)) return v.map((x) => deep(x, f)) as unknown as T;
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) out[k] = deep(x, f);
    return out as T;
  }
  return v;
}

/** 고민 글 기준 가리개. 고민 글에 영어 낱말이 없으면 아무것도 바꾸지 않는다. */
export function latinMask(worry: string | null | undefined): LatinMask {
  const allowed = worryLatinWords(worry);
  const ids = new Map<string, number>();
  const words: string[] = [];
  const mask = (s: string) =>
    allowed.size === 0 ? s : s.replace(LATIN, (w) => {
      if (!allowed.has(w.toLowerCase())) return w;
      let i = ids.get(w);
      if (i === undefined) { i = words.length; ids.set(w, i); words.push(w); }
      return `${OPEN}${i}${CLOSE}`;
    });
  const unmask = (s: string) => s.replace(/(\d+)/g, (m, i) => words[Number(i)] ?? m);
  return {
    active: allowed.size > 0,
    mask,
    maskDeep: (v) => (allowed.size ? deep(v, mask) : v),
    unmaskDeep: (v) => (words.length ? deep(v, unmask) : v),
  };
}

/** AI 답(JSON 글)의 값 안에서만 가린다 — 칸 이름(key)은 건드리지 않는다. JSON이 아니면 그대로(검사기가 'JSON 아님'으로 떨어뜨림). */
export function maskRaw(raw: string, m: LatinMask): string {
  if (!m.active) return raw;
  try {
    return JSON.stringify(m.maskDeep(JSON.parse(raw.replace(/^\s*```(json)?|```\s*$/g, "").trim())));
  } catch {
    return raw;
  }
}

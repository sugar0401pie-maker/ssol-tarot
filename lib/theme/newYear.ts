// 2027 신년 타로 테마(owner 2026-12-04). 문구는 data/theme_newyear_2027.json 한 곳, 기간은 그 파일의 end까지(한국 시간 2027-01-31 끝).
// 한국어판만. 원래 데이터(tarot_data.json)는 고치지 않고, 화면으로 내보내는 글(문구·결과 쪽·AI 지시)에만 얹는다 → 기간이 끝나면 저절로 원래대로.
import theme from "../../data/theme_newyear_2027.json" with { type: "json" };

/* eslint-disable @typescript-eslint/no-explicit-any */
export const NEWYEAR_END = new Date(theme.end);
// 배포한 날(owner 2026-12-04 "둘 다 해주쇼")부터
const NEWYEAR_START = new Date("2026-12-04T00:00:00+09:00");

export function isNewYear(now: Date = new Date()): boolean {
  return now >= NEWYEAR_START && now < NEWYEAR_END;
}

// '6개월' 뒤 조사: 받침 있는 '월' → 받침 없는 '기'(상반기)로 바뀌므로 조사도 바꾼다.
const JOSA: Record<string, string> = { 과: "와", 이: "가", 은: "는", 을: "를", 으로: "로" };

/** 자리 이름·기간 말을 신년 테마로(글 일부). 테스트 있음. */
export function themeText(s: string): string {
  const whole = (theme.whole as Record<string, string>)[s];
  if (whole) return whole;
  let t = s;
  for (const [a, b] of Object.entries(theme.whole as Record<string, string>)) if (a.endsWith("?")) t = t.replaceAll(a, b);
  t = t.replace(/지나온 길로/g, "지나온 2026년으로").replace(/지나온 길/g, "지나온 2026년");
  t = t.replace(/앞으로의 열쇠/g, "2027년의 열쇠");
  t = t.replace(/앞으로 (?:약 )?6개월(으로|과|이|은|을)?/g, (_m, j?: string) => "2027년 상반기" + (j ? JOSA[j] : ""));
  // AI가 '앞으로 6개월의 앞으로의 열쇠'처럼 쓴 글이 바뀌면 '2027년 상반기의 2027년의 열쇠'로 겹친다 → 한 번만
  t = t.replace(/2027년 상반기의 2027년의 열쇠/g, "2027년의 열쇠");
  return t;
}

/** 객체 안의 모든 글자에 themeText를 적용(새 객체). */
export function themeDeep<T>(o: T): T {
  if (typeof o === "string") return themeText(o) as any;
  if (Array.isArray(o)) return o.map((x) => themeDeep(x)) as any;
  if (o && typeof o === "object") {
    const out: any = {};
    for (const [k, v] of Object.entries(o)) out[k] = themeDeep(v);
    return out;
  }
  return o;
}

function merge(base: any, over: any): any {
  if (Array.isArray(over) || typeof over !== "object" || over === null) return over;
  const out: any = { ...(base ?? {}) };
  for (const [k, v] of Object.entries(over)) out[k] = merge(base?.[k], v);
  return out;
}

/** 화면 문구 묶음(copy)에 신년 문구를 덮고 자리 이름·기간 말을 바꾼다. */
export function themeCopy<T>(copy: T): T {
  return themeDeep(merge(copy, theme.copy));
}

export const NEWYEAR_PROMPT_ADDENDUM: string = theme.prompt_addendum;
export const NEWYEAR_HOME_META = theme.home_meta;

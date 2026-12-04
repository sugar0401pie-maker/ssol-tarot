// AI 글이 검사에서 떨어진 이유를 '규칙 이름'으로만 남긴다(owner 2026-12-04 "탈락 이유도 기재").
// 패키지 검사기(lib/tarot)는 고치지 않고, 같은 규칙을 다시 재서 어느 조건에 걸렸는지 적는다.
// 로그에는 고민 글·AI 문장을 남기지 않는다(7장) — 따옴표 안의 글(선택지 이름 등)은 지우고 숫자·규칙 이름만.
import { parseStoryApply } from "../tarot/assembleReport.js";

// 패키지 검사(assembleReport.js analysisOk)와 같은 낱말 목록 — 패키지를 바꾸면 여기도 맞춘다(어느 낱말에 걸렸는지 AI에게 알려 주려고).
const FORBIDDEN = ["운명", "예언", "반드시", "해결될 거예요", "안 될 거예요", "절대", "게 될 거예요", "게 될 것입니다", "진단", "최악", "**",
  "불길", "나쁜 카드", "경고", "어릴 때부터", "오랫동안 당신", "회피형", "불안형", "헤어지", "참아야 해요", "참아야 합니다", "참으세요", "더 참아"];
const PAST_PRESENT_OK = ["경고", "나쁜 카드"];
const SCHOLARS = ["프랭클", "셀리그먼", "네프", "헤이스", "리네한", "엘리스", "길버트", "칙센트미하이", "반두라", "프레드릭슨", "페니베이커", "위니컷", "스나이더", "브리지스", "워든"];
const APPROACH = ["나-전달법", "먼저 연락", "먼저 다가가", "마음을 전해", "솔직하게 말해 보"];
const SUGGEST = /(보세요|하세요|보면 좋|하면 좋|해 봐요|보는 건 어떨|보면 어떨|보는 것도 (하나의 )?방법|봅시다|해 보자|보시길|보길 바)/;
/** 분석 문장 규칙에 걸린 낱말들(금지어·학자 이름·영어·제안 어미). */
function wordHits(t: string, o: { violence?: boolean; pastPresent?: boolean } = {}): string[] {
  const out = FORBIDDEN.filter((w) => t.includes(w) && !(o.pastPresent && PAST_PRESENT_OK.includes(w))).map((w) => `금지어 '${w}'`);
  out.push(...SCHOLARS.filter((w) => t.includes(w)).map((w) => `학자 이름 '${w}'`));
  const en = t.match(/[A-Za-z]{3,}/); if (en) out.push(`영어 '${en[0]}'`);
  const sg = t.match(SUGGEST); if (sg) out.push(`제안 어미 '${sg[0]}'(분석 문장이라 권유하지 않음)`);
  if (o.violence) out.push(...APPROACH.filter((w) => t.includes(w)).map((w) => `다가가기 표현 '${w}'`));
  return out;
}

const nSent = (t: string) => (t.match(/[^.?]+[.?](?=\s|$)/g) || []).length;
const ends = (t: string) => /(요|다)\.$/.test(t);

function storyWhy(raw: unknown): string[] {
  const t = String(raw ?? "").trim().replace(/\r/g, "");
  if (!t) return ["이야기(story) 없음"];
  const ps = t.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
  if (ps.length !== 2) return [`이야기 문단 수 ${ps.length}(2여야)`];
  const out: string[] = [];
  const [p1, p2] = ps;
  if (p1.length < 80 || p1.length > 300) out.push(`이야기 1문단 ${p1.length}자(80~300)`);
  if (nSent(p1) < 2 || nSent(p1) > 3) out.push(`이야기 1문단 ${nSent(p1)}문장(2~3)`);
  if (p2.length < 90 || p2.length > 350) out.push(`이야기 2문단 ${p2.length}자(90~350)`);
  if (nSent(p2) < 2 || nSent(p2) > 4) out.push(`이야기 2문단 ${nSent(p2)}문장(2~4)`);
  if (!ps.every(ends)) out.push("이야기 끝맺음(요/다.) 아님");
  out.push(...wordHits(p1, { pastPresent: true }).map((w) => `이야기 1문단 ${w}`), ...wordHits(p2).map((w) => `이야기 2문단 ${w}`));
  return out.length ? out : ["이야기 금지어·제안 표현"];
}
function applyWhy(raw: unknown): string[] {
  const t = String(raw ?? "").trim();
  if (!t) return ["장면(apply) 없음"];
  const out: string[] = [];
  if (t.length < 150 || t.length > 600) out.push(`장면 ${t.length}자(150~600)`);
  if (nSent(t) < 3 || nSent(t) > 6) out.push(`장면 ${nSent(t)}문장(3~6)`);
  if (!/예를 들어|예컨대|카드를 종합하면/.test(t)) out.push("장면 표지('카드를 종합하면') 없음");
  if (!ends(t)) out.push("장면 끝맺음(요/다.) 아님");
  out.push(...wordHits(t).map((w) => `장면 ${w}`));
  return out.length ? out : ["장면 금지어·제안 표현"];
}

/** D(5·6쪽) 글이 왜 떨어졌는지. 통과면 빈 목록. */
export function storyApplyReasons(raw: string, opts: { violence?: boolean } = {}): string[] {
  let o: { story?: unknown; apply?: unknown } | null;
  try {
    o = JSON.parse(raw.replace(/^```(json)?|```$/g, "").trim());
  } catch {
    return ["JSON 형식 아님"];
  }
  const r = parseStoryApply(o, { violence: Boolean(opts.violence) });
  return [...(r.story ? [] : storyWhy(o?.story)), ...(r.apply ? [] : applyWhy(o?.apply))];
}

/** 검사기 오류 문장에서 따옴표 안 글을 지운다(로그용). */
export function scrubReason(e: string): string {
  return e.replace(/[‘'"“][^’'"”]{0,80}[’'"”]/g, "…").slice(0, 120);
}

/**
 * 다시 쓸 때 AI에게 붙이는 안내(owner 2026-12-04 "탈락 안 하게"): 앞 답이 걸린 규칙을 알려 주고 같은 형식으로 다시 쓰게 한다.
 * AI에게만 보내는 글이라 걸린 낱말(검사기 원문)을 그대로 넣는다 — 로그에는 scrubReason으로 지운 것만 남긴다.
 */
export function retryNote(reasons: string[]): string {
  const list = [...new Set(reasons.map((r) => String(r).slice(0, 160)))].slice(0, 8);
  return [
    "",
    "[다시 쓰기 안내] 바로 앞에 쓴 답이 아래 검사에 걸려 쓰이지 못했습니다. 같은 형식(JSON)으로 처음부터 다시 쓰되, 이 규칙을 반드시 지켜 주세요.",
    ...list.map((r) => `- ${r}`),
    "글자 수·문장 수·문단 수가 걸렸다면 숫자 범위 안으로 맞추고, 문단은 빈 줄 하나로만 나눕니다. 금지어·영어 단어·흐릿한 표현·제안 표현이 걸렸다면 그 낱말을 쉬운 한국어 분석 문장으로 바꿉니다. 시점이 걸렸다면 'N개월'·'초반/중반/후반'·'~안에' 같은 시점 말을 넣습니다.",
  ].join("\n");
}

/**
 * 고민 글 자체에 5·6쪽 분석 문장의 금지어가 들어 있으면(예: "헤어지고 나서…") AI가 그 말을 옮겨 써서 떨어진다.
 * 금지어 규칙은 그대로 두고(관계를 끝내라는 권유를 막는 규칙), 첫 답부터 다른 말로 쓰게 미리 알려 준다. 해당 없으면 빈 글.
 */
export function worryWordNote(worry: string | null | undefined): string {
  const t = String(worry ?? "");
  const hits = FORBIDDEN.filter((w) => w !== "**" && t.includes(w));
  if (!hits.length) return "";
  return [
    "",
    `[낱말 안내] 고민 글에 ${hits.map((w) => `'${w}'`).join("·")}라는 말이 있지만, 이 답(이야기·장면)에는 그 낱말을 그대로 쓰지 않습니다.`,
    hits.includes("헤어지") ? "'헤어지다'는 '이별'·'관계가 끝난 뒤'·'그 사람과 멀어진'처럼 바꿔 씁니다(관계를 끝내라는 권유는 여전히 하지 않습니다)." : "같은 뜻을 다른 쉬운 한국어로 바꿔 씁니다.",
  ].join("\n");
}

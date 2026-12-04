// AI 글이 검사에서 떨어진 이유를 '규칙 이름'으로만 남긴다(owner 2026-12-04 "탈락 이유도 기재").
// 패키지 검사기(lib/tarot)는 고치지 않고, 같은 규칙을 다시 재서 어느 조건에 걸렸는지 적는다.
// 로그에는 고민 글·AI 문장을 남기지 않는다(7장) — 따옴표 안의 글(선택지 이름 등)은 지우고 숫자·규칙 이름만.
import { parseStoryApply } from "../tarot/assembleReport.js";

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

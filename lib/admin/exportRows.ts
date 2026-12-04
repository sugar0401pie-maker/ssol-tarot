// 관리자 엑셀 내려받기 한 줄 = 타로 결과 1건(owner 2026-11-09 — 예전엔 SQL로 일일이 뽑던 것).
// 순수 함수: DB에서 읽은 결과·계정·주문을 받아 엑셀 칸으로 바꾼다(테스트 있음).
import type { Cell } from "./xlsx.ts";
import { kstStamp } from "./kstDay.ts";
import { multiEvent, type MultiFocus } from "../tarot/multiWorry.js";

export type ExportSession = {
  id: string;
  created_at: string;
  user_id: string | null;
  nickname: string | null;
  experience: string | null;
  worry_text: string | null;
  worry_skipped?: boolean | null;
  classification?: { domain?: string | null } | null;
  frame?: { area?: string | null; sub_id?: string | null; table?: string | null; frame_id?: string | null; followup?: { answers?: string[]; skipped?: boolean; guessed?: boolean } | null; focus?: MultiFocus | null } | null;
  safety_level?: string | null;
  result_status?: string | null;
  paid_at?: string | null;
  report_status?: string | null;
  locale?: string | null;
  utm?: { source?: string; campaign?: string; content?: string } | null;
};
export type ExportUser = { email: string | null; provider: string | null; providers?: string[] | null };
export type ExportOrder = { session_id: string; amount: number; currency?: string | null; paid_at: string | null; method?: string | null };

export const EXPORT_HEADER = [
  "참가 시각(한국)", "결과 번호", "언어", "닉네임", "이메일", "로그인 수단", "타로 경험", "고민 글", "고민 글자 수",
  "고민 영역", "세부 고민", "점수표", "안전 단계", "결과 상태", "결제 여부", "결제 시각(한국)", "결제 금액", "통화", "결제 수단", "리포트 상태",
  // v2.3.14(2026-11-14): 결과 틀(두 단계 고르기) · 짧은 고민에 다시 묻기(A/B — 결과 번호로 반씩)
  "결과 틀", "다시 묻기",
  // v2.3.21 여러 고민 고르기 — 물은 묶음과 고른 방식(예: asked:work,love|picked:love)
  "여러 고민",
  // v2.3.15 분석용(2026-11-15): 고민 유형 · 카드 모양(결론 쪽과 같은 카드) · 영역 문장 묶음 — 저장 안 하고 내려받을 때 계산
  "고민 유형", "카드 모양", "영역 문장",
  // v3.0(2026-11-16): 2순위 세부(A2 sub2) · 앞단 강조 세기·신호·기저 생각 세부·3쪽 줄 출처(deepRead)
  "2순위 세부", "강조 세기", "강조 신호", "기저 생각 세부", "3쪽 줄",
  // v3.6(2026-11-23): 판별 확신 · 기저 생각 갈래(A2 branches → deepRead) · 갈래 출처(글에서 잡힘 text / 기본 default)
  // v3.14(2026-12-03 개발 요청 6): 판별 확신 옆에 세부 채운 방법(resolveFrame frame_fix.how — 큰 카테고리 sub_from_area 비율 보기)
  "판별 확신", "세부 채운 방법", "기저 생각 갈래", "갈래 출처",
  // v3.8 묶음(2026-11-24, v3.7 과제 1): 1쪽 덧줄 출처(카드/사정/AI 한 줄) · 쓴 사정 칸(how_long·who·bind·event) · 2쪽 AI 한 줄 붙음
  "1쪽 덧줄 출처", "사정 칸", "2쪽 AI 한 줄",
  // 2026-11-14: 첫 방문 주소의 광고 소재(utm) — 비어 있으면 빈칸
  "utm_source", "utm_campaign", "utm_content",
];
export const EXPORT_WIDTHS = [17, 38, 6, 12, 28, 12, 10, 60, 10, 10, 24, 11, 9, 10, 18, 17, 10, 6, 10, 24, 22, 12, 22, 9, 16, 18, 24, 9, 10, 14, 9, 8, 16, 22, 18, 12, 18, 10, 18, 18, 18];

const PROVIDER: Record<string, string> = { email: "이메일", kakao: "카카오", "custom:naver": "네이버", naver: "네이버", google: "구글", apple: "애플" };
export function providerLabel(u: ExportUser | null | undefined, userId: string | null): string {
  if (!userId) return "로그인 안 함";
  if (!u) return "계정 없음(탈퇴 등)";
  const p = u.provider ?? u.providers?.[0] ?? null;
  return p ? (PROVIDER[p] ?? p) : "알 수 없음";
}

const AREA: Record<string, string> = { LOV: "연애", CAR: "직장", JOB: "취업", EDU: "시험·학업", DIR: "진로", FAM: "가족", SOC: "친구·사회", LIF: "돈·생활", SELF: "나 자신", FORT: "운세", NONE: "없음" };
const SAFETY: Record<string, string> = { none: "보통", watch: "주의", urgent: "위기(멈춤)" };
const RESULT: Record<string, string> = { ready: "결과 나옴", safety: "안전 안내", started: "고민 쓰기 전·중", drawing: "카드 뽑는 중", preparing: "결과 만드는 중" };
const REPORT: Record<string, string> = { none: "", generating: "만드는 중", ready: "완성", failed: "실패" };

export type ExportAnalysis = { worry_type: string; card_pattern: string | null; area_variant: string; sub2?: string | null; sub_id?: string | null; confidence?: string | null; fix_how?: string | null; deep?: { deep_level: number; deep_signal: string | null; deep_thought_sub: string | null; deep_source: string | null; deep_branches?: string[]; deep_branch_from?: string[]; deep_facts?: string[]; deep_p1_source?: string | null; deep_p2_free?: boolean } | null } | null;
const WORRY_TYPE: Record<string, string> = { OUTCOME: "결과형", CHOICE: "선택형", SITUATION: "상황형" };
const DEEP_LEVEL: Record<number, string> = { 0: "안 붙임", 1: "지금 정도", 2: "더 세게" };
// resolveFrame frame_fix.how(v3.14)
const FIX_HOW: Record<string, string> = { kept: "A2 그대로", frame_from_sub: "세부로 틀 채움", sub_from_frame: "틀 대표 세부", sub_wins_area: "세부 우선(영역)", frame_wins: "틀 우선", sub_from_area: "영역 큰 카테고리", none: "못 채움" };
const DEEP_SOURCE: Record<string, string> = { second: "2순위", form: "묻는 꼴", fact: "사정 줄", low_confidence_thought: "확신 낮음(기저 생각만)" };
const P1_SOURCE: Record<string, string> = { card: "카드 덧줄", fact: "사정 줄", free: "AI 한 줄" };
const CARD_PATTERN: Record<string, string> = { ALL: "세 장 모두", TWO_KEY: "세 번째 + 한 장", TWO_NOKEY: "앞 두 장(세 번째 반대)", KEY_ALONE: "세 번째만", MIXED: "섞임" };

export function exportRow(
  s: ExportSession,
  u: ExportUser | null | undefined,
  order: ExportOrder | null | undefined,
  subNames: Record<string, { name?: string }> = {},
  frameNames: Record<string, { name?: string }> = {},
  analysis: ExportAnalysis = null,
  variantNames: Record<string, { name?: string }> = {},
): Cell[] {
  const area = s.frame?.area ?? s.classification?.domain ?? null;
  // v3.6: 결과 틀로 맞춘 뒤 실제로 쓰인 세부(없으면 저장된 값) — 2순위 세부와 같은 기준
  const sub = analysis?.sub_id ?? s.frame?.sub_id ?? null;
  const paid = order ? "결제" : s.paid_at ? "무료 열람(관리자 지정)" : "안 함";
  const worry = s.worry_text ?? "";
  return [
    kstStamp(s.created_at),
    s.id,
    s.locale === "en" ? "영어" : "한국어",
    s.nickname ?? "",
    u?.email ?? "",
    providerLabel(u, s.user_id),
    s.experience === "first" ? "처음" : s.experience === "returning" ? "본 적 있음" : "",
    worry || (s.worry_skipped ? "(건너뜀)" : ""),
    worry.length,
    area ? (AREA[area] ?? area) : "",
    sub ? `${subNames[sub]?.name ?? ""} (${sub})`.trim() : "",
    s.frame?.table ?? "",
    SAFETY[s.safety_level ?? ""] ?? s.safety_level ?? "",
    RESULT[s.result_status ?? ""] ?? s.result_status ?? "",
    paid,
    kstStamp(order?.paid_at ?? s.paid_at ?? null),
    order ? (order.currency === "USD" ? order.amount / 100 : order.amount) : "",
    order ? (order.currency ?? "KRW") : "",
    // 결제 수단(토스가 돌려준 수단 이름 또는 '카카오페이' — 카카오페이 직접 결제, 2026-11-18)
    order?.method ?? "",
    REPORT[s.report_status ?? ""] ?? s.report_status ?? "",
    s.frame?.frame_id ? `${frameNames[s.frame.frame_id]?.name ?? ""} (${s.frame.frame_id})`.trim() : "",
    followupLabel(s.frame?.followup ?? null),
    multiEvent(s.frame?.focus ?? null) ?? "",
    analysis ? (WORRY_TYPE[analysis.worry_type] ?? analysis.worry_type) : "",
    analysis?.card_pattern ? `${CARD_PATTERN[analysis.card_pattern] ?? ""} (${analysis.card_pattern})` : "",
    analysis ? `${variantNames[analysis.area_variant]?.name ?? ""} (${analysis.area_variant})` : "",
    analysis?.sub2 ? `${subNames[analysis.sub2]?.name ?? ""} (${analysis.sub2})`.trim() : "",
    analysis?.deep ? (DEEP_LEVEL[analysis.deep.deep_level] ?? String(analysis.deep.deep_level)) : "",
    analysis?.deep?.deep_signal ?? "",
    analysis?.deep?.deep_thought_sub ?? "",
    analysis?.deep?.deep_source ? (DEEP_SOURCE[analysis.deep.deep_source] ?? analysis.deep.deep_source) : "",
    analysis?.confidence === "low" ? "낮음" : analysis?.confidence === "high" ? "높음" : "",
    analysis?.fix_how ? `${FIX_HOW[analysis.fix_how] ?? ""} (${analysis.fix_how})`.trim() : "",
    (analysis?.deep?.deep_branches ?? []).join(", "),
    (analysis?.deep?.deep_branch_from ?? []).map((x) => (x === "text" ? "글" : x === "default" ? "기본" : x)).join(", "),
    analysis?.deep?.deep_p1_source ? (P1_SOURCE[analysis.deep.deep_p1_source] ?? analysis.deep.deep_p1_source) : "",
    (analysis?.deep?.deep_facts ?? []).join(", "),
    analysis?.deep ? (analysis.deep.deep_p2_free ? "붙음" : "") : "",
    s.utm?.source ?? "",
    s.utm?.campaign ?? "",
    s.utm?.content ?? "",
  ];
}

/** 다시 묻기 칸: 보여 주지 않았으면 빈칸, 건너뛰면 "건너뜀", 답했으면 "q1:love, love:crush". */
export function followupLabel(f: { answers?: string[]; skipped?: boolean; guessed?: boolean } | null): string {
  if (!f) return "";
  if (f.skipped || !f.answers?.length) return "건너뜀";
  // guessed = 첫 질문(분야)을 비슷한 고민으로 짐작해 건너뜀(2026-11-14)
  return f.answers.map((a, i) => (i === 0 && f.guessed ? `${a}(짐작)` : a)).join(", ");
}

// 광고 소재별 집계 엑셀(2026-11-14, 표 tarot_utm_counts). 한 줄 = 날짜 × utm_source × utm_campaign × utm_content.
export type UtmCountRow = { day: string; source: string; campaign: string; content: string; metric: string; value: number };
export const UTM_HEADER = ["날짜", "utm_source", "utm_campaign", "utm_content", "방문", "타로 시작", "고민 씀", "고민 건너뜀", "결과까지 봄", "결제 건수", "결제 금액(원)", "결제 금액(달러)"];
export const UTM_WIDTHS = [12, 12, 22, 22, 8, 10, 9, 11, 11, 9, 13, 13];
const UTM_METRICS = ["visit", "started", "worry", "skip", "result", "paid", "paid_krw", "paid_usd_cents"] as const;
export function utmSummaryRows(counts: UtmCountRow[]): Cell[][] {
  const groups = new Map<string, Record<string, number> & { _k: string[] }>();
  for (const c of counts) {
    const k = [c.day, c.source, c.campaign, c.content];
    const id = k.join("\u0000");
    const g = groups.get(id) ?? Object.assign({} as Record<string, number>, { _k: k });
    g[c.metric] = (g[c.metric] ?? 0) + c.value;
    groups.set(id, g);
  }
  return [...groups.values()]
    .sort((a, b) => a._k.join("|").localeCompare(b._k.join("|")))
    .map((g) => [
      g._k[0], g._k[1] || "없음", g._k[2] || "없음", g._k[3] || "없음",
      ...UTM_METRICS.map((m) => (m === "paid_usd_cents" ? (g[m] ?? 0) / 100 : g[m] ?? 0)),
    ]);
}

// 분석용 메일 첨부(2026-11-19): 사람을 알아볼 수 있는 칸(닉네임·이메일·로그인 수단)은 빼고 보낸다.
// 고민 글은 분석 목적이라 남긴다(owner 요청 — 고민 누적 분석).
export const ANALYSIS_DROP = ["닉네임", "이메일", "로그인 수단"] as const;
const DROP_IDX = new Set(ANALYSIS_DROP.map((h) => EXPORT_HEADER.indexOf(h)));
export const ANALYSIS_HEADER = EXPORT_HEADER.filter((_, i) => !DROP_IDX.has(i));
export const ANALYSIS_WIDTHS = EXPORT_WIDTHS.filter((_, i) => !DROP_IDX.has(i));
export function analysisRow(row: Cell[]): Cell[] {
  return row.filter((_, i) => !DROP_IDX.has(i));
}

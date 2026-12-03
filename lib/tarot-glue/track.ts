// 결과 화면 참여 기록(owner 2026-12-03 "이번 주 수정사항 2"): 쪽 도달·공유 클릭·공유 경로·챌린지 시작·쏘웰라 이동.
// 브라우저가 보낸 이름은 믿지 않고 이 허용 목록으로만 날짜별 숫자 이름(metric)을 만든다 — 고민 글·사람 정보는 없다.
// 숫자는 tarot_daily_counts(마이그레이션 20261203000000). 누구나 부를 수 있는 주소라 '대략의 숫자'로 본다.
export const SHARE_CHANNELS = ["kakao", "link", "blog", "x", "insta", "youtube", "device"] as const;
export type ShareChannelKey = (typeof SHARE_CHANNELS)[number];
export const CLICK_EVENTS = ["share_click", "challenge_click", "sowella_click", "lantern_click"] as const;
export const MAX_PAGE = 10;

export type TrackInput = { event?: unknown; page?: unknown; paid?: unknown; channel?: unknown };

/** 허용된 기록이면 숫자 이름, 아니면 null.
 *  - page: 결과 N쪽에 처음 닿음 → page_N, 결제한 결과면 paid_page_N도 함께
 *  - share: 공유 경로 → share_{channel}
 *  - share_click·challenge_click·sowella_click·lantern_click: 그대로 */
export function trackMetrics(b: TrackInput | null | undefined): string[] {
  if (!b || typeof b.event !== "string") return [];
  if (b.event === "page") {
    const n = Number(b.page);
    if (!Number.isInteger(n) || n < 1 || n > MAX_PAGE) return [];
    return b.paid === true ? [`page_${n}`, `paid_page_${n}`] : [`page_${n}`];
  }
  if (b.event === "share") return (SHARE_CHANNELS as readonly string[]).includes(String(b.channel)) ? [`share_${b.channel}`] : [];
  return (CLICK_EVENTS as readonly string[]).includes(b.event) ? [b.event] : [];
}

/** 공유 링크(utm_medium=share)로 들어온 첫 화면 방문 — 공유로 들어온 사람 수. */
export const SHARE_VISIT = "share_visit";
export const isShareUtm = (utm: { medium?: unknown } | null | undefined) => utm?.medium === "share";

/** 관리자 화면 표 줄(순서대로). */
export const ENGAGE_ROWS: { metric: string; label: string }[] = [
  ...Array.from({ length: MAX_PAGE }, (_, i) => ({ metric: `page_${i + 1}`, label: `${i + 1}쪽 도달` })),
  ...Array.from({ length: MAX_PAGE - 3 }, (_, i) => ({ metric: `paid_page_${i + 4}`, label: `결제 후 ${i + 4}쪽 도달` })),
  { metric: "share_click", label: "공유 버튼 누름" },
  { metric: "share_kakao", label: "공유 경로: 카카오톡" },
  { metric: "share_link", label: "공유 경로: 링크 복사" },
  { metric: "share_device", label: "공유 경로: 휴대폰 공유창" },
  { metric: "share_blog", label: "공유 경로: 네이버 블로그" },
  { metric: "share_x", label: "공유 경로: X" },
  { metric: "share_insta", label: "공유 경로: 인스타그램" },
  { metric: "share_youtube", label: "공유 경로: 유튜브" },
  { metric: SHARE_VISIT, label: "공유 링크로 들어온 방문" },
  { metric: "challenge_click", label: "9쪽 챌린지 시작 누름" },
  { metric: "sowella_click", label: "10쪽 쏘웰라 이동 누름" },
  { metric: "lantern_click", label: "10쪽 풍등 배너 누름" },
];

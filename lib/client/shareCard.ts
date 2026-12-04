// 공유 카드 내용(순수 함수, 테스트 있음). 카드 이름·그림만 담는다 — 고민 원문·닉네임·해석 문장·결과 주소는 넣지 않는다
// (결과 주소는 본인만 열 수 있어 공유하지 않고, 사이트 첫 화면 주소를 공유한다).
import { currentReportPrice, isPromoActive, REPORT_LIST_PRICE } from "../billing/pricing.ts";
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://tarot.ssolwellnesshouse.com";

export type ShareCopy = { kakao_title: string; kakao_title_first?: string; kakao_desc: string; kakao_desc_decision: string; kakao_desc_promo?: string; button: string };
/** 할인 가격(원). 할인 기간에만 넘긴다 — 없으면 예전 설명. */
export type SharePromo = { price: number; list: number } | null;

/** 지금 할인 중이면 할인 가격(화면·청구와 같은 계산 — lib/billing/pricing.ts). */
export function currentSharePromo(now: Date = new Date()): SharePromo {
  return isPromoActive(now) ? { price: currentReportPrice(now), list: REPORT_LIST_PRICE } : null;
}

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
/** 공유 설명(owner 2026-12-03): 할인 기간에는 "공유받은 링크로 들어오면 48% 할인가 990원에…", 아니면 예전 설명. */
export function shareDesc(c: ShareCopy, decision: boolean, promo: SharePromo = null): string {
  if (promo && c.kakao_desc_promo && promo.price < promo.list) {
    const off = Math.round((1 - promo.price / promo.list) * 100);
    return c.kakao_desc_promo.replaceAll("{off}", String(off)).replaceAll("{price}", won(promo.price)).replaceAll("{list}", won(promo.list));
  }
  return decision ? c.kakao_desc_decision : c.kakao_desc;
}

/** 카카오 카드 그림: 세 번째 카드(앞으로의 열쇠). /images/tarot/card-14-between.webp → /images/tarot/kakao/card-14-between(-rev).jpg */
export function kakaoImagePath(cardImage: string, reversed: boolean): string {
  const file = cardImage.split("/").pop()!.replace(/\.webp$/, "");
  // 영문 카드 그림(…/en/card-…)이면 영문 공유 그림 폴더(kakao/en/)
  const dir = /(^|\/)en\/card-/.test(cardImage) ? "kakao/en" : "kakao";
  return `/images/tarot/${dir}/${file}${reversed ? "-rev" : ""}.jpg`;
}

export type ShareChannel = "kakao" | "link_copy" | "device" | "naver_blog" | "x" | "instagram" | "youtube";

export function shareUrl(channel: ShareChannel, site = SITE_URL): string {
  return `${site}/?utm_source=${channel}&utm_medium=share`;
}

/** 공유 카드 제목: 세 번째 카드면 "내 앞으로의 열쇠는…", 결제 전 첫 번째 카드면 "내 지나온 길은…"(owner 2026-11-20). */
function titleFor(c: ShareCopy, name: string, first: boolean): string {
  return ((first && c.kakao_title_first) || c.kakao_title).replace("{card}", name);
}

/** 990원 배너(owner 2026-12-04, 1200×600). 한국어 할인 기간의 카카오 카드·첫 화면 링크 미리보기 그림. */
export const SHARE_BANNER = { path: "/images/tarot/share/banner-990.jpg", width: 1200, height: 600 };

export function shareCard(c: ShareCopy, third: { name: string; image: string; reversed: boolean }, decision: boolean, site = SITE_URL, first = false, promo: SharePromo = null) {
  // 할인 중인 한국어 카드면 990원 배너, 아니면 카드 그림(800×800)
  const banner = !!promo && promo.price < promo.list && !/(^|\/)en\/card-/.test(third.image);
  return {
    title: titleFor(c, third.name, first),
    description: shareDesc(c, decision, promo),
    imageUrl: site + (banner ? SHARE_BANNER.path : kakaoImagePath(third.image, third.reversed)),
    imageWidth: banner ? SHARE_BANNER.width : 800,
    imageHeight: banner ? SHARE_BANNER.height : 800,
    url: shareUrl("kakao", site),
    button: c.button,
  };
}

/** 공유 이미지·글에 들어가는 글자(카드 이름·위치·사이트만 — 공유 카드 규칙 copy.share_card.rule). */
export function shareImageTexts(third: { name: string; reversed: boolean; positionName: string }) {
  return {
    name: third.name,
    line: `내 ${third.positionName}${third.reversed ? " · 역방향" : ""}`,
    foot: `쏠 타로 하우스 · ${SITE_URL.replace(/^https?:\/\//, "")}`,
  };
}

/** SNS 글(카드 이름 + 첫 화면 안내). 고민·닉네임 없음. */
export function shareMessage(c: ShareCopy, third: { name: string }, decision: boolean, first = false, promo: SharePromo = null): string {
  return `${titleFor(c, third.name, first)}\n${shareDesc(c, decision, promo).replace("\n", " ")}`;
}

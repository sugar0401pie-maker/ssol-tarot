// 결제 완료 purchase 이벤트(owner 2026-11-24, 한국어 사이트). 2026-12-03 owner: 구글 광고 태그(AW-18592628933)는 쏠 사주 하우스만 측정하도록
// 타로에서 뺐다 — 이 이벤트는 이제 구글 애널리틱스(GA4)로만 간다(결제 화면 광고 전환 adsPaywallView는 지움).
// 금액은 owner 예시의 990 고정 대신 실제 결제 금액(가격이 바뀌어도 맞게), transaction_id = 주문 번호(구글이 같은 결제를 두 번 세지 않음).
// 같은 브라우저에서 새로고침·뒤로 가기로 다시 보내지 않게 주문 번호마다 한 번만. 고민 글·닉네임·이메일은 보내지 않는다.
type Gtag = (cmd: "event", name: string, params: Record<string, string | number>) => void;

export function adsPurchase(amount: number, orderId: string) {
  if (typeof window === "undefined" || !orderId || !(amount > 0)) return;
  const gtag = (window as unknown as { gtag?: Gtag }).gtag;
  if (typeof gtag !== "function") return;
  const k = `ssol_ads_purchase_${orderId}`;
  try {
    if (window.sessionStorage.getItem(k)) return;
    window.sessionStorage.setItem(k, "1");
  } catch {
    /* 저장소를 못 쓰면 그냥 보낸다(구글이 transaction_id로 중복을 거름) */
  }
  try {
    gtag("event", "purchase", { value: amount, currency: "KRW", transaction_id: orderId });
  } catch {
    /* 광고 측정 실패는 서비스에 영향 없게 */
  }
}

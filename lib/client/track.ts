// 결과 화면 참여 기록 보내기(owner 2026-12-03). 숫자만 — 결과 번호·고민 글은 보내지 않는다.
// once 키가 있으면 같은 탭 묶음(sessionStorage)에서 한 번만(쪽 도달 = 결과마다·쪽마다 한 번). 실패는 무시.
export type TrackBody = { event: "page"; page: number; paid: boolean } | { event: "share"; channel: string } | { event: "share_click" | "challenge_click" | "sowella_click" | "lantern_click" };

export function track(body: TrackBody, once?: string): void {
  try {
    if (once) {
      const k = `ssol-track:${once}`;
      if (sessionStorage.getItem(k)) return;
      sessionStorage.setItem(k, "1");
    }
  } catch {
    /* 저장소를 못 쓰면 그냥 보낸다 */
  }
  try {
    void fetch("/api/tarot/track", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), keepalive: true }).catch(() => {});
  } catch {
    /* 무시 */
  }
}

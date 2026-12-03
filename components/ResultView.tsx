"use client";

import { metaTrack } from "@/lib/client/metaPixel";
import { startKakaoPay } from "@/lib/client/kakaopayStart";
import { usePromo } from "@/lib/client/usePromo";
import { PROMO_REPORT_PRICE, REPORT_LIST_PRICE, won, usd, REPORT_PRICE_USD } from "@/lib/billing/pricing";
import { localePath, type Locale } from "@/lib/i18n/locale";
import { uiText } from "@/lib/i18n/ui";
import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, claimIfGuest, loadKey, ApiError, type ResultResponse, type ResultPage, type ResultCard, type ResultChallenge, type ResultChallengeDay } from "@/lib/client/api";
import { getAccessToken } from "@/lib/supabase/browser";
import { clean, fill } from "@/lib/client/text";
import { cardImg } from "@/lib/client/cardImage";
import { splitTeaser, parseBlocks, parseInline, type Block, type Inline, type ParseOpts } from "@/lib/client/pageBlocks";
import type { Copy } from "./TarotFlow";
import { SafetyScreen, useHelplines } from "./SafetyScreen";
import { fillHelplinesDeep } from "@/lib/safety/helplinesEn";
import { ShareSheet } from "./share/ShareSheet";
import { preloadKakao, shareKakaoCard } from "@/lib/client/kakaoShare";
import { currentSharePromo, shareCard } from "@/lib/client/shareCard";
import { track } from "@/lib/client/track";
import KakaoTalkLogo from "./share/KakaoTalkLogo";
import AuthFooterLink from "./auth/AuthFooterLink";
import { EN_IMPRINT_URL, enLegalUrl } from "@/lib/legal/en";

const EN_RESULT_LINKS: [string, string][] = [
  [enLegalUrl("terms"), "Terms"],
  [enLegalUrl("privacy"), "Privacy"],
  [enLegalUrl("refund"), "Refunds"],
  [enLegalUrl("disclaimer"), "Disclaimer"],
  [EN_IMPRINT_URL, "Imprint"],
];
import { SceneArt } from "./SceneArt";
import { RESULT_PAGE_SCENE, withExtraPool, type SceneArtMap } from "@/lib/client/sceneArt";
import { Stars } from "./Cards";
import { Confetti } from "./NightFx";
import { WaitNotice } from "./WaitNotice";

// 결과 넘겨 보기 10쪽(v4.2 — 예전 11쪽에서 옛 8쪽이 빠짐). 화면 모양은 owner 시안 docs/design/result-swipe-preview-v4.html과 똑같이 맞춘다
// (CSS: app/result/[id]/result-v4.css, 줄 → 블록 규칙: lib/client/pageBlocks.ts).
// 결제 전 6~10쪽과 5쪽 결론 부분은 서버가 본문을 보내지 않는다 — 블러 아래 글은 데이터의 고정 예시(blur_samples)다.

type ViewCopy = Omit<Copy, "cta_chat">;
type Ready = Extract<ResultResponse, { status: "ready" }>;

// 쏘웰라 채팅(같은 계정) — 10쪽 버튼(결제 후에 열림).
const SOWELLA_URL = "https://app.ssolwellnesshouse.com/chat";
// 쏘웰라로 넘어갈 때 어느 타로 결과에서 왔는지 붙인다(owner 2026-10-26) — 쏘웰라가 같은 계정의 그 결과로 맞춤 인사를 하고 대화에 참고한다.
// 영문판(owner 2026-11-05): 영어 쏘웰라 = 쏘웰라 주소 + /en
// to: 쏘웰라 어느 화면으로 갈지 — chat(대화) · challenge(작심삼일 챌린지, owner 2026-11-26) · lantern(풍등). 쏘웰라는 result로 report.challenge를 읽는다.
type SowellaTo = "chat" | "challenge" | "lantern";
const SOWELLA_PATH: Record<SowellaTo, string> = { chat: SOWELLA_URL, challenge: "https://app.ssolwellnesshouse.com/challenge", lantern: "https://app.ssolwellnesshouse.com/lantern" };
const isSowellaTo = (x: unknown): x is SowellaTo => x === "chat" || x === "challenge" || x === "lantern";
const sowellaUrl = (id: string, locale: Locale = "ko", to: SowellaTo = "chat") => `${locale === "en" ? "https://app.ssolwellnesshouse.com/en/chat" : SOWELLA_PATH[to]}?from=tarot&result=${encodeURIComponent(id)}`;

// 카드 그림을 못 받으면 깨진 그림 아이콘 대신 빈 카드 틀만 남긴다(카드명은 옆 글자로 이미 보임).
function hideBroken(e: React.SyntheticEvent<HTMLImageElement>) {
  e.currentTarget.style.visibility = "hidden";
}

export default function ResultView({ id, copy, opts, initialPage = 1, locale = "ko" }: { id: string; copy: ViewCopy; opts: ParseOpts; initialPage?: number; locale?: Locale }) {
  const U = uiText(locale).result;
  // 영문 결과의 안전 안내(watch 줄·두려움 안내 박스)에 든 {crisis_line} 등을 접속 국가 번호로(모르면 국제 안내)
  const helplines = useHelplines(locale === "en");
  const [res, setRes] = useState<ResultResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nickname, setNickname] = useState("");

  useEffect(() => {
    try {
      const p = JSON.parse(sessionStorage.getItem("ssol_tarot_profile") ?? "null");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 저장된 닉네임으로 대기 문구를 한 번 채움
      if (p?.nickname) setNickname(p.nickname);
    } catch {
      /* 무시 */
    }
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const r = await api<ResultResponse>(`/api/tarot/session/${id}/result`, { key: loadKey(id) });
        if (stop) return;
        setRes(r);
        // 메타 광고 측정(owner 2026-11-16): 결과까지 봄 — 한국어 결과만, 결과 번호로 한 번만
        if (locale !== "en" && (r as { status?: string }).status === "ready") metaTrack("ViewContent", { content_name: "tarot_result" }, id);
        if (r.status === "preparing") timer = setTimeout(load, 1000);
      } catch (e) {
        if (stop) return;
        setError(
          e instanceof ApiError && e.status === 403
            ? U.noAccess
            : e instanceof ApiError
              ? e.message
              : uiText(locale).retryLater,
        );
      }
    };
    load();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 문구는 언어가 바뀌지 않는 한 같음
  }, [id]);

  const filled = useMemo(() => (res && locale === "en" ? fillHelplinesDeep(res, helplines) : res), [res, helplines, locale]);

  if (error) {
    return (
      <main className="dawn-bg flex min-h-dvh flex-col items-center justify-center gap-6 px-6 text-center">
        <p className="text-[15px] leading-relaxed">{error}</p>
        <Link href={localePath("/", locale)} className="rounded-full bg-navy px-6 py-3 text-[15px] text-white">
          {U.home}
        </Link>
      </main>
    );
  }
  if (!res || res.status === "preparing") {
    return (
      <main className="night-bg relative flex min-h-dvh items-center justify-center px-6">
        <Stars />
        <WaitNotice nickname={nickname} message={copy.loading.message} longWait={copy.loading.long_wait} longWaitSeconds={copy.loading.long_wait_seconds} lines={copy.loading.messages} />
      </main>
    );
  }
  if (res.status === "safety") return <SafetyScreen copy={copy} locale={locale} />;
  if (res.status === "drawing") {
    return (
      <main className="dawn-bg flex min-h-dvh flex-col items-center justify-center gap-6 px-6 text-center">
        <p className="text-[15px]">{U.notDrawn}</p>
        <Link href={localePath("/", locale)} className="rounded-full bg-navy px-6 py-3 text-[15px] text-white">
          {U.home}
        </Link>
      </main>
    );
  }
  return <Swipe id={id} r={(filled ?? res) as Ready} copy={copy} opts={opts} initialPage={initialPage} locale={locale} />;
}

// 쪽이 잠겨 있는지 — 세 번째 카드(4쪽)부터(owner 2026-11-02 시크릿). 예전 서버 응답(5쪽 일부 무료)도 그대로 그린다.
const isLocked = (p: ResultPage, paid: boolean) => !paid && p.page >= 4 && !p.free;

function Swipe({ id, r, copy, opts, initialPage, locale }: { id: string; r: Ready; copy: ViewCopy; opts: ParseOpts; initialPage: number; locale: Locale }) {
  const U = uiText(locale).result;
  const L = useCallback((path: string) => localePath(path, locale), [locale]);
  const rail = useRef<HTMLDivElement>(null);
  const [idx, setIdx] = useState(0);
  const [zoom, setZoom] = useState<{ src: string; alt: string; reversed: boolean } | null>(null);
  const [saved, setSaved] = useState(r.saved);
  const [msg, setMsg] = useState<string | null>(null);
  // 로그인 없이 본 결과(2026-10-26): 로그인한 상태로 이 화면이 열리면 이 브라우저의 결과를 자동으로 계정에 붙인다(따로 누를 버튼 없음).
  // 쏘웰라 버튼으로 로그인하러 갔다 온 경우(?go=sowella)는 붙인 뒤 바로 쏘웰라로 보낸다(쏘웰라는 계정에 붙은 결과만 읽는다).
  const [goSowella] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("go") === "sowella");
  const [goTo] = useState<SowellaTo>(() => {
    const t = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("to") : null;
    return isSowellaTo(t) ? t : "chat";
  });
  // 결제 직후 돌아온 경우(?opened=1): 4쪽 세 번째 카드를 그 자리에서 뒷면 → 앞면으로 뒤집는다(owner 2026-11-02)
  const [opened] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("opened") === "1");
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const ok = saved || (await claimIfGuest(id));
      if (cancelled) return;
      if (ok && !saved) setSaved(true);
      if (goSowella && ok) window.location.href = sowellaUrl(id, locale, goTo);
    })();
    return () => {
      cancelled = true;
    };
    // 처음 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [sharing, setSharing] = useState(false);
  const closeShare = useCallback(() => setSharing(false), []);
  // [공유하기]는 바로 카카오톡 카드 보내기(owner 2026-11-20). 카카오를 못 열 때(키·도메인 미등록·SDK 실패)만
  // 예전 공유 창(링크 복사·다른 앱)을 연다. 누르는 순간 바로 열리게 결과 화면에서 SDK를 미리 불러 둔다.
  // 결제 전(세 번째 카드 비밀)에는 첫 번째 카드(지나온 길)를 공유한다(owner 2026-11-20) — 세 번째 카드는 결제 뒤에만.
  const shareFirst = Boolean(r.cards[2]?.hidden);
  const shared = shareFirst ? r.cards[0] : r.cards[2];
  const canShare = locale === "ko" && Boolean(shared);
  useEffect(() => {
    if (canShare) preloadKakao();
  }, [canShare]);
  const shareNow = useCallback(async () => {
    track({ event: "share_click" });
    if (shared && (await shareKakaoCard(shareCard(copy.share_card, shared, Boolean(r.decision), undefined, shareFirst, currentSharePromo())))) {
      track({ event: "share", channel: "kakao" });
      return;
    }
    setSharing(true);
  }, [shared, shareFirst, r.decision, copy.share_card]);
  // 결과 쪽 맨 위 장면 그림 목록(빌드 때 만든 정적 목록). 못 받으면 그림 없이 그대로.
  const [sceneArt, setSceneArt] = useState<SceneArtMap | null>(null);
  useEffect(() => {
    fetch("/api/scene-art")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setSceneArt(withExtraPool(j))) // 결과 6·7쪽도 공용 후보를 섞는다(owner 2026-11-08)
      .catch(() => setSceneArt(null));
  }, []);
  const router = useRouter();
  const n = r.pages.length;

  const go = useCallback(
    (k: number) => {
      const el = rail.current;
      if (!el) return;
      el.scrollTo({ left: Math.max(0, Math.min(n - 1, k)) * el.clientWidth });
    },
    [n],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(idx + 1);
      if (e.key === "ArrowLeft") go(idx - 1);
      if (e.key === "Escape") setZoom(null);
    };
    const onResize = () => go(idx);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [go, idx]);

  // 쪽 도달 기록(owner 2026-12-03): 결과마다·쪽마다 이 탭에서 한 번만 숫자 1(결제한 결과는 '결제 후 N쪽'도). 결과 번호는 보내지 않는다.
  useEffect(() => {
    const page = r.pages[idx]?.page;
    if (page) track({ event: "page", page, paid: r.paid }, `${id}:${r.paid ? "p" : "u"}:${page}`);
  }, [idx, id, r.paid, r.pages]);

  // 쪽마다 자기 주소(owner 2026-10-21 "모든 페이지 개별 링크"): /result/{id}/{쪽}. 주소로 들어오면 그 쪽부터 보여 주고,
  // 넘길 때마다 주소만 바꾼다(replaceState — 뒤로 가기가 쪽마다 쌓이지 않게. Next가 주소 변경을 라우터와 맞춰 준다).
  useEffect(() => {
    const el = rail.current;
    const k = Math.max(0, Math.min(n - 1, initialPage - 1));
    if (el && k > 0) el.scrollTo({ left: k * el.clientWidth, behavior: "instant" });
    // 처음 한 번만 — 이후에는 사용자가 넘긴 쪽을 따른다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const path = L(`/result/${id}/${idx + 1}`);
    if (window.location.pathname !== path) window.history.replaceState(null, "", path);
  }, [id, idx, L]);

  // 스크롤 이벤트는 1초에 수십 번 온다 — 한 화면 그리기에 한 번만 계산(쪽 번호가 같으면 React가 다시 그리지 않음).
  const ticking = useRef(false);
  function onScroll() {
    const el = rail.current;
    if (!el || ticking.current) return;
    ticking.current = true;
    requestAnimationFrame(() => {
      ticking.current = false;
      setIdx(Math.round(el.scrollLeft / el.clientWidth));
    });
  }

  async function save() {
    setMsg(null);
    if (saved) {
      setMsg(U.savedAlready);
      return;
    }
    try {
      if (!(await getAccessToken())) {
        // 로그인 안 돼 있으면 로그인 화면으로 — 로그인 뒤 이 결과로 돌아오면 자동으로 저장된다.
        router.push(`${L("/login")}?next=${encodeURIComponent(L(`/result/${id}/${idx + 1}`))}`);
        return;
      }
      await api(`/api/tarot/session/${id}/claim`, { key: loadKey(id), body: {} });
      setSaved(true);
      setMsg(U.savedNow);
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : uiText(locale).retryLater);
    }
  }

  function retry() {
    try {
      const p = JSON.parse(sessionStorage.getItem("ssol_tarot_profile") ?? "null");
      sessionStorage.setItem("ssol_tarot_again", JSON.stringify({ nickname: p?.nickname ?? r.nickname, experience: p?.experience ?? "returning" }));
    } catch {
      /* 무시 — 처음부터 시작 */
    }
    router.push(L("/"));
  }

  // 쪽 본문(줄 해석 포함)은 결과가 바뀔 때만 다시 그린다 — 넘길 때마다 모든 쪽을 다시 해석하지 않게.
  // [결제하고 이어 읽기] → 결제 화면(/checkout/{id}?page=쪽). 결제가 끝나면 누른 그 쪽으로 돌아온다.
  // 카카오페이가 켜져 있고 로그인돼 있으면 결제 화면을 거치지 않고 바로 카카오페이 결제창으로(owner 2026-11-18 "왜 전체 리포트 결제로 갔다가 연결되는지").
  // 로그인 전이면 로그인 → /checkout이 곧바로 카카오페이로 넘긴다.
  const [payBusy, setPayBusy] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const pay = useCallback(
    async (page: number) => {
      const checkout = `${L(`/checkout/${id}`)}?page=${page}`;
      if (!(locale !== "en" && r.kakaopay === true)) return router.push(checkout);
      // 로그인 없이도 결제(owner 2026-11-18) — 결과 접근 키가 이 브라우저에 없으면(다른 기기에서 연 결과 등) 로그인으로
      if (!(await getAccessToken()) && !loadKey(id)) return router.push(`${L("/login")}?next=${encodeURIComponent(checkout)}`);
      setPayError(null);
      setPayBusy(true);
      metaTrack("InitiateCheckout", { content_name: "tarot_full_report", currency: "KRW" }, id);
      try {
        const res = await startKakaoPay(id, page);
        if (res) window.location.replace(`${L(`/result/${res.comp}/${page}`)}?opened=1`); // 무료 열람 계정
        // 그 밖에는 카카오페이로 이동 중 — 버튼은 '이동하고 있어요' 그대로
      } catch (e) {
        if (e instanceof ApiError && e.status === 409 && /이미 결제/.test(e.message)) return window.location.reload();
        if (e instanceof ApiError && e.needLogin) return router.push(`${L("/login")}?next=${encodeURIComponent(checkout)}`);
        setPayError(e instanceof ApiError ? e.message : "카카오페이 결제를 시작하지 못했어요. 잠시 후 다시 시도해 주세요.");
        setPayBusy(false);
      }
    },
    [router, id, L, locale, r.kakaopay],
  );
  // [쏘웰라와 이어서 이야기하기]: 로그인 전이면 로그인 → 이 결과로 돌아와 자동 저장 → 쏘웰라(위 goSowella)
  // 9쪽 챌린지·10쪽 풍등 버튼도 같은 길(쏘웰라가 계정에 붙은 결과의 report.challenge를 읽으므로 먼저 저장)
  const chat = useCallback(
    async (page: number, to: SowellaTo = "chat") => {
      if (await getAccessToken()) window.location.href = sowellaUrl(id, locale, to);
      else router.push(`${L("/login")}?next=${encodeURIComponent(`${L(`/result/${id}/${page}`)}?go=sowella${to === "chat" ? "" : `&to=${to}`}`)}`);
    },
    [router, id, L, locale],
  );
  const ctx: Ctx = useMemo(() => ({ id, r, copy, opts, openZoom: setZoom, pay, payBusy, payError, chat, opened, locale }), [id, r, copy, opts, pay, payBusy, payError, chat, opened, locale]);
  const thirdHidden = Boolean(r.cards[2]?.hidden);

  return (
    <div className="tv4">
      <div className="phone">
        <div className="dots" aria-hidden>
          {r.pages.map((p, k) => (
            <i key={p.page} className={`${k === idx ? "on" : ""} ${isLocked(p, r.paid) ? "lock" : ""}`} />
          ))}
        </div>
        <div className="rail" ref={rail} onScroll={onScroll}>
          {r.pages.map((p) => (
            <section className="page" key={p.page} aria-label={`${p.page} / ${n} ${p.title}`}>
              <header className="ph">
                <span className="no">
                  {p.page} / {n}
                </span>
                <h1>{p.title}</h1>
              </header>
              <div className="pbody">
                {/* 9쪽 = 작심삼일 챌린지 배너(그림 대신, owner 2026-11-26) · 결제 후 10쪽은 쏘웰라 대화 그림이 맨 위(그림 없음) */}
                {p.page === 9 && ctx.locale !== "en" ? (
                  <ChallengeBanner ctx={ctx} />
                ) : sceneArt && RESULT_PAGE_SCENE[p.page] && !p.chat && (
                  <SceneArt map={sceneArt} id={RESULT_PAGE_SCENE[p.page]!} className="scene" sizes="(max-width: 400px) 92vw, 364px" reserve />
                )}
                <PageBody p={p} ctx={ctx} />
                {/* 공유·저장 버튼은 무료 마지막 쪽(3쪽 고민 풀어보기)부터(owner 2026-11-20, 예전엔 4쪽부터) */}
                {p.page >= 3 && (
                  <>
                    <div className="sharerow">
                      {/* 아스트로 하우스와 같은 두 버튼(owner 2026-10-21): 카카오 노랑 [SNS 공유하기] + 금색 [저장하기] */}
                      {/* 결제 전(세 번째 카드 비밀)에는 첫 번째 카드를 공유한다(owner 2026-11-20) */}
                      {/* 영문판 공유 화면은 3단계에서(카카오·네이버 블로그는 한국용) */}
                      {canShare && (
                        <button type="button" className="btn sns sm" onClick={() => void shareNow()}>
                          <KakaoTalkLogo size={24} />
                          {U.share}
                        </button>
                      )}
                      <button type="button" className="btn gold sm" onClick={save}>
                        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                          <path d="M6 3.5h12v17l-6-4.2-6 4.2z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                        </svg>
                        {U.save}
                      </button>
                    </div>
                    {msg && (
                      <p className="toast" role="status">
                        {msg}
                      </p>
                    )}
                    {/* 로그인 없이 결제한 리포트(owner 2026-11-18): 이 브라우저에서만 다시 열 수 있으니 계정에 저장하도록 권한다 */}
                    {locale !== "en" && r.paid && !saved && !msg && (
                      <p className="guestsave">
                        결제한 리포트는 지금 이 브라우저에서만 다시 볼 수 있어요. [저장하기]를 눌러 로그인하면 계정에 보관돼 어디서든 다시 볼 수 있어요.
                      </p>
                    )}
                  </>
                )}
                <div className="navrow">
                  {p.page > 1 && (
                    <button type="button" className="btn line" onClick={() => go(p.page - 2)}>
                      {p.back || copy.result.back_button}
                    </button>
                  )}
                  {p.next && (
                    <button type="button" className="btn fill" onClick={() => go(p.page)}>
                      {p.next} →
                    </button>
                  )}
                </div>
                {p.page === n && (
                  <button type="button" className="btn line" onClick={retry}>
                    {copy.result.retry}
                  </button>
                )}
                {/* v4.1 watch: 마지막 쪽 맨 아래 109 안내(결제 후에는 본문 끝에도 같은 줄이 있으니 그때는 한 번만) */}
                {p.fineprint && !(p.body ?? "").includes(p.fineprint) && <p className="fineprint">{p.fineprint}</p>}
                {(p.page === 1 || p.page === n) && <p className="fineprint">{copy.disclaimer}</p>}
                {locale === "ko" && <AuthFooterLink tone="dark" />}
                {/* 영문: 쪽마다 정책·사업자 정보 링크(owner 2026-11-08, 기획 08 문서 6장) */}
                {locale === "en" && (
                  <p className="pb-1 text-center text-[11.5px] leading-5 text-[#204870]/70">
                    {EN_RESULT_LINKS.map(([href, label], i) => (
                      <span key={href}>
                        {i > 0 && " · "}
                        <Link href={href} prefetch={false} className="underline">{label}</Link>
                      </span>
                    ))}
                  </p>
                )}
                {/* 테스트 소개 페이지(owner 2026-11-04, SEO) */}
                {locale === "ko" && (
                  <p className="pb-1 text-center text-[12px] text-[#204870]/70">
                    <Link href="/about" className="underline">{U.about}</Link>
                  </p>
                )}
              </div>
            </section>
          ))}
        </div>
        {/* 아래 ‹ 쪽 수 › 막대는 없앴다(owner 2026-10-21) — 쪽 이동은 각 쪽의 [돌아가기][다음으로]·옆으로 넘기기·위 점 표시로 */}
      </div>
      {shared && (
        <ShareSheet open={sharing} onClose={closeShare} copy={copy.share_card} third={shared} decision={Boolean(r.decision)} nickname={r.nickname} first={shareFirst} />
      )}
      <button type="button" className={`zoom ${zoom ? "on" : ""}`} onClick={() => setZoom(null)} aria-label={U.zoomClose} tabIndex={zoom ? 0 : -1}>
        {/* eslint-disable-next-line @next/next/no-img-element -- 시안과 같은 단순 확대(고정 크기 이미지) */}
        {zoom && <img {...cardImg(zoom.src, "min(70vw, 300px)")} alt={zoom.alt} className={zoom.reversed ? "rev180" : ""} />}
      </button>
    </div>
  );
}

type Ctx = { id: string; r: Ready; copy: ViewCopy; opts: ParseOpts; openZoom: (z: { src: string; alt: string; reversed: boolean }) => void; pay: (page: number) => void; payBusy?: boolean; payError?: string | null; chat: (page: number, to?: SowellaTo) => void; opened: boolean; locale: Locale };

const PageBody = memo(function PageBody({ p, ctx }: { p: ResultPage; ctx: Ctx }) {
  const { r, opts } = ctx;
  if (p.card) return <CardPage p={p} ctx={ctx} />;
  if (p.challenge && r.paid) return <ChallengeView c={p.challenge} p={p} ctx={ctx} />;
  if (p.chat && r.paid) return <SowellaView p={p} ctx={ctx} />;
  if (p.secret && !r.paid) return <SecretCard p={p} ctx={ctx} />;
  if (p.page === 5 && !r.paid && p.free) {
    // 5쪽: 메인 문구·첫 줄·카드별 한 줄까지 무료, 결론부터는 결제 후. 서버가 결론을 보내지 않으므로 블러 아래는
    // 데이터의 5쪽 전용 고정 예시(blur_samples.locked5 — 민준님 예시, 이 사용자 내용 아님).
    // 서버가 이 사람의 이름·카드 이름으로 바꿔 보낸 예시(p.blur)를 쓰고, 없으면(예전 서버) 데이터 원문.
    const l5 = ctx.copy.result.blur_samples.locked5 as unknown;
    const sample = p.blur ?? (l5 && typeof l5 === "object" ? (l5 as { text: string }).text : (l5 as string | null)); // v2.3.2: {note, text}
    return (
      <>
        <Blocks blocks={parseBlocks(p.free, opts)} ctx={ctx} />
        <Lock blur={sample} ctx={ctx} page={p.page} />
      </>
    );
  }
  if (isLocked(p, r.paid)) {
    return (
      <>
        {/* 잠긴 쪽 예고는 모두 굵게(owner 2026-11-02 — 예전엔 6쪽만) */}
        {p.teaser && (
          <p className="teaser font-bold">
            {splitTeaser(p.teaser).map((l, i) => (
              <span key={i} className="block">
                {l}
              </span>
            ))}
          </p>
        )}
        <Lock blur={p.blur ?? null} ctx={ctx} page={p.page} />
      </>
    );
  }
  return <Blocks blocks={parseBlocks(p.body, p.page === 6 ? { ...opts, splitLong: true } : opts)} ctx={ctx} />;
});

// ── 9쪽 작심삼일 챌린지 · 10쪽 쏘웰라 대화 화면(owner 2026-11-26) ──
type ChallengeUi = { challenge_alt?: string; challenge_cta?: string; chat_title?: string; lantern_alt?: string };
const challengeUi = (ctx: Ctx): ChallengeUi => ((ctx.copy.result as unknown as { challenge_ui?: ChallengeUi }).challenge_ui ?? {});

// 9쪽 맨 위 배너(쏘웰라 갓생러모임과 같은 그림) — 예전 장면 그림 자리
function ChallengeBanner({ ctx }: { ctx: Ctx }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/images/tarot/banners/challenge.webp" alt={challengeUi(ctx).challenge_alt ?? ""} width={1200} height={400} className="cbanner" loading="lazy" decoding="async" />
  );
}

function ChallengeView({ c, p, ctx }: { c: ResultChallenge; p: ResultPage; ctx: Ctx }) {
  const day = (d: ResultChallengeDay, big: boolean) => (
    <li key={d.key} className={`cday ${big ? "" : "later"}`}>
      <span className="clabel">{d.label}</span>
      {d.title && <b className="ctitle">{d.title}</b>}
      <p>{d.text}</p>
      {d.tie && <p className="ctie">{d.tie}</p>}
      {d.how && (
        <p className="chow">
          <b>{d.how_label ?? ""}</b> {d.how}
        </p>
      )}
      {d.home && (
        <p className="chome">
          {c.home_label}: {d.home}
        </p>
      )}
      {big && d.proof && (
        <p className="cproof">
          📷 {c.proof_label} · {d.proof}
        </p>
      )}
    </li>
  );
  return (
    <>
      <h3 className="storyhead">{c.heading}</h3>
      {c.pair && (
        <p>
          <b>{c.pair}</b>
        </p>
      )}
      <p>{c.sub}</p>
      <ol className="cdays">{c.days.slice(0, 3).map((d) => day(d, true))}</ol>
      <h4>{c.later_title}</h4>
      {c.later_how && <p className="chow">{c.later_how}</p>}
      <ol className="cdays">{c.days.slice(3).map((d) => day(d, false))}</ol>
      <p className="cnote">{c.skip}</p>
      <p className="cnote">{c.share}</p>
      <a
        className="btn fill"
        href={sowellaUrl(ctx.id, ctx.locale, "challenge")}
        onClick={(e) => {
          e.preventDefault();
          track({ event: "challenge_click" });
          ctx.chat(p.page, "challenge");
        }}
      >
        {challengeUi(ctx).challenge_cta ?? c.cta}
      </a>
    </>
  );
}

// 10쪽 순서(owner 2026-11-26): 기존 안내(제목 바로 밑) → 쏘웰라 대화 그림(쏘웰라 채팅 화면과 같은 모양·색) → 풍등 한 줄·배너 → [쏘웰라 3일 무료로 시작하기]
function SowellaView({ p, ctx }: { p: ResultPage; ctx: Ctx }) {
  const ui = challengeUi(ctx);
  const blocks = parseBlocks(p.body, ctx.opts);
  const at = blocks.findIndex((b) => b.type === "button");
  const before = at < 0 ? blocks : blocks.slice(0, at), after = at < 0 ? [] : blocks.slice(at);
  return (
    <>
      <Blocks blocks={before} ctx={ctx} />
      <div className="schat" aria-label={ui.chat_title ?? "쏘웰라"}>
        {(p.chat ?? []).map((m, i) => (
          <div key={i} className={`sbub ${m.from}`}>
            <p>{m.text}</p>
          </div>
        ))}
      </div>
      {p.lantern && (
        <>
          <p>
            <b>{p.lantern.line}</b>
          </p>
          <a
            className="lbanner"
            href={sowellaUrl(ctx.id, ctx.locale, "lantern")}
            onClick={(e) => {
              e.preventDefault();
              track({ event: "lantern_click" });
          ctx.chat(p.page, "lantern");
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/tarot/banners/lantern.webp" alt={p.lantern.alt} width={1200} height={400} loading="lazy" decoding="async" />
          </a>
        </>
      )}
      <Blocks blocks={after} ctx={ctx} />
    </>
  );
}

function Lock({ blur, ctx, page }: { blur: string | null; ctx: Ctx; page: number }) {
  return (
    <div className="lockwrap">
      {/* 고정 예시 문장(이 사용자의 내용 아님) — 화면 읽기 프로그램에는 숨김 */}
      <div className="blurred" aria-hidden>
        <Blocks blocks={parseBlocks(blur, ctx.opts)} ctx={ctx} />
      </div>
      <PayBox ctx={ctx} page={page} />
    </div>
  );
}

// 결제 전 4쪽: 세 번째 카드 뒷면(크게) + "앞으로 6개월과 ‘…’의 답이 이 카드에 있어요" + 결제 상자(owner 2026-11-02)
function SecretCard({ p, ctx }: { p: ResultPage; ctx: Ctx }) {
  return (
    <>
      <div className="card xl" aria-label={ctx.copy.result.secret3.hidden_alt} role="img">
        {/* eslint-disable-next-line @next/next/no-img-element -- 최적화 주소는 cardImg(getImageProps)로 직접 넣음 */}
        <img {...cardImg("/images/tarot/card-back.webp", "(max-width: 400px) 92vw, 364px")} alt="" decoding="async" />
      </div>
      {p.teaser && <p className="teaser font-bold">{p.teaser}</p>}
      {/* v2.3.2 "결제하면 이 자리에서 카드가 뒤집혀요." */}
      {p.note && <p className="teaser">{p.note}</p>}
      <PayBox ctx={ctx} page={p.page} standalone />
    </>
  );
}

/** 결제 상자 안 고객 후기 — 랭킹판처럼 세 줄이 보이고, 1.5초마다 한 줄씩 위로 올라가며 아래에서 다음 후기가 들어온다(owner 2026-11-08).
 *  순서는 화면을 열 때 한 번 섞고(첫 그림은 데이터 순서 — 서버·브라우저 화면이 같게) 끝까지 가면 처음부터 다시. 후기가 없으면 아무것도 안 그림. */
function ReviewRotator({ lines }: { lines?: string[] }) {
  const base = useMemo(() => (lines || []).filter(Boolean), [lines]);
  const [order, setOrder] = useState<string[]>(base);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const a = [...base];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    // 섞은 순서는 그림이 한 번 그려진 다음에 적용(서버 화면과 첫 그림이 같도록)
    const t0 = setTimeout(() => { setOrder(a); setTick(0); }, 0);
    const t = a.length > REVIEW_ROWS ? setInterval(() => setTick((n) => n + 1), REVIEW_MS) : undefined;
    return () => { clearTimeout(t0); if (t) clearInterval(t); };
  }, [base]);
  if (!order.length) return null;
  const n = order.length;
  const at = (k: number) => order[((k % n) + n) % n];
  const moving = n > REVIEW_ROWS && tick > 0;
  // 움직일 때는 맨 위로 빠져나갈 줄 하나를 더 그려 두고 한 칸 위로 밀어 올린다
  const rows = Array.from({ length: Math.min(n, REVIEW_ROWS) + (moving ? 1 : 0) }, (_, i) => at(tick - (moving ? 1 : 0) + i));
  return (
    <div className="reviews" aria-hidden="true">
      <div key={tick} className={moving ? "reviews-track up" : "reviews-track"}>
        {rows.map((t, i) => (
          <p key={i} className="review-row">“{t}”</p>
        ))}
      </div>
    </div>
  );
}
const REVIEW_MS = 1500;
const REVIEW_ROWS = 3;

function PayBox({ ctx, page, standalone = false }: { ctx: Ctx; page: number; standalone?: boolean }) {
  const c = ctx.copy.result;
  const promo = usePromo() === true;
  // 영문판은 US$1.99, 할인 없음(owner 2026-11-05)
  const priceLabel = ctx.locale === "en" ? usd(REPORT_PRICE_USD) : won(promo ? PROMO_REPORT_PRICE : REPORT_LIST_PRICE);
  const S3 = c.secret3 as { p4_cta?: string; p4_cta_kakaopay?: string; p4_pay_terms?: string };
  const kakao = ctx.locale !== "en" && ctx.r.kakaopay === true && Boolean(S3.p4_cta_kakaopay);
  return (
      <div className={standalone ? "pay standalone" : "pay"}>
        {/* 결정형이면 "세 장이 고른 쪽"이 가장 큰 결제 이유 — 데이터의 _decision 문구 */}
        <b>{ctx.r.decision ? c.paywall_title_decision : c.paywall_title}</b>
        {/* 문구 속 줄바꿈(\n)을 그대로(owner 2026-11-02) */}
        {/* 기본 안내 문단(paywall_body)은 화면에서 뺌(owner 2026-11-08) — 결정형 고민의 문단만 남김. 데이터 문구는 보관 */}
        {ctx.r.decision && <p className="whitespace-pre-line">{c.paywall_body_decision}</p>}
        {/* 지금 가격만(lib/billing/pricing.ts). 할인 표시는 결제 화면에서만(owner 2026-10-26). */}
        {/* 가격 줄: 데이터에 paywall_price_lead가 있으면 그 문장(owner 2026-11-08, 한국어판), 없으면 예전 '전체 리포트 {price}' */}
        <p className="price">{fill((c as { paywall_price_lead?: string }).paywall_price_lead || c.paywall_price, { price: priceLabel })}</p>
        {/* 실제 고객 후기를 하나씩 돌아가며(owner 2026-11-08, 데이터 paywall_reviews — 받은 문장 그대로) */}
        <ReviewRotator lines={(c as { paywall_reviews?: string[] }).paywall_reviews} />
        {/* 토스 결제(금액은 서버가 정함) → 서버 승인 확인 → 유료 리포트(D·E) 생성. 결제 전 유료 본문은 만들지 않는다. */}
        {/* 4쪽(세 번째 카드 뒷면) 결제 버튼은 '카드 뒤집고 결과 보기'(v2.3.4 secret3.p4_cta, owner 2026-11-05 승인). 가격은 위 줄에 그대로. */}
        {/* 카카오페이가 켜져 있으면(owner 2026-11-18, 모든 결제 상자): 카카오페이 색 버튼 + 가운데 카카오페이 아이콘 + 아래 작은 글씨 동의 안내.
            누르면 주문서 없이 바로 카카오페이로 이동(/checkout이 곧바로 넘겨 줌) */}
        {kakao ? (
          <>
            <button type="button" className="btn fill kakaopay" disabled={ctx.payBusy} onClick={() => ctx.pay(page)}>
              <KakaoPayMark />
              <span>{ctx.payBusy ? "카카오페이로 이동하고 있어요…" : S3.p4_cta_kakaopay}</span>
            </button>
            {ctx.payError && (
              <p className="payerr" role="alert">
                {ctx.payError}
              </p>
            )}
            {S3.p4_pay_terms && <PayTerms text={S3.p4_pay_terms} />}
          </>
        ) : (
          <button type="button" className="btn fill" onClick={() => ctx.pay(page)}>
            {standalone && S3.p4_cta ? S3.p4_cta : fill(c.paywall_button, { price: priceLabel })}
          </button>
        )}
      </div>
  );
}

// 카카오페이 표시(검정 말풍선 + pay) — 카카오페이 노란 버튼 가운데에 넣는다
function KakaoPayMark() {
  return (
    <span className="kpmark" aria-label="카카오페이">
      <svg width="20" height="18" viewBox="0 0 20 18" aria-hidden="true">
        <path d="M10 0C4.48 0 0 3.52 0 7.86c0 2.8 1.86 5.26 4.66 6.65l-.95 3.5a.3.3 0 0 0 .46.33l4.1-2.72c.57.08 1.14.12 1.73.12 5.52 0 10-3.52 10-7.88S15.52 0 10 0Z" fill="#191919" />
      </svg>
      <b>pay</b>
    </span>
  );
}

// '결제 시 … {terms}과 {privacy}에 동의합니다.' — 두 자리를 약관·방침 링크로(새 창)
function PayTerms({ text }: { text: string }) {
  const parts = text.split(/(\{terms\}|\{privacy\})/);
  return (
    <small className="payterms">
      {parts.map((t, i) =>
        t === "{terms}" ? (
          <a key={i} href="/legal#terms" target="_blank" rel="noopener">이용약관</a>
        ) : t === "{privacy}" ? (
          <a key={i} href="/legal#privacy" target="_blank" rel="noopener">개인정보 처리방침</a>
        ) : (
          <span key={i}>{t}</span>
        ),
      )}
    </small>
  );
}

function CardPage({ p, ctx }: { p: ResultPage; ctx: Ctx }) {
  const c = p.card!;
  const src = `/images/tarot/${c.image}`;
  const U = uiText(ctx.locale).result;
  const alt = `${c.name} — ${c.character}${c.reversed ? ` (${U.reversed})` : ""}`;
  return (
    <>
      <button type="button" className="card xl" onClick={() => ctx.openZoom({ src, alt, reversed: c.reversed })} aria-label={`${alt} ${U.zoom}`}>
        {p.page === 4 && ctx.opened ? (
          // 결제 직후: 뒷면으로 먼저 그린 뒤 그 자리에서 앞면으로 뒤집는다(owner 2026-11-02)
          <>
            <FlipReveal back="/images/tarot/card-back.webp" front={src} alt={alt} reversed={c.reversed} />
            {/* 결제 뒤 뒤집히는 순간 색종이 한 번(owner 2026-11-29) */}
            <Confetti once fixed />
          </>
        ) : (
          <>
            {/* 2~4쪽은 처음엔 옆으로 밀려 있는 쪽이라 늦게 불러온다(넘겨 갈 때 받음) */}
            {/* eslint-disable-next-line @next/next/no-img-element -- 최적화 주소는 cardImg(getImageProps)로 직접 넣음 */}
            <img {...cardImg(src, "(max-width: 400px) 92vw, 364px")} alt={alt} loading="lazy" decoding="async" className={c.reversed ? "rev180" : ""} onError={hideBroken} />
          </>
        )}
      </button>
      <div className="cardinfo">
        <p className="cname">
          <b>{c.name}</b> <span className="ch">{c.reversed ? `${c.character} · ${U.reversed}` : c.character}</span>
        </p>
        <p className="kw">
          {c.keywords.map((k) => (
            <span key={k}>#{k}</span>
          ))}
        </p>
        {c.arcana && <p className="arc">{U.arcana} · {c.arcana}</p>}
      </div>
      {/* 1쪽 안내 문단 — '카드는 이렇게 말해요' 위(owner 2026-11-02) */}
      {p.intro && <CardIntro text={p.intro} />}
      {p.saysTitle && <h3 className="storyhead">{p.saysTitle}</h3>}
      {(p.says ?? []).map((s, i) =>
        c.reversed && i === 0 ? (
          <p key={i} className="revsay">
            <span className="revlab">{U.reversed}</span>
            <Inl inline={parseInline(s)} />
          </p>
        ) : (
          <p key={i}>
            <Inl inline={parseInline(s)} />
          </p>
        ),
      )}
      {p.question && <h3 className="storyhead">{p.question}</h3>}
      <Blocks blocks={parseBlocks(p.body, ctx.opts)} ctx={ctx} />
    </>
  );
}

// 1쪽 안내 문단: 첫 문장("…님의 타로 결과를 알려드리겠습니다.")은 굵게 + 남색(owner 2026-11-02)
function CardIntro({ text }: { text: string }) {
  const m = text.match(/^(.+?[.?!])\s+([\s\S]+)$/);
  return (
    <p className="cardintro">
      {m ? (
        <>
          <b>{m[1]}</b> {m[2]}
        </>
      ) : (
        <b>{text}</b>
      )}
    </p>
  );
}

const FLIP_DELAY_MS = 700;
function FlipReveal({ back, front, alt, reversed }: { back: string; front: string; alt: string; reversed: boolean }) {
  const [flipped, setFlipped] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setFlipped(true), FLIP_DELAY_MS);
    return () => clearTimeout(t);
  }, []);
  return (
    <span className="flip-scene block w-full">
      <span className={`flip-card block aspect-[2/3] w-full ${flipped ? "is-flipped" : ""}`}>
        <span className="flip-face block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img {...cardImg(back, "(max-width: 400px) 92vw, 364px")} alt="" className="h-full w-full" />
        </span>
        <span className="flip-face flip-front block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img {...cardImg(front, "(max-width: 400px) 92vw, 364px")} alt={alt} className={`h-full w-full ${reversed ? "rev180" : ""}`} onError={hideBroken} />
        </span>
      </span>
    </span>
  );
}

function Inl({ inline }: { inline: Inline }) {
  return (
    <>
      {inline.map((s, i) => (s.bold ? <b key={i}>{s.text}</b> : <Fragment key={i}>{s.text}</Fragment>))}
    </>
  );
}

const ARROW = { up: "↗", flat: "→", down: "↘" } as const;

function Blocks({ blocks, ctx }: { blocks: Block[]; ctx: Ctx }) {
  return (
    <>
      {blocks.map((b, i) => {
        switch (b.type) {
          case "headline":
            return (
              <h2 key={i} className="headline">
                {b.lines.map((l, j) => (
                  <Fragment key={j}>
                    {j > 0 && <br />}
                    {l}
                  </Fragment>
                ))}
              </h2>
            );
          case "sub":
            // 바로 앞이 굵은 요약 줄이면 구분선은 요약 줄 위에 그렸다 — 소제목에는 다시 긋지 않는다
            return <h4 key={i} className={blocks[i - 1]?.type === "sum" ? "after-sum" : undefined}>{b.text}</h4>;
          case "story":
            return (
              <h3 key={i} className="storyhead">
                {b.text}
              </h3>
            );
          case "lead":
            return (
              <p key={i} className="readlead">
                <Inl inline={b.inline} />
              </p>
            );
          case "sec":
            return (
              <h3 key={i} className="sec">
                {b.text}
              </h3>
            );
          case "sum":
            // 굵은 요약 줄 바로 뒤에 소제목이 오면, 요약 줄이 그 소제목의 머리말로 보이도록 점선 구분선을 요약 줄 위로 올린다(owner 2026-10-22)
            return blocks[i + 1]?.type === "sub" ? (
              <Fragment key={i}>
                <hr className="sumdiv" />
                <p className="sum">
                  <b>{b.text}</b>
                </p>
              </Fragment>
            ) : (
              <p key={i} className="sum">
                <b>{b.text}</b>
              </p>
            );
          case "list":
            return (
              <ul key={i} className="plain">
                {b.items.map((it, j) => (
                  <li key={j}>
                    <Inl inline={it} />
                  </li>
                ))}
              </ul>
            );
          case "bridge":
            return (
              <p key={i} className="bridge">
                {b.text}
              </p>
            );
          case "item":
            // 시안은 <ul><li><b>제목</b></li><p>…</p></ul>(목록 점은 제목에만). 같은 모양을 올바른 HTML로.
            return (
              <ul key={i}>
                <li>
                  <b>{b.title}</b>
                </li>
                {b.body && (
                  <li style={{ listStyle: "none", marginBottom: 0 }}>
                    <p>
                      <Inl inline={b.body} />
                    </p>
                  </li>
                )}
              </ul>
            );
          case "fine":
            return (
              <p key={i} className="fineprint">
                {b.text}
              </p>
            );
          case "map":
            return (
              <div key={i} className="rmap">
                <div className="mrow">
                  {b.cells.map((c, j) => (
                    <Fragment key={j}>
                      {j > 0 && <span className="marr">›</span>}
                      <div className={`mcell ${c.dir}`}>
                        <span className="mpos">{c.position}</span>
                        <b>{c.name}</b>
                        <span className="mrev">{c.reversed ? uiText(ctx.locale).result.reversed : uiText(ctx.locale).result.upright}</span>
                        <span className="mforce">
                          {ARROW[c.dir]} {c.force}
                        </span>
                      </div>
                    </Fragment>
                  ))}
                </div>
              </div>
            );
          case "button":
            return (
              <a
                key={i}
                className="btn fill"
                href={sowellaUrl(ctx.id)}
                onClick={(e) => {
                  e.preventDefault();
                  track({ event: "sowella_click" });
          ctx.chat(ctx.r.pages.length); // 쏘웰라 쪽은 마지막 쪽
                }}
              >
                {b.text}
              </a>
            );
          case "strip":
            return <Strip key={i} cards={ctx.r.cards} ctx={ctx} />;
          case "mini":
            return (
              <div key={i} className="mini">
                <span className="pos">{b.position}</span>
                <b>{b.name}</b> <small>{b.reversed ? `${b.character} · ${uiText(ctx.locale).result.reversed}` : b.character}</small>
              </div>
            );
          case "kw":
            return (
              <p key={i} className="kw">
                {b.tags.map((t) => (
                  <span key={t}>#{t}</span>
                ))}
              </p>
            );
          default:
            return (
              <p key={i}>
                <Inl inline={b.inline} />
              </p>
            );
        }
      })}
    </>
  );
}

function Strip({ cards, ctx }: { cards: ResultCard[]; ctx: Ctx }) {
  return (
    <>
      <div className="strip">
        {cards.map((c) => {
          if (c.hidden)
            return (
              <span key={c.id} className="card sm" role="img" aria-label={ctx.copy.result.secret3.hidden_alt}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img {...cardImg(c.image, "(max-width: 400px) 30vw, 120px")} alt="" fetchPriority="high" />
              </span>
            );
          const alt = `${c.name} — ${c.character}${c.reversed ? ` (${uiText(ctx.locale).result.reversed})` : ""}`;
          return (
            <button type="button" key={c.id} className="card sm" onClick={() => ctx.openZoom({ src: c.image, alt, reversed: c.reversed })} aria-label={`${alt} ${uiText(ctx.locale).result.zoom}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img {...cardImg(c.image, "(max-width: 400px) 30vw, 120px")} alt={alt} fetchPriority="high" className={c.reversed ? "rev180" : ""} onError={hideBroken} />
              {c.reversed && <span className="revtag" style={{ display: "block" }}>{uiText(ctx.locale).result.reversed}</span>}
            </button>
          );
        })}
      </div>
      <p className="hint">{ctx.copy.result_cards.hint}</p>
      {ctx.r.notice && (
        <div className="notice" role="note">
          {ctx.r.notice.split("\n\n").map((t, i) => (
            <p key={i}>{clean(t)}</p>
          ))}
        </div>
      )}
    </>
  );
}

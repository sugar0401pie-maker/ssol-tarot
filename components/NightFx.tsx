// 밤 화면 효과(owner 2026-11-29 — 배경·효과 묶음 "타로하우스 배경·효과", 화면마다 서로 다른 효과).
// 그림: public/images/tarot/fx/ (night-sky 배경은 CSS .night-bg::before). 모두 장식이라 화면 읽기에서 숨김, 누를 수 없음.
// 움직임 줄이기 설정이면 움직이지 않고 그 자리에 가만히(globals.css).
// 위치·크기는 고정 값(렌더마다 같게 — Math.random을 쓰면 서버·브라우저 그림이 달라 깜빡임).

type Spot = { x: number; y: number; s: number; img: 1 | 2 | 3; d: number };

// 반짝이 별(배경에 계속) — 화면마다 다른 자리
const SPARKLES: Record<string, Spot[]> = {
  intro: [{ x: 8, y: 12, s: 34, img: 1, d: 0 }, { x: 86, y: 8, s: 22, img: 2, d: 1.2 }, { x: 78, y: 36, s: 28, img: 3, d: 2.1 }, { x: 14, y: 48, s: 18, img: 2, d: 0.6 }],
  welcome: [{ x: 6, y: 20, s: 26, img: 3, d: 0.3 }, { x: 90, y: 30, s: 30, img: 1, d: 1.5 }, { x: 12, y: 70, s: 18, img: 2, d: 2.4 }],
  experience: [{ x: 88, y: 14, s: 24, img: 2, d: 0 }, { x: 10, y: 38, s: 30, img: 1, d: 1.1 }, { x: 84, y: 64, s: 20, img: 3, d: 2 }],
  first_time: [{ x: 50, y: 6, s: 32, img: 3, d: 0.4 }, { x: 8, y: 54, s: 22, img: 2, d: 1.6 }, { x: 90, y: 58, s: 22, img: 2, d: 2.6 }],
  worry: [{ x: 90, y: 10, s: 22, img: 1, d: 0.8 }, { x: 6, y: 32, s: 20, img: 2, d: 1.9 }],
  shuffle: [{ x: 10, y: 10, s: 26, img: 3, d: 0 }, { x: 88, y: 22, s: 20, img: 2, d: 1 }, { x: 16, y: 62, s: 22, img: 1, d: 2 }, { x: 84, y: 70, s: 28, img: 3, d: 0.5 }],
  draw: [{ x: 6, y: 8, s: 22, img: 2, d: 0.2 }, { x: 92, y: 12, s: 22, img: 2, d: 1.4 }],
  reveal: [{ x: 50, y: 4, s: 36, img: 3, d: 0 }, { x: 10, y: 30, s: 24, img: 1, d: 0.8 }, { x: 88, y: 34, s: 24, img: 1, d: 1.6 }],
  loading: [{ x: 14, y: 16, s: 24, img: 1, d: 0.3 }, { x: 84, y: 20, s: 30, img: 3, d: 1.3 }, { x: 50, y: 78, s: 20, img: 2, d: 2.2 }],
  default: [{ x: 10, y: 10, s: 24, img: 1, d: 0 }, { x: 88, y: 18, s: 20, img: 2, d: 1.2 }, { x: 80, y: 60, s: 22, img: 3, d: 2.2 }],
};

export function Sparkles({ screen = "default" }: { screen?: string }) {
  const spots = SPARKLES[screen] ?? SPARKLES.default;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {spots.map((p, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={i} src={`/images/tarot/fx/star-${p.img}.webp`} alt="" className="fx-sparkle" style={{ left: `${p.x}%`, top: `${p.y}%`, width: p.s, height: p.s, animationDelay: `${p.d}s` }} />
      ))}
    </div>
  );
}

// 은은한 별빛 겹(배경 위 한 장 — 천천히 밝아졌다 흐려짐)
export function Starlight() {
  // eslint-disable-next-line @next/next/no-img-element
  return <img aria-hidden src="/images/tarot/fx/starlight.webp" alt="" className="fx-starlight pointer-events-none fixed inset-0 h-full w-full object-cover" />;
}

// 금빛 리본(천천히 흔들림) — 첫 화면은 위쪽 양옆, 다 뽑음 화면은 축하용
export function Ribbons({ kind }: { kind: "intro" | "celebrate" }) {
  const list =
    kind === "intro"
      ? [{ img: 1, cls: "fx-ribbon left-[-22%] top-[0.5%] w-[54%] max-w-[260px]", d: 0 }, { img: 3, cls: "fx-ribbon right-[-6%] top-[10%] w-[22%] max-w-[110px]", d: 1.4 }]
      : // 다 뽑음 화면은 위쪽에 제목·카드 자리 이름이 있어 리본을 버튼 아래 빈 곳으로(owner 2026-11-29 "글자를 가림")
        [{ img: 2, cls: "fx-ribbon left-[-14%] top-[62%] w-[46%] max-w-[230px]", d: 0 }, { img: 1, cls: "fx-ribbon right-[-18%] top-[70%] w-[56%] max-w-[280px] scale-x-[-1]", d: 0.8 }];
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {list.map((r, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={i} src={`/images/tarot/fx/ribbon-${r.img}.webp`} alt="" className={`absolute h-auto ${r.cls}`} style={{ animationDelay: `${r.d}s` }} />
      ))}
    </div>
  );
}

// 색종이(위에서 떨어짐) — once면 한 번만 쏟아지고 끝(결제 뒤 카드 뒤집힘), 아니면 천천히 계속(다 뽑음 화면)
const CONFETTI: { x: number; img: number; s: number; d: number; t: number }[] = Array.from({ length: 18 }, (_, i) => ({
  x: (i * 37 + 7) % 96,
  img: (i % 6) + 1,
  s: 14 + ((i * 11) % 14),
  d: ((i * 0.37) % 2.4),
  t: 4.2 + ((i * 7) % 5) * 0.4,
}));
export function Confetti({ once = false, fixed = false }: { once?: boolean; fixed?: boolean }) {
  return (
    <div aria-hidden className={`pointer-events-none ${fixed ? "fixed" : "absolute"} inset-0 z-[5] overflow-hidden`}>
      {CONFETTI.map((c, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={i}
          src={`/images/tarot/fx/confetti-${c.img}.webp`}
          alt=""
          className={once ? "fx-confetti once" : "fx-confetti"}
          style={{ left: `${c.x}%`, width: c.s, animationDelay: `${once ? c.d * 0.4 : c.d}s`, animationDuration: `${once ? c.t * 0.7 : c.t}s` }}
        />
      ))}
    </div>
  );
}

// 화면별 조합(owner: 화면마다 서로 다른 효과)
export function NightFx({ screen }: { screen: string }) {
  return (
    <>
      {(screen === "worry" || screen === "loading" || screen === "shuffle") && <Starlight />}
      <Sparkles screen={screen} />
      {screen === "intro" && <Ribbons kind="intro" />}
      {screen === "reveal" && (
        <>
          <Ribbons kind="celebrate" />
          <Confetti />
        </>
      )}
    </>
  );
}

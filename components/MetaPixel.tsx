import { metaPixelId } from "@/lib/client/metaPixel";

// 메타(페이스북·인스타그램) 픽셀(owner 2026-11-16 — 메타 광고를 '랜딩 페이지 조회'로 최적화하려면 필요).
// 픽셀 ID = owner가 준 28980812814878410(코드 기본값, lib/client/metaPixel.ts) — Vercel 환경 변수 NEXT_PUBLIC_META_PIXEL_ID가 있으면 그 값.
// 기본 PageView는 픽셀이 화면 주소 바뀜(pushState)도 자동으로 센다. 고민 글·닉네임·이메일은 보내지 않는다.
//
// 페이지 맨 앞(<head>)에서 바로 실행(owner 2026-12-02): 예전(next/script afterInteractive)엔 화면 스크립트 약 450KB가
// 다 받아지고 실행된 뒤에야 픽셀이 붙어서, 인스타 앱 안 느린 회선에서 첫 화면을 보고 나간 사람이 '랜딩'으로 안 잡혔다.
// next/script의 beforeInteractive도 인라인 코드는 Next 스크립트를 기다리는 대기열(__next_s)에 들어가서 쓰지 않고,
// 메타 기본 코드처럼 평범한 <script>를 <head>에 둔다. 이 짧은 코드는 fbevents.js를 async로 붙이기만 해서 화면 그리기를 막지 않는다.
// 서버가 HTML에 그대로 넣는 코드라 브라우저가 읽는 즉시 한 번 실행되고, 화면이 살아난 뒤(hydration) 다시 실행되지 않는다.
export function MetaPixelHead() {
  const id = metaPixelId();
  if (!id) return null;
  const code = `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${id}');fbq('track','PageView');`;
  return <script id="meta-pixel" dangerouslySetInnerHTML={{ __html: code }} />;
}

// 자바스크립트가 꺼진 브라우저용(메타 기본 코드의 noscript 부분) — body 안에 둔다.
export default function MetaPixel() {
  const id = metaPixelId();
  if (!id) return null;
  return (
    <noscript>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img height="1" width="1" style={{ display: "none" }} alt="" src={`https://www.facebook.com/tr?id=${id}&ev=PageView&noscript=1`} />
    </noscript>
  );
}

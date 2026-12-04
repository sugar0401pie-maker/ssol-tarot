import { test } from "node:test";
import assert from "node:assert/strict";
import { PAGE_META, pageMeta } from "./pages.ts";
import { CARD_PAGES, hasForbidden } from "../cards/content.ts";

test("검색 문구 표: 공개 페이지 28곳, 카드 22장 모두 있음", () => {
  assert.equal(Object.keys(PAGE_META).length, 28);
  for (const p of ["/", "/about", "/tarot-shuffle", "/tarot-three-card", "/cards", "/legal"]) assert.ok(PAGE_META[p], p);
  for (const c of CARD_PAGES) assert.ok(PAGE_META[`/cards/${c.slug}`], c.slug);
});

test("검색 문구: 가격은 지금 가격으로(990원, 끝나는 날 없음 — owner 2026-11-21), 금지어 없음, 실천 약속 없음(카드 페이지)", () => {
  const nov = new Date("2026-11-16T12:00:00+09:00");
  const dec = new Date("2026-12-01T00:00:00+09:00");
  assert.equal(pageMeta("/", nov)!.title, "990원 타로 | 심리상담 전문 타로마스터가 풀어주는 소름돋는 타로 - 쏠 타로 하우스"); // owner 2026-12-04 Bing 문구표
  assert.ok(pageMeta("/", dec)!.description.includes("990원이면")); // owner 2026-11-21: 홈 설명은 990원 고정 문구(12-04 문구표로 문장만 바뀜)
  assert.ok(pageMeta("/", dec)!.ogDescription.includes("990원")); // 가격 자리도 12월 이후 990원(종료일 없음)
  for (const p of Object.keys(PAGE_META)) {
    for (const t of Object.values(pageMeta(p, dec)!)) {
      assert.ok(!t.includes("{price}"), `${p} ${t}`);
      assert.ok(!hasForbidden(t), `${p} ${t}`);
      if (p.startsWith("/cards")) assert.ok(!/실천까지 확인|오늘의 실천/.test(t), `${p} ${t}`);
    }
  }
  assert.ok(pageMeta("/cards/wheel-of-fortune")!.title.includes("운명의 수레바퀴"));
  assert.equal(pageMeta("/nope"), null);
  // owner 2026-12-04 Bing 문구표: 카드 설명은 카드 이름·정역방향 뜻이 맨 앞, 조사는 받침에 맞게('손'으로)
  for (const c of CARD_PAGES) assert.match(pageMeta(`/cards/${c.slug}`, dec)!.description, /^타로 .+ 카드\(.+\) 뜻: 정방향은 /, c.slug);
  assert.ok(pageMeta("/cards/the-magician", dec)!.description.includes("'여덟 갈래의 손'으로 그렸어요"));
});

test("첫 화면 링크 미리보기 = 48% 할인가 990원(owner 2026-12-03), 정가면 할인 표현 없음", () => {
  const m = pageMeta("/", new Date("2026-12-03T12:00:00+09:00"))!;
  assert.equal(m.ogTitle, "48% 할인가 990원에 보는 타로 | 쏠 타로 하우스");
  assert.match(m.ogDescription, /^이 링크로 들어오면 48% 할인가 990원에 타로를 볼 수 있어요\./);
  assert.ok(!/\{|\}/.test(m.ogTitle + m.ogDescription));
  const old = pageMeta("/", new Date("2026-10-01T12:00:00+09:00"))!;
  assert.equal(old.ogTitle, "1,900원에 보는 타로 | 쏠 타로 하우스");
  assert.ok(!old.ogDescription.includes("할인"));
});

test("2027 신년 테마 기간(2026-12-04 ~ 2027-01-31)에는 첫 화면 검색·미리보기 문구가 신년 문구, 끝나면 원래대로", () => {
  const m = pageMeta("/", new Date("2026-12-20T12:00:00+09:00"))!;
  assert.ok(m.title.startsWith("2027 신년 타로"));
  assert.ok(m.description.includes("2027년을 맞이해보세요"));
  assert.equal(m.ogTitle, "990원 신년 타로 | 쏠 타로 하우스");
  for (const t of Object.values(m)) for (const w of ["운세", "예언", "운명", "맞힌다"]) assert.ok(!t.includes(w), w);
  assert.ok(!pageMeta("/", new Date("2027-02-01T00:00:00+09:00"))!.title.includes("신년")); // 끝나면 평소 문구(Bing 대응 문구표)
  assert.ok(pageMeta("/about", new Date("2026-12-20T12:00:00+09:00"))!.title.includes("소개"));
});

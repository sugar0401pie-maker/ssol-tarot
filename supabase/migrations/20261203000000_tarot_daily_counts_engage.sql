-- =====================================================================
-- 쏠 타로 — 결과 화면 참여 기록(2026-12-03). Supabase SQL Editor에 전체를 붙여넣고 Run. 여러 번 실행해도 안전하다.
-- tarot_daily_counts에 항목을 더한다(숫자만 — 고민 글·사람 정보 없음):
--   page_1 ~ page_10            결과 N쪽에 처음 닿음(결과마다·쪽마다 한 번)
--   paid_page_4 ~ paid_page_10  결제한 결과에서 N쪽에 닿음
--   share_click                 [SNS 공유하기] 누름
--   share_kakao·share_link·share_device·share_blog·share_x·share_insta·share_youtube  공유 경로
--   share_visit                 공유 링크(utm_medium=share)로 들어온 방문
--   challenge_click             9쪽 [3일 챌린지 시작하기] 누름
--   sowella_click               10쪽 [쏘웰라 3일 무료로 시작하기] 누름
--   lantern_click               10쪽 풍등 배너 누름
-- 실행 전에는 이 숫자만 안 쌓이고(경고 로그) 서비스는 그대로 동작한다.
-- 보는 법: select day, metric, value from tarot_daily_counts where metric like 'page_%' or metric like 'share_%' or metric like '%_click' order by day desc, metric;
-- =====================================================================

alter table public.tarot_daily_counts drop constraint if exists tarot_daily_counts_metric_check;
alter table public.tarot_daily_counts add constraint tarot_daily_counts_metric_check
  check (
    metric in ('started', 'result', 'safety', 'paid', 'visit', 'embed_ok', 'embed_fallback',
               'share_click', 'share_kakao', 'share_link', 'share_device', 'share_blog', 'share_x', 'share_insta', 'share_youtube', 'share_visit',
               'challenge_click', 'sowella_click', 'lantern_click')
    or metric ~ '^(paid_)?page_([1-9]|10)$'
  );

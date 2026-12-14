-- Optional session markers. Preserve existing rows, eight-step funnel and old clients.
alter table yapme_analytics.launches
  add constraint launches_steps_v2 check (
    steps <@ array['open','upload','selected','setup','start','ready','export_start','export_done',
      'upload_error','edit_error','export_error','chat_revision','revision_error','ai_fallback',
      'draft_ready','draft_edit','draft_confirm','suggestion','materials']
    and cardinality(steps) between 1 and 19
  ) not valid;
alter table yapme_analytics.launches validate constraint launches_steps_v2;
alter table yapme_analytics.launches drop constraint launches_steps_check;
alter table yapme_analytics.launches rename constraint launches_steps_v2 to launches_steps_check;

-- Session-level conversion, not the number of unique storyboards.
-- No first_mode filter: users can enter the pilot after trying another mode.
create view yapme_analytics.storyboard with (security_invoker = true) as
with flags as (
  select day_utc,
    'suggestion'=any(steps) as suggested, 'materials'=any(steps) as picked,
    'draft_ready'=any(steps) as generated, 'draft_edit'=any(steps) as edited,
    'draft_confirm'=any(steps) as approved
  from yapme_analytics.launches
  where day_utc >= (now() at time zone 'UTC')::date - 29
    and steps && array['draft_ready','draft_edit','draft_confirm','suggestion','materials']
)
select coalesce(to_char(day_utc,'YYYY-MM-DD'),'За 30 дней') as "Период UTC",
  count(*) filter (where suggested) as "Взяли пример",
  count(*) filter (where picked) as "Выбрали материалы",
  count(*) filter (where generated) as "Получили раскадровку",
  count(*) filter (where edited) as "Внесли правки",
  count(*) filter (where approved) as "Подтвердили",
  count(*) filter (where generated and not approved) as "Пока без подтверждения",
  round(100.0 * count(*) filter (where generated and approved)
    / nullif(count(*) filter (where generated),0),1) as "От черновика к подтверждению, %"
from flags group by grouping sets ((),(day_utc))
order by day_utc desc nulls first;
revoke all on yapme_analytics.storyboard from public, anon, authenticated, service_role;

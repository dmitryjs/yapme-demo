-- Launch funnel only. No account IDs, session credentials, media, or chat data.
create schema yapme_analytics;
revoke all on schema yapme_analytics from public, anon, authenticated;
grant usage on schema yapme_analytics to service_role;

create table yapme_analytics.launches (
  fingerprint text primary key check (fingerprint ~ '^[0-9a-f]{64}$'),
  day_utc date not null default (now() at time zone 'UTC')::date,
  first_mode text check (first_mode in ('template','chat','grade')),
  reached integer not null check (reached between 1 and 8),
  steps text[] not null check (steps <@ array['open','upload','selected','setup','start','ready',
    'export_start','export_done','upload_error','edit_error','export_error','chat_revision','revision_error','ai_fallback']
    and cardinality(steps) between 1 and 14)
);
create index yapme_launch_day on yapme_analytics.launches(day_utc);
alter table yapme_analytics.launches enable row level security;
revoke all on yapme_analytics.launches from public, anon, authenticated;
grant select,insert,update,delete on yapme_analytics.launches to service_role;

-- The service role can only add to an existing path. Ignore identical retries,
-- late partial snapshots and replays without a live, signed Telegram launch.
create function public.yapme_track(
  p_proof text, p_session text, p_mode text, p_steps text[], p_reached integer
) returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  if not exists (
    select 1 from public.yapme_sessions where token_hash=p_proof and expires_at > now()
  ) then return false; end if;
  insert into yapme_analytics.launches as l (fingerprint,first_mode,steps,reached)
    values (p_session,p_mode,p_steps,p_reached)
  on conflict (fingerprint) do update set
    first_mode = coalesce(l.first_mode,excluded.first_mode),
    steps = array(select distinct unnest(l.steps || excluded.steps)),
    reached = greatest(l.reached,excluded.reached)
  where l.reached < excluded.reached or not (l.steps @> excluded.steps)
     or (l.first_mode is null and excluded.first_mode is not null);
  if found then
    delete from yapme_analytics.launches where day_utc < (now() at time zone 'UTC')::date - 29;
  end if;
  return true;
end;
$$;
revoke all on function public.yapme_track(text,text,text,text[],integer) from public,anon,authenticated;
grant execute on function public.yapme_track(text,text,text,text[],integer) to service_role;

-- Visible to project admins in Table Editor. No Data API access for clients.
create view public.yapme_funnel with (security_invoker = true) as
with stages(n, title) as (values
  (1,'Открыли студию'), (2,'Перешли к загрузке'), (3,'Выбрали видео'), (4,'Открыли настройки'),
  (5,'Запустили обработку'), (6,'Получили результат'), (7,'Начали экспорт'), (8,'Получили файл')
), counts as (
  select s.n, s.title, count(l.fingerprint) filter (where l.reached>=s.n) as sessions
  from stages s left join yapme_analytics.launches l on l.day_utc >= (now() at time zone 'UTC')::date - 29
  group by s.n,s.title
), compared as (
  select *,lag(sessions) over(order by n) as prev, max(sessions) over() as opened from counts
)
select n as "Шаг", title as "Этап", sessions as "Запуски", prev - sessions as "Потеряно",
  round(100.0*(prev-sessions)/nullif(prev,0),1) as "Потеряно, %",
  round(100.0*sessions/nullif(opened,0),1) as "Дошли от старта, %"
from compared order by n;

create view public.yapme_daily with (security_invoker = true) as
select day_utc as "Дата UTC", case first_mode when 'grade' then 'Цветокор' when 'chat' then 'Запрос'
  when 'template' then 'Шаблон' else 'Без режима' end as "Режим",
  count(*) as "Запуски",
  count(*) filter (where reached >= 5) as "Начали",
  count(*) filter (where reached >= 6) as "Готово",
  count(*) filter (where reached >= 8) as "Файл по воронке",
  count(*) filter (where 'export_done'=any(steps)) as "Все экспорты",
  count(*) filter (where 'chat_revision'=any(steps)) as "Правки в чате",
  count(*) filter (where 'upload_error'=any(steps)) as "Ошибка загрузки",
  count(*) filter (where 'edit_error'=any(steps)) as "Ошибка монтажа",
  count(*) filter (where 'export_error'=any(steps)) as "Ошибка экспорта",
  count(*) filter (where 'revision_error'=any(steps)) as "Ошибка правки",
  count(*) filter (where 'ai_fallback'=any(steps)) as "Резервная обработка"
from yapme_analytics.launches where day_utc >= (now() at time zone 'UTC')::date - 29
group by day_utc, first_mode order by day_utc desc, 2;
revoke all on public.yapme_funnel, public.yapme_daily from public,anon,authenticated,service_role;

-- Only the service at yapme-jobs can access these opaque records.
-- Request data stays in memory. Payload is a validated, AES-GCM sealed result.
create table public.yapme_ai_jobs (
  actor text not null check (actor ~ '^[0-9a-f]{64}$'),
  job text not null check (job ~ '^[0-9a-f]{64}$'),
  attempt int not null check (attempt in (1,2)),
  started timestamptz not null default now(),
  state text not null default 'running' check (state in ('running','done','failed')),
  payload text check (length(payload) <= 2200000),
  primary key (actor,job,attempt)
);
create index yapme_jobs_expiry on public.yapme_ai_jobs(started);
alter table public.yapme_ai_jobs enable row level security;
revoke all on public.yapme_ai_jobs from public,anon,authenticated;
grant select,insert,update,delete on public.yapme_ai_jobs to service_role;

create function public.yapme_ai_job(p_actor text,p_job text,p_op text,p_limit int,p_attempt int,p_payload text,p_ok boolean)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  j public.yapme_ai_jobs;
  v_attempt int := 1;
begin
  if p_op='finish' then
    update public.yapme_ai_jobs set state=case when p_ok then 'done' else 'failed' end,payload=p_payload
    where actor=p_actor and job=p_job and attempt=p_attempt and state='running' and p_payload is not null;
    return jsonb_build_object('state','saved','written',found);
  end if;
  if p_op not in ('poll','claim','retry') or p_limit not between 1 and 999 then
    raise exception 'invalid job operation';
  end if;
  if p_op<>'poll' then
    -- Serialise admission and quota accounting even across cold Vercel functions.
    perform pg_advisory_xact_lock(hashtextextended(p_actor, 0));
    delete from public.yapme_ai_jobs where actor=p_actor and started<=now()-interval '24 hours';
  end if;
  select * into j from public.yapme_ai_jobs where actor=p_actor and job=p_job
    and started>now()-interval '24 hours' order by attempt desc limit 1;
  if found then
    if j.state='running' and j.started < now()-interval '305 seconds' then
      j.state:='expired';
    end if;
    if p_op='retry' and j.attempt=1 and j.state in ('failed','expired') then
      v_attempt:=2;
    else
      return jsonb_build_object('state',j.state,'attempt',j.attempt,'payload',j.payload);
    end if;
  elsif p_op<>'claim' then
    return jsonb_build_object('state','missing');
  end if;
  if (select count(*) from public.yapme_ai_jobs where actor=p_actor) >= p_limit then
    return jsonb_build_object('state','limit');
  end if;
  insert into public.yapme_ai_jobs(actor,job,attempt) values (p_actor,p_job,v_attempt);
  return jsonb_build_object('state','claimed','attempt',v_attempt);
end;
$$;
revoke all on function public.yapme_ai_job(text,text,text,int,int,text,boolean) from public,anon,authenticated;
grant execute on function public.yapme_ai_job(text,text,text,int,int,text,boolean) to service_role;
create extension if not exists pg_cron;
select cron.schedule('yapme-ai-expiry','17 * * * *',
  $$delete from public.yapme_ai_jobs where started<=now()-interval '24 hours'$$);

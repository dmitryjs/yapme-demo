-- Access is limited to the Edge Function after verification of Telegram initData.
create table public.yapme_accounts (
  telegram_id bigint primary key check (telegram_id > 0),
  joined_at timestamptz not null default now()
);
create table public.yapme_items (
  owner_id bigint not null references public.yapme_accounts(telegram_id) on delete cascade,
  kind text not null check (kind in ('project','material','export','profile')),
  id text not null check (id ~ '^[A-Za-z0-9_-]{1,100}$'),
  updated bigint not null check (updated > 0),
  meta jsonb not null default '{}'::jsonb,
  payload jsonb not null,
  primary key(owner_id,kind,id)
);
create index yapme_catalog on public.yapme_items(owner_id,kind,updated desc);
create table public.yapme_access (
  owner_id bigint not null references public.yapme_accounts(telegram_id) on delete cascade,
  provider text not null check (provider='tribute'),
  external_id text not null,
  project_id text,
  valid_until timestamptz,
  revoked_at timestamptz,
  primary key(provider,external_id)
);
create index yapme_access_owner on public.yapme_access(owner_id);
alter table public.yapme_accounts enable row level security;
alter table public.yapme_items enable row level security;
alter table public.yapme_access enable row level security;
revoke all on public.yapme_accounts,public.yapme_items,public.yapme_access from public, anon, authenticated;
grant select,insert,update on public.yapme_accounts,public.yapme_items to service_role;
grant select on public.yapme_access to service_role;

-- An out-of-order upload cannot replace a more recent edit.
create function public.yapme_write(p_owner bigint,p_kind text,p_id text,p_updated bigint,p_meta jsonb,p_payload jsonb)
returns boolean language sql security invoker set search_path = '' as $$
  with saved as (
    insert into public.yapme_items as previous(owner_id,kind,id,updated,meta,payload)
    values (p_owner,p_kind,p_id,p_updated,p_meta,p_payload)
    on conflict(owner_id,kind,id) do update set
      updated=excluded.updated, meta=excluded.meta, payload=excluded.payload
      where previous.updated < excluded.updated
         or (previous.updated = excluded.updated and previous.payload = excluded.payload)
    returning 1
  ) select exists(select from saved);
$$;
revoke execute on function public.yapme_write(bigint,text,text,bigint,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.yapme_write(bigint,text,text,bigint,jsonb,jsonb) to service_role;

-- Chunks are immutable and scoped to one owner. No public object policies.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('yapme-private','yapme-private',false,5242880,array['application/octet-stream']);

create table public.yapme_sessions (
  token_hash text primary key,
  proof_hash text unique not null,
  owner_id bigint not null references public.yapme_accounts(telegram_id) on delete cascade,
  expires_at timestamptz not null default now() + interval '8 hours'
);
create index yapme_expires on public.yapme_sessions(expires_at);
create index yapme_sessions_owner on public.yapme_sessions(owner_id);
alter table public.yapme_sessions enable row level security;
revoke all on public.yapme_sessions from public,anon,authenticated;
grant insert,select,delete on public.yapme_sessions to service_role;

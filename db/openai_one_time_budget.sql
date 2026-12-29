-- Dedicated lifetime budget for the school evaluation fallback. No teacher data.
-- A single row, no automatic period rollover, no reset RPC.
create table public.openai_eval_budget_v1 (
  id text primary key check (id='one-time-v1'),
  cap_micros integer not null check (cap_micros=5000000),
  committed_micros integer not null default 0 check (committed_micros>=0 and committed_micros<=5000000),
  settled_micros integer not null default 0 check (settled_micros>=0 and settled_micros<=committed_micros),
  created_at timestamptz not null default now()
);
insert into public.openai_eval_budget_v1(id,cap_micros) values('one-time-v1',5000000);
create table public.openai_eval_reservations_v1 (
  id uuid primary key,
  reserved_micros integer not null check (reserved_micros between 1 and 600000),
  settled_micros integer check (settled_micros between 0 and reserved_micros),
  created_at timestamptz not null default now()
);
alter table public.openai_eval_budget_v1 enable row level security;
alter table public.openai_eval_reservations_v1 enable row level security;
revoke all on public.openai_eval_budget_v1,public.openai_eval_reservations_v1 from public,anon,authenticated,service_role;
grant select,update on public.openai_eval_budget_v1 to service_role;
grant select,insert,update on public.openai_eval_reservations_v1 to service_role;

create function public.reserve_openai_eval_v1(p_id uuid,p_micros integer) returns boolean
language plpgsql security invoker set search_path='' as $$
begin
  if p_id is null or p_micros is null or p_micros<1 or p_micros>600000 then return false; end if;
  update public.openai_eval_budget_v1 set committed_micros=committed_micros+p_micros
    where id='one-time-v1' and committed_micros<=cap_micros-p_micros;
  if not found then return false; end if;
  insert into public.openai_eval_reservations_v1(id,reserved_micros) values(p_id,p_micros);
  return true;
exception when unique_violation then
  -- The exception rolls back the preceding reservation increment.
  return false;
end $$;

create function public.settle_openai_eval_v1(p_id uuid,p_micros integer) returns boolean
language plpgsql security invoker set search_path='' as $$
declare held integer;
begin
  -- Keep lock ordering identical to reserve.
  perform 1 from public.openai_eval_budget_v1 where id='one-time-v1' for update;
  if not found then return false; end if;
  select reserved_micros into held from public.openai_eval_reservations_v1 where id=p_id and settled_micros is null for update;
  if not found or p_micros is null or p_micros<0 or p_micros>held then return false; end if;
  update public.openai_eval_reservations_v1 set settled_micros=p_micros where id=p_id;
  update public.openai_eval_budget_v1 set committed_micros=committed_micros-held+p_micros,settled_micros=settled_micros+p_micros where id='one-time-v1';
  return true;
end $$;
revoke all on function public.reserve_openai_eval_v1(uuid,integer),public.settle_openai_eval_v1(uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.reserve_openai_eval_v1(uuid,integer),public.settle_openai_eval_v1(uuid,integer) to service_role;

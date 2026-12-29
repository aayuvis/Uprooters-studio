-- Uprooters Club: how many visits, and what gets used. Paste this one file into Supabase → SQL Editor → Run.
-- It is safe to run again: the numbers stay. It keeps totals for each day and nothing about a person: no ids, no addresses, no emails.
-- The last line shows a code. It is the key to the numbers in Uprooters Studio. Running this again makes a new code and ends the old one.

create table if not exists public.usage_days (
  day date not null,
  kind text not null check (char_length(kind) between 1 and 12),
  name text not null check (char_length(name) between 1 and 48),
  n int not null default 0,
  primary key (day, kind, name)
);
-- One row: the code, scrambled. The code itself is not kept.
create table if not exists public.usage_key (
  one boolean primary key default true check (one),
  code text not null
);
alter table public.usage_days enable row level security;
alter table public.usage_key enable row level security;
revoke all on public.usage_days, public.usage_key from anon, authenticated;
grant select, insert, update on public.usage_days to service_role;
grant select on public.usage_key to service_role;

-- p_items: [["page","today"], ["open","1.4"]]. A day holds at most 2,000 different things, so nobody can fill the table.
create or replace function public.usage_add(p_items jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare d date := (now() at time zone 'America/Los_Angeles')::date;
declare full_up boolean := (select count(*) from public.usage_days u where u.day = d) >= 2000;
begin
  insert into public.usage_days as u (day, kind, name, n)
    select d, x ->> 0, x ->> 1, count(*)::int from jsonb_array_elements(p_items) x
    where not full_up or exists (select 1 from public.usage_days o where o.day = d and o.kind = x ->> 0 and o.name = x ->> 1)
    group by 2, 3 order by 2, 3
    on conflict (day, kind, name) do update set n = u.n + excluded.n;
end $$;

-- Null when the code is not right.
create or replace function public.usage_report(p_code text, p_days int) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  t date := (now() at time zone 'America/Los_Angeles')::date;
  len int := least(greatest(p_days, 1), 365);
  a date := t - len + 1;
  wk date := date_trunc('week', t)::date;
  mo date := date_trunc('month', t)::date;
begin
  if not exists (select 1 from public.usage_key k where k.code = encode(sha256(convert_to(p_code, 'UTF8')), 'hex')) then return null; end if;
  return jsonb_build_object(
    'today', t, 'from', a,
    'since', (select min(u.day) from public.usage_days u),
    'week', (select coalesce(sum(u.n), 0) from public.usage_days u where u.kind = 'visit' and u.name = 'week' and u.day >= wk),
    'month', (select coalesce(sum(u.n), 0) from public.usage_days u where u.kind = 'visit' and u.name = 'month' and u.day >= mo),
    'days', (select coalesce(jsonb_agg(jsonb_build_array(g.d, g.v, g.f) order by g.d), '[]') from (
      select s::date as d, coalesce(sum(u.n) filter (where u.name = 'day'), 0) as v, coalesce(sum(u.n) filter (where u.name = 'new'), 0) as f
      from generate_series(a::timestamp, t::timestamp, interval '1 day') s
      left join public.usage_days u on u.day = s::date and u.kind = 'visit' group by 1) g),
    'totals', (select coalesce(jsonb_agg(jsonb_build_array(z.kind, z.name, z.n, z.was) order by z.n desc, z.name), '[]') from (
      select u.kind, u.name, coalesce(sum(u.n) filter (where u.day >= a), 0) as n, coalesce(sum(u.n) filter (where u.day < a), 0) as was
      from public.usage_days u where u.day >= a - len group by 1, 2 order by 3 desc, 2 limit 1500) z)
  );
end $$;

create or replace function public.usage_new_code() returns text
language plpgsql security invoker set search_path = '' as $$
declare c text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12) || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
begin
  insert into public.usage_key (one, code) values (true, encode(sha256(convert_to(c, 'UTF8')), 'hex'))
    on conflict (one) do update set code = excluded.code;
  return c;
end $$;

revoke execute on function public.usage_add(jsonb) from public, anon, authenticated;
revoke execute on function public.usage_report(text, int) from public, anon, authenticated;
revoke execute on function public.usage_new_code() from public, anon, authenticated, service_role;
grant execute on function public.usage_add(jsonb) to service_role;
grant execute on function public.usage_report(text, int) to service_role;

select public.usage_new_code() as "Copy this code into Uprooters Studio";

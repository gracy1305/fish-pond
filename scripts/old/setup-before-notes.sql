-- Fish Pond: the shared pond.
-- Paste this whole file into Supabase's SQL Editor and press Run. Running it again is safe:
-- it never deletes a koi.

-- Every koi someone has left: which koi, which quote, and when. Nothing about who.
create table if not exists public.koi (
  id uuid primary key default gen_random_uuid(),
  koi text not null check (koi in ('kohaku', 'tancho', 'asagi', 'sanke', 'hi-utsuri', 'platinum', 'ogon', 'showa', 'shusui', 'bekko')),
  quote smallint not null check (quote between 1 and 14),
  left_at timestamptz not null default now(),
  -- How often it has been found, so the ones found least can go next.
  delivered integer not null default 0,
  -- On its way to someone just now.
  held_until timestamptz,
  -- Tick this to take a koi out of the pond.
  hidden boolean not null default false
);
create index if not exists koi_next on public.koi (delivered) where not hidden;

-- One row with one switch. Untick it to pause new koi.
create table if not exists public.pond (
  id integer primary key default 1 check (id = 1),
  new_koi_welcome boolean not null default true
);
insert into public.pond (id) values (1) on conflict do nothing;

-- Today's counts, so nobody can fill the pond. The code is scrambled with a secret, is different
-- every day, and is deleted when the day is over.
create table if not exists public.today (
  code text primary key,
  day date not null,
  koi_left integer not null default 1
);

-- Leave a koi. Says {"id": …}, {"full": true} or {"paused": true}.
create or replace function public.leave_koi(p_koi text, p_quote integer, p_code text, p_most integer)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'utc')::date;
  v_id uuid;
begin
  delete from public.today where day < v_today;
  if not exists (select 1 from public.pond where new_koi_welcome) then
    return json_build_object('paused', true);
  end if;
  insert into public.today as t (code, day) values (p_code, v_today)
    on conflict (code) do update set koi_left = t.koi_left + 1 where t.koi_left < p_most;
  if not found then
    return json_build_object('full', true);
  end if;
  insert into public.koi (koi, quote) values (p_koi, p_quote) returning id into v_id;
  return json_build_object('id', v_id);
end $$;

-- Koi to bring someone next, the ones found least first, and never one of these (p_not).
-- p_found are the ones whose letters they have just opened.
create or replace function public.next_letters(p_not uuid[], p_seen integer[], p_found uuid[], p_want integer)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_letters json;
begin
  delete from public.today where day < (now() at time zone 'utc')::date;
  update public.koi set delivered = delivered + 1, held_until = null
    where id = any (p_found) and held_until is not null;
  with pick as (
    select k.id from public.koi k
    where not k.hidden and not (k.id = any (p_not)) and not (k.id = any (p_found))
    order by coalesce(k.held_until > now(), false), k.delivered, k.quote = any (p_seen), random()
    limit least(p_want, 3)
    for update skip locked
  ), held as (
    update public.koi k set held_until = now() + interval '10 minutes'
    from pick where k.id = pick.id
    returning k.id, k.koi, k.quote
  )
  select coalesce(json_agg(held), '[]') into v_letters from held;
  return v_letters;
end $$;

-- Some of the koi people have left, to swim in the pond: only which kind.
create or replace function public.swimming_koi(p_want integer)
returns json language sql security definer set search_path = '' as $$
  select coalesce(json_agg(sample.koi), '[]')
  from (select k.koi from public.koi k where not k.hidden order by random() limit least(p_want, 60)) sample;
$$;

-- Lock every door. Only the website's own server, with the secret key, may use the three
-- functions above, and nobody may touch the tables from outside.
alter table public.koi enable row level security;
alter table public.pond enable row level security;
alter table public.today enable row level security;
revoke all on public.koi, public.pond, public.today from public, anon, authenticated, service_role;
revoke all on function public.leave_koi(text, integer, text, integer) from public, anon, authenticated;
revoke all on function public.next_letters(uuid[], integer[], uuid[], integer) from public, anon, authenticated;
revoke all on function public.swimming_koi(integer) from public, anon, authenticated;
grant execute on function public.leave_koi(text, integer, text, integer) to service_role;
grant execute on function public.next_letters(uuid[], integer[], uuid[], integer) to service_role;
grant execute on function public.swimming_koi(integer) to service_role;
notify pgrst, 'reload schema';

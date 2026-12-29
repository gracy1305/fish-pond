-- someone will find it: the shared pond.
-- Paste this whole file into Supabase's SQL Editor and press Run. Running it again is safe, and so is
-- running it over an older version of this file: it never deletes a koi, a letter or a question.

-- What a letter can be. Only "shown" ones ever reach a visitor.
do $$ begin
  if to_regtype('public.letter_state') is null then
    create type public.letter_state as enum ('waiting', 'shown', 'hidden', 'reported');
  end if;
end $$;

-- Every koi someone has left, with its letter: one of our quotes, or a note of their own. Nothing about who.
create table if not exists public.koi (
  id uuid primary key default gen_random_uuid(),
  -- waiting: a note nobody has read yet. Change it to shown to approve it, or to hidden.
  state public.letter_state not null default 'waiting',
  note text,
  -- Who it is for, or empty for anyone at all.
  subject text,
  left_at timestamptz not null default now(),
  koi text not null check (koi in ('kohaku', 'tancho', 'asagi', 'sanke', 'hi-utsuri', 'platinum', 'ogon', 'showa', 'shusui', 'bekko')),
  color text not null default 'natural',
  quote smallint check (quote between 1 and 25),
  -- How often it has been found, so the ones found least can go next.
  delivered integer not null default 0,
  -- On its way to someone just now.
  held_until timestamptz
);

-- An older pond gets the new columns. Its koi all carry our own quotes, so they stay as they were.
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'koi' and column_name = 'hidden') then
    alter table public.koi add column if not exists state public.letter_state not null default 'waiting';
    alter table public.koi add column if not exists note text;
    alter table public.koi add column if not exists subject text;
    alter table public.koi add column if not exists color text not null default 'natural';
    alter table public.koi alter column quote drop not null;
    execute 'update public.koi set state = case when hidden then ''hidden'' else ''shown'' end::public.letter_state';
    drop index if exists public.koi_next;
    alter table public.koi drop column hidden;
  end if;
end $$;

alter table public.koi drop constraint if exists koi_color_known, drop constraint if exists koi_subject_known, drop constraint if exists koi_words, drop constraint if exists koi_quote_check;
alter table public.koi
  add constraint koi_color_known check (color in ('natural', 'sunset-orange', 'deep-red', 'gold', 'blush-pink', 'indigo', 'ink-black')),
  add constraint koi_subject_known check (subject in ('failed', 'abandoned', 'tired', 'missing', 'scared', 'starting', 'invisible', 'good-day')),
  add constraint koi_quote_check check (quote between 1 and 25),
  -- One of our quotes or one note, never both and never neither.
  add constraint koi_words check ((quote is null) <> (note is null) and char_length(note) between 1 and 200);
create index if not exists koi_next on public.koi (subject, delivered) where state = 'shown';
create index if not exists koi_newest on public.koi (state, left_at desc);

-- One row with one switch. Untick it to pause new koi.
create table if not exists public.pond (
  id integer primary key default 1 check (id = 1),
  new_koi_welcome boolean not null default true
);
insert into public.pond (id) values (1) on conflict do nothing;

-- Today's counts, so nobody can fill the pond or report everything in it. The code is scrambled with a
-- secret, is different every day, and is deleted when the day is over.
create table if not exists public.today (
  code text primary key,
  day date not null,
  koi_left integer not null default 0
);
alter table public.today alter column koi_left set default 0;
alter table public.today add column if not exists reports integer not null default 0;
alter table public.today add column if not exists asked integer not null default 0;

-- What an answered question is about.
do $$ begin
  if to_regtype('public.question_topic') is null then
    create type public.question_topic as enum ('life', 'work', 'advice', 'kind words', 'anything');
  end if;
end $$;

-- Questions for gracy. Nobody else ever sees one, until it has an answer AND shown is ticked.
create table if not exists public.questions (
  question text not null check (char_length(question) between 1 and 300),
  -- Write the answer here,
  answer text,
  -- choose what it is about (left empty, it counts as "anything"),
  topic public.question_topic,
  -- and then tick this. Untick it to take everything away again.
  shown boolean not null default false,
  asked_at timestamptz not null default now(),
  -- Fills itself in when a question with an answer is first shown. The newest comes first.
  answered_at timestamptz,
  id uuid primary key default gen_random_uuid()
);
-- One made by an older version of this file gets what is new, and keeps the rest.
alter table public.questions add column if not exists topic public.question_topic;
alter table public.questions add column if not exists answered_at timestamptz;

create or replace function public.question_answered() returns trigger language plpgsql set search_path = '' as $$
begin
  if btrim(coalesce(new.answer, ''), E' \t\r\n') = '' then
    new.answered_at := null;
  elsif new.shown and new.answered_at is null then
    new.answered_at := now();
  end if;
  return new;
end $$;
-- Shown before there was such a date: as old as the question.
update public.questions set answered_at = asked_at where shown and answered_at is null and btrim(coalesce(answer, ''), E' \t\r\n') <> '';
drop trigger if exists question_answered on public.questions;
create trigger question_answered before insert or update on public.questions for each row execute function public.question_answered();
create index if not exists questions_newest on public.questions (answered_at desc, id desc) where shown;

-- The older doors, which took other things.
drop function if exists public.leave_koi(text, integer, text, integer);
drop function if exists public.next_letters(uuid[], integer[], uuid[], integer);
drop function if exists public.answered_questions(integer);
drop function if exists public.next_letters(uuid[], integer[], uuid[], integer, text);

-- Leave a koi. Says {"id": …}, {"full": true} or {"paused": true}.
-- A note always waits here to be read, whatever the website says.
create or replace function public.leave_koi(p_koi text, p_color text, p_subject text, p_quote integer, p_note text, p_code text, p_most integer)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'utc')::date;
  v_id uuid;
begin
  delete from public.today where day < v_today;
  if not exists (select 1 from public.pond where new_koi_welcome) then
    return json_build_object('paused', true);
  end if;
  insert into public.today as t (code, day, koi_left) values (p_code, v_today, 1)
    on conflict (code) do update set koi_left = t.koi_left + 1 where t.koi_left < p_most;
  if not found then
    return json_build_object('full', true);
  end if;
  insert into public.koi (koi, color, subject, quote, note, state)
    values (p_koi, p_color, p_subject, p_quote, p_note, case when p_note is null then 'shown' else 'waiting' end::public.letter_state)
    returning id into v_id;
  return json_build_object('id', v_id);
end $$;

-- Letters to bring someone after "How's today?", the ones found least first, and never one of these
-- (p_not). Only letters for anyone at all: one written for a subject is never brought like this, only
-- read in its own list. p_found are the ones they have just opened. Two quotes are too cheerful for a
-- heavy day (3 and 12). They only ever come along beside another letter, so the website can keep them
-- from someone whose day is heavy without telling anybody that it is.
create function public.next_letters(p_not uuid[], p_seen integer[], p_found uuid[], p_want integer)
returns json language plpgsql security definer set search_path = '' as $$
declare
  -- Our quotes that suit anyone. An older koi may carry another one; it swims, but brings no letter.
  c_general constant integer[] := '{1,3,4,6,7,8,9,10,12,13,14}';
  c_cheerful constant integer[] := '{3,12}';
  v_letters json;
begin
  -- One after another, so that two people asking in the same moment never get the same koi.
  perform pg_advisory_xact_lock(7205);
  delete from public.today where day < (now() at time zone 'utc')::date;
  update public.koi set delivered = delivered + 1, held_until = null
    where id = any (p_found) and held_until is not null;
  with pick as (
    select k.id from public.koi k
    where k.state = 'shown' and k.subject is null and (k.quote is null or k.quote = any (c_general))
      and not coalesce(k.quote = any (c_cheerful), false)
      and not (k.id = any (p_not)) and not (k.id = any (p_found))
    order by coalesce(k.held_until > now(), false), k.delivered, coalesce(k.quote = any (p_seen), false), random()
    limit least(p_want, 3)
    for update skip locked
  ), glad as (
    select k.id from public.koi k
    where k.state = 'shown' and k.subject is null and k.quote = any (c_cheerful)
      and not (k.id = any (p_not)) and not (k.id = any (p_found))
    order by coalesce(k.held_until > now(), false), k.delivered, coalesce(k.quote = any (p_seen), false), random()
    limit 1
    for update skip locked
  ), held as (
    update public.koi k set held_until = now() + interval '10 minutes'
    where k.id in (select id from pick union all select id from glad)
    returning k.id, k.koi, k.color, k.subject, k.quote, k.note, k.delivered
  )
  select coalesce(json_agg(json_build_object('id', h.id, 'koi', h.koi, 'color', h.color, 'subject', h.subject, 'quote', h.quote, 'note', h.note) order by h.delivered, random()), '[]')
    into v_letters from held h;
  return v_letters;
end $$;

-- The letters for one subject, to read one after another: what people wrote first, then our quotes that
-- people chose, each quote once. Those this browser has read already (p_read) come last; among the
-- others the least read come first, and of those the newest.
create or replace function public.subject_letters(p_about text, p_not uuid[], p_read uuid[], p_want integer)
returns json language sql security definer set search_path = '' as $$
  with those as (
    select k.*, row_number() over (partition by coalesce(k.quote::text, k.id::text) order by k.delivered, k.left_at desc, k.id) as copy
    from public.koi k
    where k.state = 'shown' and k.subject = p_about and not (k.id = any (p_not))
  ), listed as (
    select t.*, row_number() over (order by t.id = any (p_read), t.quote is not null, t.delivered, t.left_at desc, t.id) as place
    from those t where t.copy = 1
    order by place limit least(p_want, 100)
  )
  select coalesce(json_agg(json_build_object('id', s.id, 'koi', s.koi, 'color', s.color, 'subject', s.subject, 'quote', s.quote, 'note', s.note) order by s.place), '[]') from listed s;
$$;

-- These have just been read in a subject's list.
create or replace function public.letters_read(p_ids uuid[])
returns void language sql security definer set search_path = '' as $$
  update public.koi set delivered = delivered + 1 where id = any (p_ids) and state = 'shown' and subject is not null;
$$;

-- Some of the koi people have left, to swim in the pond, and how many approved letters there are for each
-- subject. Our own quotes are not counted.
create or replace function public.swimming_koi(p_want integer)
returns json language sql security definer set search_path = '' as $$
  select json_build_object(
    'koi', (select coalesce(json_agg(sample), '[]') from (select k.koi, k.color from public.koi k where k.state = 'shown' order by random() limit least(p_want, 60)) sample),
    'letters', (select coalesce(json_object_agg(c.subject, c.n), '{}') from (select k.subject, count(*) as n from public.koi k where k.state = 'shown' and k.note is not null and k.subject is not null group by k.subject) c)
  );
$$;

-- How many people have found these letters. Ones nobody has found are left out.
create or replace function public.found_counts(p_ids uuid[])
returns json language sql security definer set search_path = '' as $$
  select coalesce(json_object_agg(k.id, k.delivered), '{}') from public.koi k where k.id = any (p_ids) and k.delivered > 0;
$$;

-- Someone thinks this note should not be here. It goes at once, until you have looked at it.
create or replace function public.report_letter(p_id uuid, p_code text, p_most integer)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'utc')::date;
begin
  delete from public.today where day < v_today;
  -- Something that is not a shown note does not use up a report.
  if not exists (select 1 from public.koi where id = p_id and note is not null and state = 'shown') then
    return json_build_object('done', false);
  end if;
  insert into public.today as t (code, day, reports) values (p_code, v_today, 1)
    on conflict (code) do update set reports = t.reports + 1 where t.reports < p_most;
  if not found then
    return json_build_object('done', false);
  end if;
  update public.koi set state = 'reported', held_until = null where id = p_id and note is not null and state = 'shown';
  return json_build_object('done', found);
end $$;

-- Ask gracy something. Says {"sent": true}, or {"sent": false} when it was enough for today. It gives nothing back.
create or replace function public.ask_question(p_question text, p_code text, p_most integer)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'utc')::date;
begin
  delete from public.today where day < v_today;
  insert into public.today as t (code, day, asked) values (p_code, v_today, 1)
    on conflict (code) do update set asked = t.asked + 1 where t.asked < p_most;
  if not found then
    return json_build_object('sent', false);
  end if;
  insert into public.questions (question) values (p_question);
  return json_build_object('sent', true);
end $$;

-- What visitors may read: only questions with an answer that are also marked as shown, the newest answer first.
-- p_topic: only this one, or empty for all. p_at and p_id: the last one they already have, or empty to begin.
-- The topics are those of the questions they may read, never of any other.
create or replace function public.answered_questions(p_topic text, p_at timestamptz, p_id uuid, p_want integer)
returns json language sql security definer set search_path = '' as $$
  with ready as (
    select id, question, answer, coalesce(topic::text, 'anything') as topic, (asked_at at time zone 'utc')::date as asked, coalesce(answered_at, asked_at) as at
    from public.questions
    where shown and btrim(coalesce(answer, ''), E' \t\r\n') <> ''
  ), page as (
    select *, row_number() over (order by at desc, id desc) as place from ready
    where (p_topic is null or topic = p_topic) and (p_at is null or p_id is null or (at, id) < (p_at, p_id))
    order by at desc, id desc limit least(greatest(p_want, 1), 50) + 1
  )
  select json_build_object(
    'answered', (select coalesce(json_agg(json_build_object('id', id, 'question', question, 'answer', answer, 'topic', topic, 'asked', asked, 'at', at) order by place), '[]') from page where place <= least(greatest(p_want, 1), 50)),
    'more', (select count(*) > least(greatest(p_want, 1), 50) from page),
    'topics', (select coalesce(json_agg(distinct topic), '[]') from ready)
  );
$$;

-- Lock every door. Only the website's own server, with the secret key, may use the nine
-- functions above, and nobody may touch the tables from outside.
alter table public.koi enable row level security;
alter table public.pond enable row level security;
alter table public.today enable row level security;
alter table public.questions enable row level security;
revoke all on public.koi, public.pond, public.today, public.questions from public, anon, authenticated, service_role;
revoke all on function public.leave_koi(text, text, text, integer, text, text, integer) from public, anon, authenticated;
revoke all on function public.next_letters(uuid[], integer[], uuid[], integer) from public, anon, authenticated;
revoke all on function public.subject_letters(text, uuid[], uuid[], integer) from public, anon, authenticated;
revoke all on function public.letters_read(uuid[]) from public, anon, authenticated;
revoke all on function public.swimming_koi(integer) from public, anon, authenticated;
revoke all on function public.found_counts(uuid[]) from public, anon, authenticated;
revoke all on function public.report_letter(uuid, text, integer) from public, anon, authenticated;
revoke all on function public.ask_question(text, text, integer) from public, anon, authenticated;
revoke all on function public.answered_questions(text, timestamptz, uuid, integer) from public, anon, authenticated;
revoke all on function public.question_answered() from public, anon, authenticated, service_role;
grant execute on function public.leave_koi(text, text, text, integer, text, text, integer) to service_role;
grant execute on function public.next_letters(uuid[], integer[], uuid[], integer) to service_role;
grant execute on function public.subject_letters(text, uuid[], uuid[], integer) to service_role;
grant execute on function public.letters_read(uuid[]) to service_role;
grant execute on function public.swimming_koi(integer) to service_role;
grant execute on function public.found_counts(uuid[]) to service_role;
grant execute on function public.report_letter(uuid, text, integer) to service_role;
grant execute on function public.ask_question(text, text, integer) to service_role;
grant execute on function public.answered_questions(text, timestamptz, uuid, integer) to service_role;
notify pgrst, 'reload schema';

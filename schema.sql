-- mbtiDB schema. Run once in the Supabase SQL Editor.
begin;

create type public.mbti_type as enum (
  'INTJ','INTP','ENTJ','ENTP','INFJ','INFP','ENFJ','ENFP',
  'ISTJ','ISFJ','ESTJ','ESFJ','ISTP','ISFP','ESTP','ESFP'
);

-- Not exposed through the REST API
create schema if not exists private;
grant usage on schema private to authenticated;

-- Caller's Discord ID. auth.uid() comes from the verified JWT and auth.identities
-- is written only by Supabase Auth. Do NOT use the JWT's user_metadata: users can edit it.
create function private.discord_id() returns text
language sql stable security definer set search_path = ''
as $$
  select provider_id from auth.identities
  where user_id = (select auth.uid()) and provider = 'discord'
  order by created_at limit 1
$$;
revoke all on function private.discord_id() from public, anon;
grant execute on function private.discord_id() to authenticated;

create table public.mbti_votes (
  voter_id   text not null default private.discord_id(),
  target_id  text not null check (target_id ~ '^[0-9]{17,20}$'),
  mbti_type  public.mbti_type not null,
  updated_at timestamptz not null default now(),
  primary key (voter_id, target_id)
);
create index mbti_votes_target_idx on public.mbti_votes (target_id, mbti_type);

create function private.touch_updated_at() returns trigger
language plpgsql set search_path = ''
as $$ begin new.updated_at := now(); return new; end $$;

create trigger mbti_votes_touch before update on public.mbti_votes
for each row execute function private.touch_updated_at();

alter table public.mbti_votes enable row level security;

-- Clients can never set updated_at or delete rows
revoke all on public.mbti_votes from anon, authenticated;
grant select on public.mbti_votes to authenticated;
grant insert (voter_id, target_id, mbti_type),
      update (voter_id, target_id, mbti_type)
  on public.mbti_votes to authenticated;

create policy "read own votes" on public.mbti_votes
  for select to authenticated
  using (voter_id = (select private.discord_id()));

create policy "insert own vote" on public.mbti_votes
  for insert to authenticated
  with check (voter_id = (select private.discord_id()));

create policy "update own vote" on public.mbti_votes
  for update to authenticated
  using (voter_id = (select private.discord_id()))
  with check (voter_id = (select private.discord_id()));

-- security_invoker = false on purpose: the public sees aggregates, never who voted.
-- Ties go to the type listed first in the enum.
create view public.mbti_tallies with (security_invoker = false) as
select target_id,
       (array_agg(mbti_type order by votes desc, mbti_type))[1] as top_type,
       sum(votes)::int                                          as total_votes,
       jsonb_object_agg(mbti_type, votes)                       as counts
from (
  select target_id, mbti_type, count(*)::int as votes
  from public.mbti_votes
  group by target_id, mbti_type
) t
group by target_id;

revoke all on public.mbti_tallies from anon, authenticated;
grant select on public.mbti_tallies to anon, authenticated;

commit;

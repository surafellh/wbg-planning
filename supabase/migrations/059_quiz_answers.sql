-- 059_quiz_answers: who answered the daily questions ("Learn with us" on Today).
-- One row per person per question. A person never gets a question they already answered.
-- Everyone sees only their own answers; Group Strategy and system admins see everyone's.
create table if not exists public.quiz_answers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  position_id uuid references public.positions(id) on delete set null,
  qkey text not null,
  topic text,
  day date not null default current_date,
  pick int not null,
  correct boolean not null,
  created_at timestamptz not null default now(),
  unique (user_id, qkey)
);
create index if not exists quiz_answers_day on public.quiz_answers(day);
alter table public.quiz_answers enable row level security;
drop policy if exists quiz_answers_read on public.quiz_answers;
create policy quiz_answers_read on public.quiz_answers for select to authenticated using (user_id = auth.uid() or public.is_group_admin());
drop policy if exists quiz_answers_insert on public.quiz_answers;
create policy quiz_answers_insert on public.quiz_answers for insert to authenticated with check (user_id = auth.uid());
revoke all on public.quiz_answers from anon;
grant select, insert on public.quiz_answers to authenticated;
-- when someone has answered every question, the cycle starts again: they may update their own old answer
drop policy if exists quiz_answers_update on public.quiz_answers;
create policy quiz_answers_update on public.quiz_answers for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant update on public.quiz_answers to authenticated;

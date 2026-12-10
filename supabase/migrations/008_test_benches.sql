-- bancs d'essai : nommés librement, réservés par job sur la période d'essais (pas de double réservation)
create table if not exists test_benches (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists job_benches (
  id         uuid primary key default gen_random_uuid(),
  job_id     uuid not null references jobs(id) on delete cascade,
  bench_id   uuid not null references test_benches(id) on delete cascade,
  period     tstzrange not null,          -- recopié depuis les essais du job (trigger)
  active     boolean not null default true, -- false si le job est annulé
  created_at timestamptz not null default now(),
  unique (job_id, bench_id),
  constraint job_benches_no_overlap exclude using gist (bench_id with =, period with &&) where (active)
);
create index if not exists job_benches_job on job_benches(job_id);

create or replace function job_benches_sync() returns trigger language plpgsql set search_path = public as $$
declare j jobs;
begin
  select * into j from jobs where id = new.job_id;
  if j.tests_start is null or j.tests_end is null or j.tests_end <= j.tests_start then
    raise exception 'No test period on this job';
  end if;
  new.period := tstzrange(j.tests_start, j.tests_end, '[)');
  new.active := j.status <> 'cancelled';
  return new;
end $$;
drop trigger if exists trg_job_benches_sync on job_benches;
create trigger trg_job_benches_sync before insert or update on job_benches for each row execute function job_benches_sync();

-- changement des dates d'essai ou du statut : on recale les bancs (erreur si un banc est déjà pris)
create or replace function jobs_benches_follow() returns trigger language plpgsql set search_path = public as $$
begin
  if new.tests_start is null or new.tests_end is null or new.tests_end <= new.tests_start then
    delete from job_benches where job_id = new.id;
  else
    update job_benches set period = tstzrange(new.tests_start, new.tests_end, '[)'), active = new.status <> 'cancelled'
    where job_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists trg_jobs_benches_follow on jobs;
create trigger trg_jobs_benches_follow after update of tests_start, tests_end, status on jobs
  for each row execute function jobs_benches_follow();

alter table test_benches enable row level security;
alter table job_benches enable row level security;
drop policy if exists tb_read on test_benches;
create policy tb_read on test_benches for select to authenticated using (true);
drop policy if exists tb_write on test_benches;
create policy tb_write on test_benches for all to authenticated using (is_writer()) with check (is_writer());
drop policy if exists jb_read on job_benches;
create policy jb_read on job_benches for select to authenticated using (true);
drop policy if exists jb_write on job_benches;
create policy jb_write on job_benches for all to authenticated using (is_writer()) with check (is_writer());

do $$ begin
  begin alter publication supabase_realtime add table test_benches; exception when duplicate_object or undefined_object then null; end;
  begin alter publication supabase_realtime add table job_benches; exception when duplicate_object or undefined_object then null; end;
end $$;

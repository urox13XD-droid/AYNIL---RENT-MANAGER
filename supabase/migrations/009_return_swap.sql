-- retour partiel (ligne rentrée avant la fin du job) et échange (autre n° de série / autre article) en cours de job.
-- Le prix ne change pas. Une réservation peut commencer après le début du job (échange) ou finir avant (retour / échange).
alter table reservations add column if not exists starts_late timestamptz;
alter table reservations add column if not exists ends_early timestamptz;
alter table job_lines add column if not exists active_from timestamptz; -- article arrivé par échange en cours de job
alter table job_lines add column if not exists returned_at timestamptz; -- rentré avant la fin du job

create table if not exists line_swaps (
  id             uuid primary key default gen_random_uuid(),
  job_id         uuid not null references jobs(id) on delete cascade,
  job_line_id    uuid references job_lines(id) on delete cascade,
  at             timestamptz not null,
  from_item_id   uuid references items(id) on delete set null,
  from_device_id uuid references devices(id) on delete set null,
  to_item_id     uuid references items(id) on delete set null,
  to_device_id   uuid references devices(id) on delete set null,
  created_at     timestamptz not null default now()
);
create index if not exists line_swaps_job on line_swaps(job_id);
alter table line_swaps enable row level security;
drop policy if exists ls_read on line_swaps;
create policy ls_read on line_swaps for select to authenticated using (true);
drop policy if exists ls_write on line_swaps;
create policy ls_write on line_swaps for all to authenticated using (is_writer()) with check (is_writer());
do $$ begin
  begin alter publication supabase_realtime add table line_swaps; exception when duplicate_object or undefined_object then null; end;
end $$;

create or replace function safe_range(a timestamptz, b timestamptz) returns tstzrange
language sql immutable set search_path = public as $$
  select case when a < b then tstzrange(a, b, '[)') else 'empty'::tstzrange end;
$$;

create or replace function sync_reservation_period() returns trigger
language plpgsql set search_path = public as $$
begin
  select safe_range(greatest(coalesce(new.starts_late, j.starts_at), j.starts_at), least(coalesce(new.ends_early, j.ends_at), j.ends_at))
    into new.period from jobs j where j.id = new.job_id;
  return new;
end $$;
drop trigger if exists trg_reservation_period on reservations;
create trigger trg_reservation_period before insert or update of job_id, starts_late, ends_early on reservations
  for each row execute function sync_reservation_period();

create or replace function propagate_job_period() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.starts_at <> old.starts_at or new.ends_at <> old.ends_at then
    update reservations
      set period = safe_range(greatest(coalesce(starts_late, new.starts_at), new.starts_at), least(coalesce(ends_early, new.ends_at), new.ends_at))
      where job_id = new.id;
  end if;
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    update reservations set state = 'cancelled' where job_id = new.id and state = 'reserved';
  end if;
  return new;
end $$;

-- quantité dispo : une ligne compte de active_from (ou début du job) à returned_at (ou fin du job),
-- et l'article remplacé par un échange compte jusqu'à l'échange
create or replace function quantity_available(p_item uuid, p_from timestamptz, p_to timestamptz, p_site uuid default null, p_exclude_job uuid default null)
returns int language sql stable set search_path = public as $$
  select coalesce((select sum(quantity) from stock_levels where item_id = p_item and (p_site is null or site_id = p_site)), 0)
       - coalesce((
           select sum(jl.quantity) from job_lines jl join jobs j on j.id = jl.job_id
           where jl.item_id = p_item and (p_site is null or j.site_id = p_site)
             and j.status in ('option','confirmed','out')
             and (p_exclude_job is null or j.id <> p_exclude_job)
             and safe_range(coalesce(jl.active_from, j.starts_at), coalesce(jl.returned_at, j.ends_at)) && tstzrange(p_from, p_to, '[)')
         ), 0)::int
       - coalesce((
           select sum(jl.quantity) from line_swaps s join job_lines jl on jl.id = s.job_line_id join jobs j on j.id = s.job_id
           where s.from_item_id = p_item and s.from_device_id is null and s.to_item_id is distinct from p_item
             and (p_site is null or j.site_id = p_site)
             and j.status in ('option','confirmed','out')
             and (p_exclude_job is null or j.id <> p_exclude_job)
             and safe_range(j.starts_at, s.at) && tstzrange(p_from, p_to, '[)')
         ), 0)::int;
$$;

-- retour partiel d'une ligne (et de ses associés) ; p_undo = annuler le retour
create or replace function return_line(p_line uuid, p_undo boolean default false)
returns void language plpgsql set search_path = public as $$
declare
  l job_lines; j jobs; v_at timestamptz := now();
begin
  select * into l from job_lines where id = p_line;
  if l.id is null then raise exception 'Line not found'; end if;
  select * into j from jobs where id = l.job_id;
  if not p_undo then
    if l.returned_at is not null then return; end if;
    if v_at < j.starts_at then raise exception 'Job not started yet'; end if;
    if v_at > j.ends_at then v_at := j.ends_at; end if;
    update job_lines set returned_at = v_at where id = p_line or parent_line_id = p_line;
    update reservations set state = 'returned', returned_at = v_at, ends_early = v_at
      where state in ('reserved','out') and job_line_id in (select id from job_lines where id = p_line or parent_line_id = p_line);
  else
    update reservations r set state = case when j.status = 'out' then 'out' else 'reserved' end, returned_at = null, ends_early = null
      from job_lines x
      where r.job_line_id = x.id and (x.id = p_line or x.parent_line_id = p_line)
        and r.state = 'returned' and x.returned_at is not null and r.returned_at = x.returned_at;
    update job_lines set returned_at = null where id = p_line or parent_line_id = p_line;
  end if;
end $$;

-- échange : p_from_device = n° de série remplacé (null = article en quantité), p_to_item / p_to_device = remplaçant.
-- Avant le début du job : simple remplacement. Pendant : l'ancien finit maintenant, le nouveau commence maintenant (historique).
create or replace function swap_line(p_line uuid, p_from_device uuid, p_to_item uuid, p_to_device uuid)
returns void language plpgsql set search_path = public as $$
declare
  l job_lines; j jobs; v_at timestamptz := now(); v_live boolean; v_state text; v_rate numeric; r reservations;
  v_old_item uuid; v_old_serial boolean; v_new_serial boolean;
begin
  select * into l from job_lines where id = p_line;
  if l.id is null or l.item_id is null then raise exception 'Line not found'; end if;
  if l.returned_at is not null then raise exception 'Line already returned'; end if;
  select * into j from jobs where id = l.job_id;
  v_old_item := l.item_id;
  select serialized, daily_rate into v_old_serial, v_rate from items where id = v_old_item;
  select serialized into v_new_serial from items where id = p_to_item;
  if v_new_serial is null then raise exception 'Item not found'; end if;
  if v_new_serial and p_to_device is null then raise exception 'Pick a serial number'; end if;
  if p_to_item <> v_old_item and l.quantity > 1 and (v_old_serial or v_new_serial) then
    raise exception 'Set quantity to 1 to swap for another item';
  end if;
  v_live := v_at > j.starts_at;
  if v_at > j.ends_at then raise exception 'Job is over'; end if;
  v_state := case when j.status = 'out' then 'out' else 'reserved' end;

  if p_from_device is not null then
    select * into r from reservations where job_line_id = p_line and device_id = p_from_device and state in ('reserved','out') limit 1;
    if r.id is null then raise exception 'Serial number not on this line'; end if;
    if v_live then
      update reservations set state = 'returned', returned_at = v_at, ends_early = v_at where id = r.id;
    else
      delete from reservations where id = r.id;
    end if;
  elsif v_old_serial then
    -- article en n° de série sans n° choisi : tous ses n° de la ligne sortent
    if v_live then
      update reservations set state = 'returned', returned_at = v_at, ends_early = v_at where job_line_id = p_line and state in ('reserved','out');
    else
      delete from reservations where job_line_id = p_line and state in ('reserved','out');
    end if;
  end if;

  if p_to_item <> v_old_item then
    update job_lines set item_id = p_to_item, unit_price = coalesce(unit_price, v_rate),
      active_from = case when v_live then v_at else active_from end
      where id = p_line;
  end if;

  if p_to_device is not null then
    insert into reservations (job_id, job_line_id, device_id, state, starts_late, out_at)
      values (l.job_id, p_line, p_to_device, v_state, case when v_live then v_at end, case when v_state = 'out' then v_at end);
  end if;

  if v_live then
    insert into line_swaps (job_id, job_line_id, at, from_item_id, from_device_id, to_item_id, to_device_id)
      values (l.job_id, p_line, v_at, v_old_item, p_from_device, p_to_item, p_to_device);
  end if;
end $$;

revoke execute on function return_line(uuid, boolean) from anon;
revoke execute on function swap_line(uuid, uuid, uuid, uuid) from anon;

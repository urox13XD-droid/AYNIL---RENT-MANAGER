-- groupes d'une liste (ex : CAMÉRA A), avec leur propre remise
create table if not exists job_groups (
  id            uuid primary key default gen_random_uuid(),
  job_id        uuid not null references jobs(id) on delete cascade,
  name          text not null default 'Nouveau groupe',
  discount_pct  numeric(5,2) not null default 0,
  sort_order    int not null default 0,
  created_at    timestamptz not null default now()
);
create index if not exists job_groups_job on job_groups(job_id);
alter table job_lines add column if not exists group_id uuid references job_groups(id) on delete set null;

alter table job_groups enable row level security;
drop policy if exists job_groups_read on job_groups;
drop policy if exists job_groups_write on job_groups;
create policy job_groups_read on job_groups for select to authenticated using (true);
create policy job_groups_write on job_groups for all to authenticated using (is_writer()) with check (is_writer());
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table job_groups; exception when duplicate_object then null; end;
  end if;
end $$;

-- reprise des anciens groupes texte
insert into job_groups (job_id, name, sort_order)
select distinct on (job_id, group_label) job_id, group_label, 0 from job_lines where group_label is not null and group_id is null;
update job_lines l set group_id = g.id from job_groups g where g.job_id = l.job_id and g.name = l.group_label and l.group_id is null;

-- ajout d'un article dans un groupe (p_group_id) ; même article dans le même groupe = quantité augmentée
drop function if exists add_item_to_job(uuid, uuid, int, text, boolean, boolean);
create or replace function add_item_to_job(p_job uuid, p_item uuid, p_qty int default 1,
                                           p_group text default null, p_with_accessories boolean default true,
                                           p_with_links boolean default true, p_group_id uuid default null)
returns uuid language plpgsql set search_path = public as $$
declare
  v_line uuid;
  v_order int;
  a record;
begin
  select id into v_line from job_lines
    where job_id = p_job and item_id = p_item and parent_line_id is null and anchor_line_id is null
      and group_id is not distinct from p_group_id
    order by created_at limit 1;
  if v_line is not null then
    update job_lines set quantity = quantity + p_qty where id = v_line;
    if p_with_accessories then
      for a in select child_item_id, quantity from item_accessories where parent_item_id = p_item loop
        update job_lines set quantity = quantity + a.quantity * p_qty
          where parent_line_id = v_line and item_id = a.child_item_id;
        if not found then
          insert into job_lines (job_id, item_id, parent_line_id, quantity, group_id, is_free)
            values (p_job, a.child_item_id, v_line, a.quantity * p_qty, p_group_id, true);
        end if;
      end loop;
    end if;
  else
    select coalesce(max(sort_order), 0) + 10 into v_order from job_lines where job_id = p_job;
    insert into job_lines (job_id, item_id, quantity, group_id, sort_order)
      values (p_job, p_item, p_qty, p_group_id, v_order) returning id into v_line;
    if p_with_accessories then
      insert into job_lines (job_id, item_id, parent_line_id, quantity, group_id, sort_order, is_free)
      select p_job, a2.child_item_id, v_line, a2.quantity * p_qty, p_group_id, v_order + 1 + a2.sort_order, true
      from item_accessories a2 where a2.parent_item_id = p_item;
    end if;
  end if;
  if p_with_links then
    for a in select child_item_id, quantity from item_links where parent_item_id = p_item and kind = 'auto' and quantity > 0 order by sort_order loop
      perform add_item_to_job(p_job, a.child_item_id, a.quantity * p_qty, null, p_with_accessories, false, p_group_id);
    end loop;
  end if;
  return v_line;
end $$;

-- annulation : la photo inclut aussi les groupes
drop function if exists restore_job_lines(uuid, jsonb, jsonb);
create or replace function restore_job_lines(p_job uuid, p_lines jsonb, p_res jsonb, p_groups jsonb default '[]')
returns void language plpgsql set search_path = public as $$
begin
  delete from reservations where job_id = p_job;
  delete from job_lines where job_id = p_job;
  delete from job_groups where job_id = p_job;
  insert into job_groups select * from jsonb_populate_recordset(null::job_groups, p_groups) where job_id = p_job;
  insert into job_lines select * from jsonb_populate_recordset(null::job_lines, p_lines) where job_id = p_job;
  insert into reservations select * from jsonb_populate_recordset(null::reservations, p_res) where job_id = p_job;
end $$;

-- articles liés (hors articles associés) :
--   auto   = ajouté automatiquement comme ligne à part entière (ex : viseur d'une caméra)
--   option = proposé à l'ajout, avec une quantité par défaut (ex : cartes, hotswap)
create table if not exists item_links (
  id              uuid primary key default gen_random_uuid(),
  parent_item_id  uuid not null references items(id) on delete cascade,
  child_item_id   uuid not null references items(id) on delete cascade,
  kind            text not null check (kind in ('auto','option')),
  quantity        int not null default 1 check (quantity >= 0),
  sort_order      int not null default 0,
  unique (parent_item_id, child_item_id, kind),
  check (parent_item_id <> child_item_id)
);
alter table item_links enable row level security;
drop policy if exists item_links_read on item_links;
drop policy if exists item_links_write on item_links;
create policy item_links_read on item_links for select to authenticated using (true);
create policy item_links_write on item_links for all to authenticated using (is_writer()) with check (is_writer());

-- ajout dans une liste : article + associés (+ articles "auto" en lignes séparées)
drop function if exists add_item_to_job(uuid, uuid, int, text, boolean);
create or replace function add_item_to_job(p_job uuid, p_item uuid, p_qty int default 1,
                                           p_group text default null, p_with_accessories boolean default true,
                                           p_with_links boolean default true)
returns uuid language plpgsql set search_path = public as $$
declare
  v_line uuid;
  v_order int;
  a record;
begin
  select id into v_line from job_lines
    where job_id = p_job and item_id = p_item and parent_line_id is null and group_label is not distinct from p_group
    order by created_at limit 1;
  if v_line is not null then
    update job_lines set quantity = quantity + p_qty where id = v_line;
    if p_with_accessories then
      for a in select child_item_id, quantity from item_accessories where parent_item_id = p_item loop
        update job_lines set quantity = quantity + a.quantity * p_qty
          where parent_line_id = v_line and item_id = a.child_item_id;
        if not found then
          insert into job_lines (job_id, item_id, parent_line_id, quantity, group_label, is_free)
            values (p_job, a.child_item_id, v_line, a.quantity * p_qty, p_group, true);
        end if;
      end loop;
    end if;
  else
    select coalesce(max(sort_order), 0) + 10 into v_order from job_lines where job_id = p_job;
    insert into job_lines (job_id, item_id, quantity, group_label, sort_order)
      values (p_job, p_item, p_qty, p_group, v_order) returning id into v_line;
    if p_with_accessories then
      insert into job_lines (job_id, item_id, parent_line_id, quantity, group_label, sort_order, is_free)
      select p_job, a2.child_item_id, v_line, a2.quantity * p_qty, p_group, v_order + 1 + a2.sort_order, true
      from item_accessories a2 where a2.parent_item_id = p_item;
    end if;
  end if;
  if p_with_links then
    for a in select child_item_id, quantity from item_links where parent_item_id = p_item and kind = 'auto' and quantity > 0 order by sort_order loop
      perform add_item_to_job(p_job, a.child_item_id, a.quantity * p_qty, p_group, p_with_accessories, false);
    end loop;
  end if;
  return v_line;
end $$;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table item_links; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table item_accessories; exception when duplicate_object then null; end;
  end if;
end $$;

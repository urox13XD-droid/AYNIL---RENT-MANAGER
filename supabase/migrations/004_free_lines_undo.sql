-- lignes libres : texte tapé à la main, sans article d'inventaire
alter table job_lines alter column item_id drop not null;
alter table job_lines add column if not exists custom_name text;
alter table job_lines drop constraint if exists job_lines_item_or_text;
alter table job_lines add constraint job_lines_item_or_text check (item_id is not null or custom_name is not null);

-- annulation (Ctrl+Z) : remet la liste d'un job dans l'état d'une photo prise avant la modification
create or replace function restore_job_lines(p_job uuid, p_lines jsonb, p_res jsonb)
returns void language plpgsql set search_path = public as $$
begin
  delete from reservations where job_id = p_job;
  delete from job_lines where job_id = p_job;
  insert into job_lines select * from jsonb_populate_recordset(null::job_lines, p_lines) where job_id = p_job;
  insert into reservations select * from jsonb_populate_recordset(null::reservations, p_res) where job_id = p_job;
end $$;

-- ligne libre placée juste sous une autre ligne (et ses associés)
alter table job_lines add column if not exists anchor_line_id uuid references job_lines(id) on delete set null;

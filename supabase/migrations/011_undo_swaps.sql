-- Ctrl+Z : la photo de la liste inclut aussi l'historique des échanges
create or replace function restore_job_lines(p_job uuid, p_lines jsonb, p_res jsonb, p_groups jsonb default '[]', p_swaps jsonb default null)
returns void language plpgsql set search_path = public as $$
begin
  delete from reservations where job_id = p_job;
  delete from line_swaps where job_id = p_job and p_swaps is not null;
  delete from job_lines where job_id = p_job;
  delete from job_groups where job_id = p_job;
  insert into job_groups select * from jsonb_populate_recordset(null::job_groups, p_groups) where job_id = p_job;
  insert into job_lines select * from jsonb_populate_recordset(null::job_lines, p_lines) where job_id = p_job;
  insert into reservations select * from jsonb_populate_recordset(null::reservations, p_res) where job_id = p_job;
  if p_swaps is not null then
    insert into line_swaps select * from jsonb_populate_recordset(null::line_swaps, p_swaps) where job_id = p_job;
  end if;
end $$;
drop function if exists restore_job_lines(uuid, jsonb, jsonb, jsonb);
revoke execute on function restore_job_lines(uuid, jsonb, jsonb, jsonb, jsonb) from anon;

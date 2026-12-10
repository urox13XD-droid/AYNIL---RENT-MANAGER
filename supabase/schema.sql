-- =====================================================================
-- AYNIL RENT MANAGER — schéma Postgres (Supabase)
-- À coller dans Supabase > SQL Editor > New query > Run.
-- Idempotent sur une base vide. Ensuite, exécuter dans l'ordre les fichiers
-- supabase/migrations/003_*.sql et suivants (002 est déjà inclus ici).
-- =====================================================================

create extension if not exists btree_gist;   -- contrainte anti double-réservation
create extension if not exists pg_trgm;      -- recherche floue sur les noms

-- ---------------------------------------------------------------------
-- 1. SITES (agences / dépôts) — un seul aujourd'hui, prévu pour plusieurs
-- ---------------------------------------------------------------------
create table if not exists sites (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,              -- ex: MRS
  name        text not null,                     -- ex: Marseille
  address     text,
  created_at  timestamptz not null default now()
);

-- emplacements physiques à l'intérieur d'un site (étagère, armoire, caisse…)
create table if not exists locations (
  id          uuid primary key default gen_random_uuid(),
  site_id     uuid not null references sites(id) on delete cascade,
  name        text not null,                     -- ex: "Allée B - Étagère 3"
  unique (site_id, name)
);

-- ---------------------------------------------------------------------
-- 2. UTILISATEURS (profil lié au compte Supabase Auth)
-- ---------------------------------------------------------------------
create table if not exists profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  username      text not null unique,
  display_name  text not null,
  role          text not null default 'user' check (role in ('admin','user','readonly')),
  default_site  uuid references sites(id),
  created_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 3. CATALOGUE
-- ---------------------------------------------------------------------
-- catégorie (parent_id null) et sous-catégorie (parent_id = catégorie)
-- ex: MÉCANIQUE > MATTE BOX, FILTRES > 4x5.650
create table if not exists categories (
  id          uuid primary key default gen_random_uuid(),
  parent_id   uuid references categories(id) on delete cascade,
  name        text not null,
  sort_order  int not null default 0,
  unique nulls not distinct (parent_id, name)
);

-- un "article" = une référence du catalogue (ex: ARRI LMB-25 CLIP-ON)
create table if not exists items (
  id              uuid primary key default gen_random_uuid(),
  ref             text unique,                   -- référence interne
  name            text not null,
  brand           text,
  category_id     uuid references categories(id) on delete set null,
  daily_rate      numeric(10,2) not null default 0,   -- prix de location / jour HT
  purchase_price  numeric(10,2),                       -- prix d'achat HT
  -- serialized = suivi par numéro de série (caméras, optiques…)
  -- sinon suivi en quantité (vis, câbles, consommables…)
  serialized      boolean not null default true,
  notes           text,
  archived        boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists items_name_trgm on items using gin (name gin_trgm_ops);

-- articles associés : ajoutés automatiquement quand on ajoute le parent dans une liste
create table if not exists item_accessories (
  id               uuid primary key default gen_random_uuid(),
  parent_item_id   uuid not null references items(id) on delete cascade,
  child_item_id    uuid not null references items(id) on delete restrict,
  quantity         int not null default 1 check (quantity > 0),
  sort_order       int not null default 0,
  unique (parent_item_id, child_item_id),
  check (parent_item_id <> child_item_id)
);

-- unité physique avec numéro de série
create table if not exists devices (
  id              uuid primary key default gen_random_uuid(),
  item_id         uuid not null references items(id) on delete cascade,
  serial_number   text not null,
  barcode         text unique,
  site_id         uuid not null references sites(id),       -- site de rattachement
  location_id     uuid references locations(id) on delete set null,
  -- ok = louable / maintenance = en réparation / hs = hors service / lost = perdu / sold = vendu
  status          text not null default 'ok' check (status in ('ok','maintenance','hs','lost','sold')),
  purchase_date   date,
  purchase_price  numeric(10,2),
  notes           text,
  created_at      timestamptz not null default now(),
  unique (item_id, serial_number)
);

-- stock en quantité (articles non sérialisés), par site et emplacement
create table if not exists stock_levels (
  id           uuid primary key default gen_random_uuid(),
  item_id      uuid not null references items(id) on delete cascade,
  site_id      uuid not null references sites(id),
  location_id  uuid references locations(id) on delete set null,
  quantity     int not null default 0 check (quantity >= 0),
  unique nulls not distinct (item_id, site_id, location_id)
);

-- historique de maintenance (une unité peut repasser plusieurs fois en SAV)
create table if not exists maintenance_logs (
  id           uuid primary key default gen_random_uuid(),
  device_id    uuid not null references devices(id) on delete cascade,
  opened_at    timestamptz not null default now(),
  closed_at    timestamptz,
  reason       text not null,
  resolution   text,
  cost         numeric(10,2),
  created_by   uuid references auth.users(id)
);

-- ---------------------------------------------------------------------
-- 4. CLIENTS / PROJETS / JOBS
-- ---------------------------------------------------------------------
create table if not exists clients (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,                     -- ex: GAUMONT
  contact     text,
  email       text,
  phone       text,
  address     text,
  vat_number  text,
  notes       text,
  created_at  timestamptz not null default now()
);

-- projet = la production (ex: GAUMONT - Spider-Man)
create table if not exists projects (
  id          uuid primary key default gen_random_uuid(),
  number      text unique,                       -- ex: 26-4299 (généré)
  name        text not null,
  client_id   uuid references clients(id) on delete set null,
  notes       text,
  archived    boolean not null default false,
  created_by  uuid references auth.users(id),
  created_at  timestamptz not null default now()
);

-- job = une sortie de matériel sur une période (essais, tournage, retake…)
create table if not exists jobs (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references projects(id) on delete cascade,
  number      text unique,                       -- ex: 26-4299.01 (généré)
  name        text not null,                     -- ex: "Essais 17 oct"
  site_id     uuid not null references sites(id), -- agence qui sert le job
  -- période pendant laquelle le matériel est bloqué au planning (prépa → retour)
  starts_at   timestamptz not null,
  ends_at     timestamptz not null,
  -- draft = brouillon (ne bloque rien) / option = pré-réservé / confirmed / out = parti / returned / closed / cancelled
  status      text not null default 'option'
              check (status in ('draft','option','confirmed','out','returned','closed','cancelled')),
  notes       text,
  created_by  uuid references auth.users(id),
  created_at  timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index if not exists jobs_period on jobs using gist (tstzrange(starts_at, ends_at, '[)'));

-- ligne de liste matériel
create table if not exists job_lines (
  id               uuid primary key default gen_random_uuid(),
  job_id           uuid not null references jobs(id) on delete cascade,
  item_id          uuid not null references items(id) on delete restrict,
  parent_line_id   uuid references job_lines(id) on delete cascade, -- non null = article associé
  quantity         int not null default 1 check (quantity > 0),
  group_label      text,                         -- ex: "CAMÉRA A", "MÉCANIQUE"
  sort_order       int not null default 0,
  unit_price       numeric(10,2),                -- null = prix catalogue
  discount_pct     numeric(5,2) not null default 0,
  is_free          boolean not null default false, -- associé gratuit (inclus dans le parent)
  comment          text,
  created_at       timestamptz not null default now()
);
create index if not exists job_lines_job on job_lines(job_id);

-- ---------------------------------------------------------------------
-- 5. RÉSERVATIONS — le cœur du planning
--   * une ligne par numéro de série bloqué sur un job
--   * la contrainte EXCLUDE rend IMPOSSIBLE (au niveau base) qu'un même
--     numéro de série soit sur deux jobs aux dates qui se chevauchent,
--     même si 5 personnes cliquent en même temps.
-- ---------------------------------------------------------------------
create table if not exists reservations (
  id           uuid primary key default gen_random_uuid(),
  job_id       uuid not null references jobs(id) on delete cascade,
  job_line_id  uuid references job_lines(id) on delete cascade,
  device_id    uuid not null references devices(id) on delete restrict,
  period       tstzrange not null,               -- recopié depuis le job (trigger)
  -- reserved = bloqué / out = sorti (scanné au départ) / returned = rentré / cancelled
  state        text not null default 'reserved' check (state in ('reserved','out','returned','cancelled')),
  out_at       timestamptz,
  returned_at  timestamptz,
  created_at   timestamptz not null default now(),
  constraint reservations_no_overlap
    exclude using gist (device_id with =, period with &&)
    where (state in ('reserved','out'))
);
create index if not exists reservations_job on reservations(job_id);

-- la période d'une réservation suit toujours celle du job
create or replace function sync_reservation_period() returns trigger
language plpgsql set search_path = public as $$
begin
  select tstzrange(j.starts_at, j.ends_at, '[)') into new.period from jobs j where j.id = new.job_id;
  return new;
end $$;

drop trigger if exists trg_reservation_period on reservations;
create trigger trg_reservation_period before insert or update of job_id on reservations
  for each row execute function sync_reservation_period();

-- quand on change les dates d'un job, on décale toutes ses réservations.
-- Si un numéro de série est déjà pris sur les nouvelles dates, la contrainte
-- EXCLUDE fait échouer toute la modification : rien n'est enregistré à moitié.
create or replace function propagate_job_period() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.starts_at <> old.starts_at or new.ends_at <> old.ends_at then
    update reservations set period = tstzrange(new.starts_at, new.ends_at, '[)')
      where job_id = new.id;
  end if;
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    update reservations set state = 'cancelled' where job_id = new.id and state = 'reserved';
  end if;
  return new;
end $$;

drop trigger if exists trg_job_period on jobs;
create trigger trg_job_period after update on jobs
  for each row execute function propagate_job_period();

-- interdit de réserver une unité HS / en maintenance
create or replace function check_device_rentable() returns trigger
language plpgsql set search_path = public as $$
declare s text;
begin
  if new.state in ('reserved','out') then
    select status into s from devices where id = new.device_id;
    if s <> 'ok' then
      raise exception 'Unité non disponible (statut: %)', s using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_device_rentable on reservations;
create trigger trg_device_rentable before insert on reservations
  for each row execute function check_device_rentable();

-- ---------------------------------------------------------------------
-- 6. DEVIS (plusieurs options de prix par job)
-- ---------------------------------------------------------------------
create table if not exists quotes (
  id                 uuid primary key default gen_random_uuid(),
  job_id             uuid not null references jobs(id) on delete cascade,
  label              text not null default 'Option A',
  billable_days      numeric(6,2) not null default 1,  -- jours facturés (dégressif = moins que la durée réelle)
  show_unit_price    boolean not null default true,
  show_accessories   boolean not null default true,
  insurance_pct      numeric(5,2) not null default 0,
  discount_pct       numeric(5,2) not null default 0,
  fixed_total        numeric(10,2),                   -- si renseigné : prix forfaitaire HT
  vat_pct            numeric(5,2) not null default 20,
  notes              text,
  status             text not null default 'draft' check (status in ('draft','sent','accepted','refused')),
  created_at         timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 7. NUMÉROTATION AUTOMATIQUE  (AA-NNNN pour projets, AA-NNNN.NN pour jobs)
-- ---------------------------------------------------------------------
create table if not exists counters (
  key    text primary key,
  value  int not null
);

create or replace function next_counter(k text) returns int
language plpgsql set search_path = public as $$
declare v int;
begin
  insert into counters(key, value) values (k, 1)
    on conflict (key) do update set value = counters.value + 1
    returning value into v;
  return v;
end $$;

create or replace function set_project_number() returns trigger
language plpgsql set search_path = public as $$
declare yy text := to_char(now(), 'YY');
begin
  if new.number is null then
    new.number := yy || '-' || lpad(next_counter('project-' || yy)::text, 4, '0');
  end if;
  return new;
end $$;

drop trigger if exists trg_project_number on projects;
create trigger trg_project_number before insert on projects
  for each row execute function set_project_number();

create or replace function set_job_number() returns trigger
language plpgsql set search_path = public as $$
declare pnum text;
begin
  if new.number is null then
    select number into pnum from projects where id = new.project_id;
    new.number := pnum || '.' || lpad(next_counter('job-' || new.project_id)::text, 2, '0');
  end if;
  return new;
end $$;

drop trigger if exists trg_job_number on jobs;
create trigger trg_job_number before insert on jobs
  for each row execute function set_job_number();

-- ---------------------------------------------------------------------
-- 8. VUES DE DISPONIBILITÉ
-- ---------------------------------------------------------------------

-- état "maintenant" de chaque unité : au stock / dehors / maintenance / hs
create or replace view device_now as
select d.*,
       i.name as item_name,
       r.job_id as current_job_id,
       case
         when d.status <> 'ok' then d.status
         when r.state = 'out' then 'out'
         else 'in_stock'
       end as live_state
from devices d
join items i on i.id = d.item_id
left join lateral (
  select rr.job_id, rr.state from reservations rr
  where rr.device_id = d.id and rr.state = 'out'
  order by rr.out_at desc nulls last limit 1
) r on true;

-- inventaire agrégé par article et par site
create or replace view inventory_summary as
select i.id as item_id, i.name, i.ref, i.brand, i.category_id, i.daily_rate, i.purchase_price, i.serialized,
       s.id as site_id,
       coalesce(dv.total, st.total, 0)        as total,
       coalesce(dv.out_count, 0)              as out_count,
       coalesce(dv.maintenance_count, 0)      as maintenance_count,
       coalesce(dv.hs_count, 0)               as hs_count,
       case when i.serialized then coalesce(dv.in_stock, 0) else coalesce(st.total, 0) end as in_stock
from items i
cross join sites s
left join lateral (
  select count(*) filter (where dn.status not in ('sold','lost')) as total,
         count(*) filter (where dn.live_state = 'out') as out_count,
         count(*) filter (where dn.live_state = 'maintenance') as maintenance_count,
         count(*) filter (where dn.live_state = 'hs') as hs_count,
         count(*) filter (where dn.live_state = 'in_stock') as in_stock
  from device_now dn where dn.item_id = i.id and dn.site_id = s.id
) dv on i.serialized
left join lateral (
  select sum(quantity)::int as total from stock_levels sl where sl.item_id = i.id and sl.site_id = s.id
) st on not i.serialized
where not i.archived;

-- disponibilité des numéros de série d'un article sur une période
-- (utilisée par l'encart "numéros de série" à droite d'une liste)
create or replace function device_availability(p_item uuid, p_from timestamptz, p_to timestamptz, p_site uuid default null)
returns table (
  device_id uuid, serial_number text, barcode text, status text, location_name text,
  available boolean, conflict_job_id uuid, conflict_job_number text, conflict_job_name text
)
language sql stable set search_path = public as $$
  select d.id, d.serial_number, d.barcode, d.status, l.name,
         (d.status = 'ok' and c.job_id is null) as available,
         c.job_id, c.number, c.name
  from devices d
  left join locations l on l.id = d.location_id
  left join lateral (
    select r.job_id, j.number, j.name from reservations r join jobs j on j.id = r.job_id
    where r.device_id = d.id and r.state in ('reserved','out')
      and r.period && tstzrange(p_from, p_to, '[)')
    limit 1
  ) c on true
  where d.item_id = p_item
    and d.status not in ('sold','lost')
    and (p_site is null or d.site_id = p_site)
  order by (d.status = 'ok' and c.job_id is null) desc, d.serial_number;
$$;

-- quantité disponible d'un article non sérialisé sur une période
-- (approche prudente : somme de tout ce qui chevauche la période)
create or replace function quantity_available(p_item uuid, p_from timestamptz, p_to timestamptz, p_site uuid default null, p_exclude_job uuid default null)
returns int language sql stable set search_path = public as $$
  -- p_site null = tous les sites
  select coalesce((select sum(quantity) from stock_levels where item_id = p_item and (p_site is null or site_id = p_site)), 0)
       - coalesce((
           select sum(jl.quantity) from job_lines jl join jobs j on j.id = jl.job_id
           where jl.item_id = p_item and (p_site is null or j.site_id = p_site)
             and j.status in ('option','confirmed','out')
             and (p_exclude_job is null or j.id <> p_exclude_job)
             and tstzrange(j.starts_at, j.ends_at, '[)') && tstzrange(p_from, p_to, '[)')
         ), 0)::int;
$$;

-- ajoute un article dans une liste + ses articles associés, en une seule transaction.
-- Article déjà présent (même groupe) : la quantité augmente au lieu de créer une ligne.
create or replace function add_item_to_job(p_job uuid, p_item uuid, p_qty int default 1,
                                           p_group text default null, p_with_accessories boolean default true)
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
    return v_line;
  end if;
  select coalesce(max(sort_order), 0) + 10 into v_order from job_lines where job_id = p_job;
  insert into job_lines (job_id, item_id, quantity, group_label, sort_order)
    values (p_job, p_item, p_qty, p_group, v_order) returning id into v_line;
  if p_with_accessories then
    insert into job_lines (job_id, item_id, parent_line_id, quantity, group_label, sort_order, is_free)
    select p_job, a2.child_item_id, v_line, a2.quantity * p_qty, p_group, v_order + 1 + a2.sort_order, true
    from item_accessories a2 where a2.parent_item_id = p_item;
  end if;
  return v_line;
end $$;

-- ---------------------------------------------------------------------
-- 9. SÉCURITÉ (RLS) — tout utilisateur connecté de l'équipe lit/écrit,
--    les "readonly" ne font que lire. Personne d'anonyme n'accède à rien.
-- ---------------------------------------------------------------------
create or replace function is_writer() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role in ('admin','user'));
$$;

do $$
declare t text;
begin
  foreach t in array array['sites','locations','categories','items','item_accessories','devices',
    'stock_levels','maintenance_logs','clients','projects','jobs','job_lines','reservations','quotes','counters']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "%s_read" on %I', t, t);
    execute format('drop policy if exists "%s_write" on %I', t, t);
    execute format('create policy "%s_read" on %I for select to authenticated using (true)', t, t);
    execute format('create policy "%s_write" on %I for all to authenticated using (is_writer()) with check (is_writer())', t, t);
  end loop;
end $$;

-- suppression d'articles réservée aux admins (en plus des droits d'écriture)
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin');
$$;
revoke execute on function is_admin() from public, anon;
grant execute on function is_admin() to authenticated;
drop policy if exists items_delete_admin on items;
create policy items_delete_admin on items as restrictive for delete to authenticated using (is_admin());

alter table profiles enable row level security;
drop policy if exists profiles_read on profiles;
create policy profiles_read on profiles for select to authenticated using (true);
drop policy if exists profiles_self on profiles;
create policy profiles_self on profiles for update to authenticated using (id = auth.uid());

-- les vues s'exécutent avec les droits de l'appelant (respectent la RLS)
alter view device_now set (security_invoker = true);
alter view inventory_summary set (security_invoker = true);

-- création automatique du profil quand un compte est créé dans Supabase Auth
-- (username = partie avant le @ de l'email technique, ex: loris@rent.aynil.app)
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, username, display_name, role)
  values (new.id,
          split_part(new.email, '@', 1),
          coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)),
          'user')  -- le rôle se change à la main dans la table profiles, jamais à l'inscription
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- fonctions privilégiées : jamais appelables directement via l'API
revoke execute on function handle_new_user() from public, anon, authenticated;
revoke execute on function is_writer() from public, anon;
grant execute on function is_writer() to authenticated;

-- ---------------------------------------------------------------------
-- 10. TEMPS RÉEL : les postes ouverts reçoivent les changements instantanément
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table reservations; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table job_lines;    exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table jobs;         exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table devices;      exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table items;        exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table categories;   exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table stock_levels; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table projects;     exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table clients;      exception when duplicate_object then null; end;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 11. DONNÉES DE DÉPART
-- ---------------------------------------------------------------------
insert into sites (code, name, address) values ('MRS', 'Marseille', null)
  on conflict (code) do nothing;

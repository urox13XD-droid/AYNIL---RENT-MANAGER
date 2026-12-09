-- sous-catégories : à exécuter si schema.sql a déjà été appliqué avant ce changement
alter table categories add column if not exists parent_id uuid references categories(id) on delete cascade;
alter table categories drop constraint if exists categories_name_key;
alter table categories add constraint categories_parent_name_key unique nulls not distinct (parent_id, name);

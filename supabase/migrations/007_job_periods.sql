-- périodes d'un job : essais, tournage, retour. starts_at / ends_at restent la période bloquée au planning
-- (du premier jour d'essai, ou du tournage, jusqu'au retour).
alter table jobs add column if not exists tests_start timestamptz;
alter table jobs add column if not exists tests_end timestamptz;
alter table jobs add column if not exists shoot_start timestamptz;
alter table jobs add column if not exists shoot_end timestamptz;
alter table jobs add column if not exists return_at timestamptz;
update jobs set shoot_start = starts_at, shoot_end = ends_at where shoot_start is null;

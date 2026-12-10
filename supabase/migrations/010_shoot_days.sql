-- nombre de jours de tournage facturés (null = calculé depuis les dates de tournage)
alter table jobs add column if not exists shoot_days numeric(6,2);

-- copie d'une fiche article : fiche, associés, articles liés (auto / proposés), stock en quantité.
-- Les n° de série ne sont pas copiés (ils sont propres à chaque appareil).
create or replace function duplicate_item(p_item uuid) returns uuid
language plpgsql set search_path = public as $$
declare v_new uuid;
begin
  insert into items (name, brand, category_id, daily_rate, purchase_price, serialized, notes)
  select name || ' (copie)', brand, category_id, daily_rate, purchase_price, serialized, notes from items where id = p_item
  returning id into v_new;
  insert into item_accessories (parent_item_id, child_item_id, quantity, sort_order)
    select v_new, child_item_id, quantity, sort_order from item_accessories where parent_item_id = p_item;
  insert into item_links (parent_item_id, child_item_id, kind, quantity, sort_order)
    select v_new, child_item_id, kind, quantity, sort_order from item_links where parent_item_id = p_item and child_item_id <> v_new;
  insert into stock_levels (item_id, site_id, location_id, quantity)
    select v_new, site_id, location_id, quantity from stock_levels where item_id = p_item;
  return v_new;
end $$;

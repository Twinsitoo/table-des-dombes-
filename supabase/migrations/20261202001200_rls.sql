-- =====================================================================
-- 0012 Row Level Security par rôle
-- Règle générale : un utilisateur ne voit que les données de SON restaurant,
-- puis selon son rôle (lecture / écriture). Le public n'accède à rien
-- directement : la carte, les créneaux, les réservations et commandes en ligne
-- passent par des fonctions security definer ou des routes API (service role).
-- =====================================================================

create or replace function _apply_rls(p_table text, p_read app_role[], p_write app_role[])
returns void language plpgsql as $$
begin
  execute format('alter table %I enable row level security', p_table);
  execute format('drop policy if exists %I on %I', p_table || '_read', p_table);
  execute format('drop policy if exists %I on %I', p_table || '_write', p_table);
  execute format(
    'create policy %I on %I for select to authenticated using (restaurant_id = current_restaurant_id() and current_app_role() = any (%L::app_role[]))',
    p_table || '_read', p_table, p_read);
  if array_length(p_write, 1) > 0 then
    execute format(
      'create policy %I on %I for all to authenticated using (restaurant_id = current_restaurant_id() and current_app_role() = any (%L::app_role[])) with check (restaurant_id = current_restaurant_id() and current_app_role() = any (%L::app_role[]))',
      p_table || '_write', p_table, p_write, p_write);
  end if;
end $$;

do $$
declare
  all_roles app_role[] := '{gerant,manager,serveur,chef,commis}';
  front app_role[] := '{gerant,manager,serveur,chef}';   -- tout le monde sauf commis
  kitchen app_role[] := '{gerant,chef}';
  kitchen_all app_role[] := '{gerant,chef,commis}';
  mgmt app_role[] := '{gerant,manager}';
  owner app_role[] := '{gerant}';
  t text;
begin
  -- Calendrier et paramètres de service
  foreach t in array array['service_periods', 'closures', 'public_holidays'] loop
    perform _apply_rls(t, all_roles, owner);
  end loop;

  -- Carte, menus, suggestions : lecture pour tous, écriture gérant + chef
  foreach t in array array[
    'vat_profiles', 'vat_profile_rules', 'menu_categories', 'menu_items', 'menu_item_sizes', 'menu_item_prices',
    'menu_item_options', 'menu_item_sides', 'menu_item_allergens', 'set_menus', 'set_menu_variants', 'set_menu_steps',
    'set_menu_variant_steps', 'set_menu_step_choices', 'set_menu_supplements', 'weekly_specials', 'weekly_special_items'
  ] loop
    perform _apply_rls(t, all_roles, kitchen);
  end loop;

  -- Fiches techniques, ingrédients, fournisseurs, achats
  foreach t in array array['recipes', 'recipe_ingredients', 'supplier_prices'] loop
    perform _apply_rls(t, array['gerant', 'chef', 'manager']::app_role[], kitchen);
  end loop;
  foreach t in array array['ingredients', 'suppliers', 'retail_products', 'purchase_orders', 'purchase_order_lines'] loop
    perform _apply_rls(t, array['gerant', 'chef', 'manager', 'commis']::app_role[], kitchen);
  end loop;
  foreach t in array array['goods_receipts', 'stock_movements', 'inventories', 'inventory_lines', 'waste_logs', 'production_batches'] loop
    perform _apply_rls(t, array['gerant', 'chef', 'manager', 'commis']::app_role[], kitchen_all);
  end loop;

  -- Cave
  foreach t in array array['wines', 'wine_stock_movements', 'wine_pairings'] loop
    perform _apply_rls(t, front, array['gerant', 'manager', 'chef']::app_role[]);
  end loop;

  -- Salle, réservations, clients
  foreach t in array array['rooms'] loop
    perform _apply_rls(t, front, mgmt);
  end loop;
  perform _apply_rls('tables', front, array['gerant', 'manager', 'serveur']::app_role[]);  -- le serveur change l'état des tables
  foreach t in array array['reservations', 'waitlist'] loop
    perform _apply_rls(t, front, array['gerant', 'manager', 'serveur']::app_role[]);
  end loop;
  perform _apply_rls('customers', front, array['gerant', 'manager', 'serveur']::app_role[]);
  foreach t in array array['loyalty_transactions', 'gift_cards', 'reviews', 'events', 'quotes'] loop
    perform _apply_rls(t, mgmt, mgmt);
  end loop;

  -- Commandes et cuisine
  foreach t in array array['orders', 'order_items', 'order_item_choices', 'kitchen_tickets'] loop
    perform _apply_rls(t, front, front);
  end loop;
  perform _apply_rls('preorders', front, front);

  -- Encaissements importés, clôtures : gérant (le manager voit les paiements pour les additions)
  perform _apply_rls('payments', mgmt, owner);
  foreach t in array array['pos_imports', 'pos_item_sales', 'daily_closings'] loop
    perform _apply_rls(t, owner, owner);
  end loop;

  -- Personnel
  perform _apply_rls('employees', all_roles, mgmt);
  perform _apply_rls('employee_contracts', owner, owner);
  perform _apply_rls('shifts', all_roles, mgmt);
  perform _apply_rls('time_entries', mgmt, mgmt);
  perform _apply_rls('absences', all_roles, mgmt);
  perform _apply_rls('tip_distributions', mgmt, owner);

  -- HACCP : tout le monde lit, la cuisine et les managers saisissent
  foreach t in array array[
    'haccp_equipment', 'haccp_temperature_logs', 'haccp_cleaning_tasks', 'haccp_cleaning_logs',
    'haccp_oil_logs', 'haccp_labels', 'haccp_nonconformities'
  ] loop
    perform _apply_rls(t, all_roles, array['gerant', 'manager', 'chef', 'commis']::app_role[]);
  end loop;

  -- Facturation, automatisations
  foreach t in array array['invoice_sequences', 'invoices', 'invoice_lines', 'supplier_invoices', 'automations', 'automation_logs'] loop
    perform _apply_rls(t, owner, owner);
  end loop;
  perform _apply_rls('activity_feed', mgmt, owner);
end $$;

-- Les employés peuvent enregistrer leurs propres actions de terrain
create policy haccp_temperature_logs_insert_all on haccp_temperature_logs for insert to authenticated
  with check (restaurant_id = current_restaurant_id());
create policy haccp_cleaning_logs_insert_all on haccp_cleaning_logs for insert to authenticated
  with check (restaurant_id = current_restaurant_id());

-- ---------- Établissement et profils ----------
alter table restaurants enable row level security;
create policy restaurants_read on restaurants for select to authenticated using (id = current_restaurant_id());
create policy restaurants_write on restaurants for update to authenticated
  using (id = current_restaurant_id() and has_role('gerant'))
  with check (id = current_restaurant_id() and has_role('gerant'));

alter table profiles enable row level security;
create policy profiles_read on profiles for select to authenticated
  using (id = auth.uid() or restaurant_id = current_restaurant_id());
create policy profiles_manage on profiles for all to authenticated
  using (restaurant_id = current_restaurant_id() and has_role('gerant'))
  with check (restaurant_id = current_restaurant_id() and has_role('gerant'));
-- Le hash du PIN n'est jamais exposé à l'API (privilèges par colonne)
revoke select on profiles from authenticated, anon;
grant select (id, restaurant_id, full_name, role, phone, employee_id, active, created_at, updated_at)
  on profiles to authenticated;

-- ---------- Accès publics via fonctions ----------
grant execute on function visible_menu(uuid, consumption_mode, timestamptz, boolean) to anon, authenticated;
grant execute on function visible_set_menus(uuid, consumption_mode, timestamptz, boolean) to anon, authenticated;
grant execute on function set_menu_step_options(uuid) to anon, authenticated;
grant execute on function available_slots(uuid, date, int) to anon, authenticated;
revoke execute on function _apply_rls(text, app_role[], app_role[]) from public, anon, authenticated;
revoke execute on function apply_sale_stock(uuid) from public, anon;
revoke execute on function revert_sale_stock(uuid) from public, anon;
revoke execute on function verify_pin(uuid, text) from public, anon, authenticated;

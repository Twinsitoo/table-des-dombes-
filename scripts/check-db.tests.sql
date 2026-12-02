-- TEST: Rentabilité des plats (coût, food cost, prix conseillé)
select name, size_code as taille, price_sur_place_cents as sp, price_emporter_cents as em,
       cost_cents as cout, round(food_cost_pct * 100, 1) as fc_pct, suggested_price_cents as conseille
from v_menu_item_costing
where kind in ('plat', 'gourmand', 'epicerie')
order by food_cost_pct desc nulls last;

-- TEST: Carte visible — mercredi 02/12 midi, sur place (suggestions incluses, pas d'enfant ni de kilo)
select name, size_code, price_cents, source
from visible_menu('00000000-0000-4000-a000-000000000001', 'sur_place', '2026-12-02 12:30+01', false)
order by sort_order;

-- TEST: Carte visible — mercredi 02/12 midi, à emporter (sans Onglet ni gourmands)
select count(*) as nb_articles,
       count(*) filter (where name like 'Onglet%') as onglet,
       count(*) filter (where name like '%gourmand') as gourmands,
       count(*) filter (where source = 'suggestion') as suggestions
from visible_menu('00000000-0000-4000-a000-000000000001', 'emporter', '2026-12-02 12:30+01', false);

-- TEST: Carte visible — mercredi 02/12 soir (fermé) puis samedi 05/12 midi (suggestions expirées)
select 'mercredi soir' as moment, count(*) from visible_menu('00000000-0000-4000-a000-000000000001', 'sur_place', '2026-12-02 20:00+01', false)
union all
select 'samedi midi', count(*) filter (where source = 'suggestion') from visible_menu('00000000-0000-4000-a000-000000000001', 'sur_place', '2026-12-05 12:30+01', false);

-- TEST: Vente au kilo
select name, price_cents from visible_menu('00000000-0000-4000-a000-000000000001', 'au_kilo', now(), true);

-- TEST: Menus visibles mercredi midi sur place
select name, variant_label, price_cents from visible_set_menus('00000000-0000-4000-a000-000000000001', 'sur_place', '2026-12-02 12:30+01', false);

-- TEST: Choix de l'étape « Fromage ou dessert » de L'Incontournable (hors menus et gourmands exclus)
select o.label, o.surcharge_cents
from set_menu_steps st
join set_menus m on m.id = st.set_menu_id and m.name = 'L''Incontournable'
cross join lateral set_menu_step_options(st.id) o
where st.position = 3;

-- TEST: Coût théorique des menus
select m.name, t.variant_label, t.price_sur_place_cents, t.avg_cost_cents, t.min_cost_cents, t.max_cost_cents
from set_menus m cross join lateral set_menu_theoretical_cost(m.id) t
where m.kind in ('menu', 'enfant');

-- TEST: 86 sur les grenouilles → retirées de la carte ET des menus
update menu_items set is_86 = true where name like 'Grenouilles%';
select (select count(*) from visible_menu('00000000-0000-4000-a000-000000000001', 'sur_place', '2026-12-02 12:30+01', false) where name like 'Grenouilles%') as carte,
       (select count(*) from set_menu_steps st join set_menus m on m.id = st.set_menu_id and m.name = 'L''Incontournable'
          cross join lateral set_menu_step_options(st.id) o where st.position = 2) as choix_plat_incontournable;

-- TEST: Créneaux disponibles samedi 05/12 pour 4 personnes
update menu_items set is_86 = false where name like 'Grenouilles%';
select service, slot_time, remaining_covers, available
from available_slots('00000000-0000-4000-a000-000000000001', '2026-12-05', 4)
limit 8;

-- TEST: Précommande trop tôt refusée (J+7), puis acceptée
do $$
begin
  begin
    insert into preorders (restaurant_id, guest_name, menu_item_id, quantity_g, price_per_kg_cents, total_cents, pickup_date)
    select restaurant_id, 'Test', id, 1200, 15000, 0, current_date + 2 from menu_items where name = 'Ballottine de foie gras maison' and kind = 'vente_poids';
    raise exception 'ÉCHEC : la précommande à J+2 aurait dû être refusée';
  exception when others then
    if sqlerrm like 'ÉCHEC%' then raise; end if;
  end;
end $$;
insert into preorders (restaurant_id, guest_name, menu_item_id, quantity_g, price_per_kg_cents, total_cents, pickup_date)
select restaurant_id, 'Famille Martin', id, 1200, 15000, 0, date '2026-12-24' from menu_items where name = 'Ballottine de foie gras maison' and kind = 'vente_poids';
select guest_name, quantity_g, total_cents, pickup_date from preorders;

-- TEST: Décrément du stock à la clôture d'une commande (menu Dombiste + rillettes truite)
do $$
declare
  r uuid := '00000000-0000-4000-a000-000000000001';
  o uuid; oi uuid; m uuid; st1 uuid; st2 uuid;
begin
  insert into orders (restaurant_id, mode, channel, covers) values (r, 'sur_place', 'salle', 2) returning id into o;
  select id into m from set_menus where name = 'Le Menu Dombiste';
  select id into st1 from set_menu_steps where set_menu_id = m and position = 1;
  select id into st2 from set_menu_steps where set_menu_id = m and position = 2;
  insert into order_items (restaurant_id, order_id, set_menu_id, label, quantity, unit_price_cents, total_cents, course)
  values (r, o, m, 'Le Menu Dombiste', 2, 3400, 6800, 'plat') returning id into oi;
  insert into order_item_choices (restaurant_id, order_item_id, step_id, menu_item_id, label, course)
  select r, oi, st1, id, name, 'plat' from menu_items where name like 'Grenouilles%';
  insert into order_item_choices (restaurant_id, order_item_id, step_id, menu_item_id, label, course, surcharge_cents)
  select r, oi, st2, id, name, 'dessert', 300 from menu_items where name = 'Tarte Tatin';
  insert into order_items (restaurant_id, order_id, menu_item_id, option_id, label, quantity, unit_price_cents, total_cents, course)
  select r, o, i.id, op.id, i.name || ' — ' || op.label, 1, 800, 800, 'aperitif'
  from menu_items i join menu_item_options op on op.menu_item_id = i.id and op.label like 'Truite%'
  where i.name = 'Rillettes du Fumet des Dombes';
  update orders set status = 'cloturee', total_cents = 7600 where id = o;
end $$;
select coalesce(i.name, rp.name || ' ' || rp.variant) as produit, round(sum(sm.quantity), 3) as mouvement
from stock_movements sm
left join ingredients i on i.id = sm.ingredient_id
left join retail_products rp on rp.id = sm.retail_product_id
where sm.type = 'vente'
group by 1 order by 2;

-- TEST: Fil d'activité
select type, severity, message from activity_feed order by created_at;

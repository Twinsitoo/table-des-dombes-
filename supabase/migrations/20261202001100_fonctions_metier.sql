-- =====================================================================
-- 0011 Fonctions métier
--   • prix courant, règle « prix à emporter », TVA effective
--   • coût de revient (recettes récursives), coût article / menu, food cost
--   • carte visible (date, service, jours fériés, sur place / emporter / au kilo, 86)
--   • choix disponibles d'une étape de menu
--   • créneaux de réservation disponibles
--   • décrément du stock théorique à la vente (y compris choix des menus)
--   • plan de production des précommandes
-- =====================================================================

-- ---------- Prix ----------
create or replace function current_price(
  p_item uuid, p_size uuid, p_mode consumption_mode, p_on date default (now() at time zone 'Europe/Paris')::date
) returns int language sql stable as $$
  select price_cents from menu_item_prices
  where menu_item_id = p_item
    and size_id is not distinct from p_size
    and mode = p_mode
    and valid_from <= p_on and (valid_to is null or valid_to > p_on)
  order by valid_from desc
  limit 1
$$;

-- Règle par défaut des prix à emporter (settings.takeaway_price_rule)
create or replace function default_takeaway_price(p_restaurant uuid, p_dine_in_cents int) returns int
language sql stable as $$
  select case coalesce(settings -> 'takeaway_price_rule' ->> 'type', 'minus_cents')
    when 'minus_cents' then greatest(0, p_dine_in_cents - coalesce((settings -> 'takeaway_price_rule' ->> 'value')::int, 100))
    when 'percent' then round(p_dine_in_cents * (1 - coalesce((settings -> 'takeaway_price_rule' ->> 'value')::numeric, 0)))::int
    else p_dine_in_cents
  end
  from restaurants where id = p_restaurant
$$;

-- Taux de TVA effectif (pondéré) d'un article selon le mode
create or replace function item_vat_rate(p_item uuid, p_mode consumption_mode) returns numeric
language sql stable as $$
  select coalesce((
    select sum(r.rate * r.share)
    from menu_items i
    left join menu_categories c on c.id = i.category_id
    join vat_profile_rules r on r.vat_profile_id = coalesce(i.vat_profile_id, c.vat_profile_id) and r.mode = p_mode
    where i.id = p_item
  ), case p_mode when 'au_kilo' then 0.055 else 0.10 end)
$$;

-- Ventilation TVA d'un montant TTC (articles mixtes : Champagne gourmand…)
create or replace function vat_split(p_item uuid, p_mode consumption_mode, p_ttc_cents int)
returns table (rate numeric, share numeric, ttc_cents int, ht_cents int, vat_cents int)
language sql stable as $$
  with rules as (
    select r.rate, r.share
    from menu_items i
    left join menu_categories c on c.id = i.category_id
    join vat_profile_rules r on r.vat_profile_id = coalesce(i.vat_profile_id, c.vat_profile_id) and r.mode = p_mode
    where i.id = p_item
  ), eff as (
    select * from rules
    union all
    select case p_mode when 'au_kilo' then 0.055 else 0.10 end, 1 where not exists (select 1 from rules)
  )
  select rate, share,
         round(p_ttc_cents * share)::int,
         round(p_ttc_cents * share / (1 + rate))::int,
         round(p_ttc_cents * share)::int - round(p_ttc_cents * share / (1 + rate))::int
  from eff
$$;

-- ---------- Coûts de revient ----------
-- Coût HT (centimes) d'UNE unité de rendement de la recette (1 portion, 1 kg…)
create or replace function recipe_unit_cost(p_recipe uuid, p_depth int default 0) returns numeric
language plpgsql stable as $$
#variable_conflict use_column
declare
  r recipes%rowtype;
  v_total numeric := 0;
  v_line record;
  v_factor numeric;
begin
  if p_depth > 8 then
    raise exception 'Recette récursive détectée (%).', p_recipe;
  end if;
  select * into r from recipes where id = p_recipe;
  if not found then return null; end if;

  for v_line in
    select ri.*, i.unit as ing_unit, i.price_cents_per_unit, i.usable_yield,
           s.yield_unit as sub_unit
    from recipe_ingredients ri
    left join ingredients i on i.id = ri.ingredient_id
    left join recipes s on s.id = ri.sub_recipe_id
    where ri.recipe_id = p_recipe
  loop
    if v_line.ingredient_id is not null then
      v_factor := unit_factor(v_line.unit, v_line.ing_unit);
      if v_factor is null then continue; end if;   -- unités incompatibles : ligne ignorée (signalée dans l'UI)
      v_total := v_total
        + v_line.quantity * v_factor / (1 - v_line.loss_pct) / v_line.usable_yield * v_line.price_cents_per_unit;
    else
      v_factor := unit_factor(v_line.unit, v_line.sub_unit);
      if v_factor is null then continue; end if;
      v_total := v_total
        + v_line.quantity * v_factor / (1 - v_line.loss_pct) * coalesce(recipe_unit_cost(v_line.sub_recipe_id, p_depth + 1), 0);
    end if;
  end loop;

  return v_total / (r.yield_qty * (1 - r.loss_pct));
end $$;

-- Coût HT d'une portion d'article (taille, variante) ; vente au poids : coût au kg
create or replace function item_unit_cost(p_item uuid, p_size_code text default 'unique', p_option uuid default null)
returns numeric language plpgsql stable as $$
declare
  it menu_items%rowtype;
  sz menu_item_sizes%rowtype;
  op menu_item_options%rowtype;
  v_recipe uuid;
  v_coef numeric := 1;
  v_retail uuid;
begin
  select * into it from menu_items where id = p_item;
  if not found then return null; end if;
  select * into sz from menu_item_sizes where menu_item_id = p_item and code = coalesce(p_size_code, 'unique');
  if p_option is not null then select * into op from menu_item_options where id = p_option; end if;

  v_retail := coalesce(op.retail_product_id, it.retail_product_id);
  if v_retail is not null then
    return (select purchase_price_cents from retail_products where id = v_retail);
  end if;

  v_recipe := coalesce(sz.recipe_id, op.recipe_id, it.recipe_id);
  if v_recipe is null then
    -- épicerie à variantes (ex. rillettes) : coût moyen des produits des variantes
    return (select avg(rp.purchase_price_cents) from menu_item_options o
            join retail_products rp on rp.id = o.retail_product_id where o.menu_item_id = p_item);
  end if;
  if sz.recipe_id is null then v_coef := coalesce(sz.portion_coef, 1); end if;

  return recipe_unit_cost(v_recipe) * v_coef;
end $$;

create or replace function food_cost_target(p_item uuid) returns numeric language sql stable as $$
  select coalesce(c.food_cost_target, (r.settings ->> 'food_cost_target')::numeric, 0.30)
  from menu_items i
  join restaurants r on r.id = i.restaurant_id
  left join menu_categories c on c.id = i.category_id
  where i.id = p_item
$$;

-- Fiche de rentabilité : une ligne par article × taille (prix, coût, food cost, marge, prix conseillé)
create or replace view v_menu_item_costing with (security_invoker = true) as
with sizes as (
  -- Taille unique (size_id null) sauf si l'article existe en petite / grande, puis chaque taille déclarée (dont enfant)
  select i.id as menu_item_id, null::uuid as size_id, 'unique'::text as size_code, ''::text as size_label, 0 as size_position
  from menu_items i
  where i.archived_at is null and i.kind <> 'vente_poids'
    and not exists (select 1 from menu_item_sizes s where s.menu_item_id = i.id and s.code in ('petite', 'grande'))
  union all
  select s.menu_item_id, s.id, s.code, s.label, s.position
  from menu_item_sizes s
  join menu_items i on i.id = s.menu_item_id
  where i.archived_at is null and i.kind <> 'vente_poids' and s.code <> 'unique'
)
select
  i.restaurant_id,
  i.id as menu_item_id,
  i.name,
  i.kind,
  i.category_id,
  sz.size_id,
  sz.size_code,
  sz.size_label,
  current_price(i.id, sz.size_id, 'sur_place') as price_sur_place_cents,
  current_price(i.id, sz.size_id, 'emporter') as price_emporter_cents,
  item_vat_rate(i.id, 'sur_place') as vat_rate,
  round(item_unit_cost(i.id, sz.size_code), 2) as cost_cents,
  food_cost_target(i.id) as food_cost_target,
  case when current_price(i.id, sz.size_id, 'sur_place') > 0 and item_unit_cost(i.id, sz.size_code) is not null then
    round(item_unit_cost(i.id, sz.size_code) / (current_price(i.id, sz.size_id, 'sur_place') / (1 + item_vat_rate(i.id, 'sur_place'))), 4)
  end as food_cost_pct,
  case when current_price(i.id, sz.size_id, 'sur_place') > 0 and item_unit_cost(i.id, sz.size_code) is not null then
    round(current_price(i.id, sz.size_id, 'sur_place') / (1 + item_vat_rate(i.id, 'sur_place')) - item_unit_cost(i.id, sz.size_code))
  end as margin_ht_cents,
  case when item_unit_cost(i.id, sz.size_code) > 0 then
    round(current_price(i.id, sz.size_id, 'sur_place') / (1 + item_vat_rate(i.id, 'sur_place')) / item_unit_cost(i.id, sz.size_code), 2)
  end as coefficient,
  -- Prix TTC conseillé pour atteindre l'objectif, arrondi aux 50 centimes supérieurs
  case when item_unit_cost(i.id, sz.size_code) > 0 then
    (ceil(item_unit_cost(i.id, sz.size_code) / food_cost_target(i.id) * (1 + item_vat_rate(i.id, 'sur_place')) / 50) * 50)::int
  end as suggested_price_cents
from menu_items i
join sizes sz on sz.menu_item_id = i.id;

-- Coût théorique d'un menu par variante : moyenne / min / max selon les choix possibles
create or replace function set_menu_theoretical_cost(p_set_menu uuid)
returns table (variant_id uuid, variant_label text, price_sur_place_cents int, avg_cost_cents numeric, min_cost_cents numeric, max_cost_cents numeric)
language sql stable as $$
  with choice_costs as (
    select st.id as step_id, item_unit_cost(c.menu_item_id, c.size_code) as cost
    from set_menu_steps st
    join set_menu_step_choices c on c.step_id = st.id
    where st.set_menu_id = p_set_menu and c.menu_item_id is not null
    union all
    select st.id, item_unit_cost(i.id, c.size_code)
    from set_menu_steps st
    join set_menu_step_choices c on c.step_id = st.id and c.category_id is not null
    join menu_items i on i.category_id = c.category_id
      and i.active and i.archived_at is null and not i.excluded_from_set_menus and i.kind not in ('suggestion', 'gourmand')
    where st.set_menu_id = p_set_menu
  ), per_step as (
    select step_id, avg(cost) as avg_c, min(cost) as min_c, max(cost) as max_c
    from choice_costs where cost is not null group by step_id
  )
  select v.id, v.label, v.price_sur_place_cents,
         round(sum(ps.avg_c), 2), round(sum(ps.min_c), 2), round(sum(ps.max_c), 2)
  from set_menu_variants v
  join set_menu_steps st on st.set_menu_id = v.set_menu_id
    and (not exists (select 1 from set_menu_variant_steps vs where vs.variant_id = v.id)
         or exists (select 1 from set_menu_variant_steps vs where vs.variant_id = v.id and vs.step_id = st.id))
  left join per_step ps on ps.step_id = st.id
  where v.set_menu_id = p_set_menu
  group by v.id, v.label, v.price_sur_place_cents, v.position
  order by v.position
$$;

-- Coût réel d'une ligne de commande (menus : selon les choix effectivement faits)
create or replace function order_item_cost(p_order_item uuid) returns numeric
language sql stable as $$
  select case
    when oi.menu_item_id is not null then
      coalesce(item_unit_cost(oi.menu_item_id, oi.size_code, oi.option_id), 0) * oi.quantity
    else
      coalesce((select sum(coalesce(item_unit_cost(c.menu_item_id, c.size_code, c.option_id), 0))
                from order_item_choices c where c.order_item_id = oi.id), 0) * oi.quantity
  end
  from order_items oi where oi.id = p_order_item
$$;

-- ---------- Carte visible ----------
-- Articles visibles à un instant donné, pour un mode (sur place / emporter / au kilo).
-- p_ignore_service = true pour la carte digitale consultée hors service (QR code).
create or replace function visible_menu(
  p_restaurant uuid,
  p_mode consumption_mode,
  p_at timestamptz default now(),
  p_ignore_service boolean default false
) returns table (
  menu_item_id uuid, category_id uuid, kind item_kind, name text, size_id uuid, size_code text,
  size_label text, price_cents int, source text, weekly_special_id uuid, course course_kind, sort_order int
) language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_tz text;
  v_date date;
  v_service service_kind;
  v_holiday boolean;
begin
  select timezone into v_tz from restaurants where id = p_restaurant;
  v_date := (p_at at time zone v_tz)::date;
  v_service := service_at(p_restaurant, p_at);
  v_holiday := is_public_holiday(p_restaurant, v_date);

  if p_mode <> 'au_kilo' and not p_ignore_service
     and (v_service is null or is_closed(p_restaurant, v_date, v_service)) then
    return;   -- restaurant fermé ou hors service
  end if;

  -- Carte (hors suggestions)
  return query
  select i.id, i.category_id, i.kind, i.name, s.id, s.code, s.label,
         current_price(i.id, s.id, p_mode, v_date), 'carte'::text, null::uuid, c.course,
         coalesce(c.position, 0) * 1000 + i.position * 10 + s.position
  from menu_items i
  left join menu_categories c on c.id = i.category_id
  -- taille unique (prix sans taille) + tailles déclarées ; seules celles qui ont un prix sont gardées
  cross join lateral (
    select null::uuid as id, 'unique'::text as code, null::text as label, 0 as position
    union all
    select ms.id, ms.code, ms.label, ms.position from menu_item_sizes ms where ms.menu_item_id = i.id
  ) s
  where i.restaurant_id = p_restaurant
    and i.active and i.archived_at is null and not i.is_86
    and i.kind <> 'suggestion'
    and case p_mode
          when 'sur_place' then i.dine_in_available and i.kind <> 'vente_poids'
          when 'emporter' then i.takeaway_available and i.kind <> 'vente_poids'
          when 'au_kilo' then i.kind = 'vente_poids'
        end
    and (p_mode = 'au_kilo' or p_ignore_service or v_service = any (i.services))
    and current_price(i.id, s.id, p_mode, v_date) is not null;

  -- Suggestions du chef publiées et valides (dates, services, jours fériés)
  if p_mode <> 'au_kilo' then
    return query
    select i.id, i.category_id, i.kind, i.name, null::uuid, 'unique'::text, null::text,
           case p_mode when 'sur_place' then wsi.price_sur_place_cents else wsi.price_emporter_cents end,
           'suggestion'::text, ws.id, wsi.course, wsi.position
    from weekly_specials ws
    join weekly_special_items wsi on wsi.weekly_special_id = ws.id
    join menu_items i on i.id = wsi.menu_item_id
    where ws.restaurant_id = p_restaurant
      and ws.status = 'publiee'
      and v_date between ws.valid_from and ws.valid_to
      and (p_ignore_service or v_service = any (ws.services))
      and not (ws.exclude_public_holidays and v_holiday)
      and i.active and not i.is_86
      and (p_mode = 'sur_place' or wsi.price_emporter_cents is not null);
  end if;
end $$;

-- Menus visibles (et leurs variantes de prix) selon le mode et l'instant
create or replace function visible_set_menus(
  p_restaurant uuid,
  p_mode consumption_mode,
  p_at timestamptz default now(),
  p_ignore_service boolean default false
) returns table (set_menu_id uuid, name text, kind set_menu_kind, variant_id uuid, variant_label text, price_cents int, weekly_special_id uuid)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_tz text;
  v_date date;
  v_service service_kind;
  v_holiday boolean;
begin
  if p_mode = 'au_kilo' then return; end if;
  select timezone into v_tz from restaurants where id = p_restaurant;
  v_date := (p_at at time zone v_tz)::date;
  v_service := service_at(p_restaurant, p_at);
  v_holiday := is_public_holiday(p_restaurant, v_date);
  if not p_ignore_service and (v_service is null or is_closed(p_restaurant, v_date, v_service)) then
    return;
  end if;

  return query
  select m.id, m.name, m.kind, v.id, v.label,
         case p_mode when 'sur_place' then v.price_sur_place_cents else v.price_emporter_cents end,
         m.weekly_special_id
  from set_menus m
  join set_menu_variants v on v.set_menu_id = m.id
  left join weekly_specials ws on ws.id = m.weekly_special_id
  where m.restaurant_id = p_restaurant and m.active
    and case p_mode when 'sur_place' then m.dine_in_available else m.takeaway_available and v.price_emporter_cents is not null end
    and (p_ignore_service or v_service = any (m.services))
    and (m.kind <> 'formule_suggestion' or (
          ws.status = 'publiee' and v_date between ws.valid_from and ws.valid_to
          and (p_ignore_service or v_service = any (ws.services))
          and not (ws.exclude_public_holidays and v_holiday)))
  order by m.position, v.position;
end $$;

-- Choix disponibles d'une étape (articles en rupture et « hors menus » exclus)
create or replace function set_menu_step_options(p_step uuid)
returns table (menu_item_id uuid, label text, size_code text, surcharge_cents int, is_default boolean, sort_order int)
language sql stable security definer set search_path = public as $$
  select i.id, coalesce(c.label_override, i.name), c.size_code, c.surcharge_cents, c.is_default, c.position * 1000
  from set_menu_step_choices c
  join menu_items i on i.id = c.menu_item_id
  where c.step_id = p_step and i.active and i.archived_at is null and not i.is_86
  union all
  select i.id, i.name, c.size_code, c.surcharge_cents, false, c.position * 1000 + i.position
  from set_menu_step_choices c
  join menu_items i on i.category_id = c.category_id
  where c.step_id = p_step and c.category_id is not null
    and i.active and i.archived_at is null and not i.is_86
    and not i.excluded_from_set_menus and i.kind not in ('suggestion', 'gourmand')
    and not exists (select 1 from set_menu_step_choices c2 where c2.step_id = p_step and c2.menu_item_id = i.id)
  order by 6
$$;

-- ---------- Réservations : créneaux disponibles ----------
create or replace function available_slots(p_restaurant uuid, p_date date, p_party_size int)
returns table (service service_kind, slot_time time, starts_at timestamptz, remaining_covers int, available boolean)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_tz text;
  v_duration int;
  sp record;
  v_slot time;
  v_start timestamptz;
  v_overlap int;
  v_same int;
  v_remaining int;
begin
  select timezone, coalesce((settings ->> 'default_table_duration_minutes')::int, 105)
    into v_tz, v_duration from restaurants where id = p_restaurant;

  for sp in
    select * from service_periods
    where restaurant_id = p_restaurant and active and weekday = extract(isodow from p_date)
    order by opens_at
  loop
    continue when is_closed(p_restaurant, p_date, sp.service);
    v_slot := sp.opens_at;
    while v_slot <= sp.last_seating_at loop
      v_start := (p_date + v_slot) at time zone v_tz;
      if v_start > now() + interval '30 minutes' then
        select coalesce(sum(r.party_size), 0),
               coalesce(sum(r.party_size) filter (where r.starts_at = v_start), 0)
          into v_overlap, v_same
        from reservations r
        where r.restaurant_id = p_restaurant
          and r.status not in ('annulee', 'no_show', 'terminee')
          and r.starts_at < v_start + make_interval(mins => v_duration)
          and r.starts_at + make_interval(mins => r.duration_minutes) > v_start;
        v_remaining := least(sp.capacity_covers - v_overlap, sp.max_covers_per_slot - v_same);
        service := sp.service;
        slot_time := v_slot;
        starts_at := v_start;
        remaining_covers := greatest(v_remaining, 0);
        available := v_remaining >= p_party_size;
        return next;
      end if;
      v_slot := v_slot + make_interval(mins => sp.slot_interval_minutes);
    end loop;
  end loop;
end $$;

-- ---------- Stock théorique ----------
-- Besoin en ingrédients (unité de stock) pour p_factor unités de rendement d'une recette
create or replace function recipe_explode(p_recipe uuid, p_factor numeric, p_depth int default 0)
returns table (ingredient_id uuid, quantity numeric)
language plpgsql stable as $$
#variable_conflict use_column
declare
  r recipes%rowtype;
  v_line record;
  v_per_unit numeric;
begin
  if p_depth > 8 then raise exception 'Recette récursive détectée (%).', p_recipe; end if;
  select * into r from recipes where id = p_recipe;
  if not found then return; end if;
  v_per_unit := p_factor / (r.yield_qty * (1 - r.loss_pct));

  for v_line in
    select ri.*, i.unit as ing_unit, i.usable_yield, s.yield_unit as sub_unit
    from recipe_ingredients ri
    left join ingredients i on i.id = ri.ingredient_id
    left join recipes s on s.id = ri.sub_recipe_id
    where ri.recipe_id = p_recipe
  loop
    if v_line.ingredient_id is not null then
      if unit_factor(v_line.unit, v_line.ing_unit) is null then continue; end if;
      ingredient_id := v_line.ingredient_id;
      quantity := v_line.quantity * unit_factor(v_line.unit, v_line.ing_unit)
                  / (1 - v_line.loss_pct) / v_line.usable_yield * v_per_unit;
      return next;
    elsif unit_factor(v_line.unit, v_line.sub_unit) is not null then
      return query select * from recipe_explode(
        v_line.sub_recipe_id,
        v_line.quantity * unit_factor(v_line.unit, v_line.sub_unit) / (1 - v_line.loss_pct) * v_per_unit,
        p_depth + 1);
    end if;
  end loop;
end $$;

-- Décrémente le stock théorique d'une ligne de commande (plat, épicerie, menu avec ses choix)
create or replace function apply_sale_stock(p_order_item uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  oi order_items%rowtype;
  v_portion record;
  v_item menu_items%rowtype;
  v_size menu_item_sizes%rowtype;
  v_opt menu_item_options%rowtype;
  v_recipe uuid;
  v_coef numeric;
  v_retail uuid;
begin
  select * into oi from order_items where id = p_order_item for update;
  if not found or oi.stock_applied or oi.voided_at is not null then return; end if;

  for v_portion in
    select oi.menu_item_id as menu_item_id, oi.size_code as size_code, oi.option_id as option_id, oi.quantity as qty
    where oi.menu_item_id is not null
    union all
    select c.menu_item_id, c.size_code, c.option_id, oi.quantity
    from order_item_choices c where c.order_item_id = oi.id and c.menu_item_id is not null
  loop
    select * into v_item from menu_items where id = v_portion.menu_item_id;
    v_size := null; v_opt := null;
    select * into v_size from menu_item_sizes where menu_item_id = v_item.id and code = v_portion.size_code;
    if v_portion.option_id is not null then select * into v_opt from menu_item_options where id = v_portion.option_id; end if;

    v_retail := coalesce(v_opt.retail_product_id, v_item.retail_product_id);
    if v_retail is not null then
      insert into stock_movements (restaurant_id, retail_product_id, type, quantity, reference_table, reference_id)
      values (oi.restaurant_id, v_retail, 'vente', -v_portion.qty, 'order_items', oi.id);
      continue;
    end if;

    v_recipe := coalesce(v_size.recipe_id, v_opt.recipe_id, v_item.recipe_id);
    continue when v_recipe is null;
    v_coef := case when v_size.recipe_id is null then coalesce(v_size.portion_coef, 1) else 1 end;

    insert into stock_movements (restaurant_id, ingredient_id, type, quantity, unit_cost_cents, reference_table, reference_id)
    select oi.restaurant_id, e.ingredient_id, 'vente', -round(sum(e.quantity), 3), max(i.price_cents_per_unit), 'order_items', oi.id
    from recipe_explode(v_recipe, v_portion.qty * v_coef) e
    join ingredients i on i.id = e.ingredient_id
    group by e.ingredient_id
    having round(sum(e.quantity), 3) > 0;
  end loop;

  update order_items set stock_applied = true where id = oi.id;
end $$;

-- Annule le décrément d'une ligne (ligne annulée après coup)
create or replace function revert_sale_stock(p_order_item uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from stock_movements where reference_table = 'order_items' and reference_id = p_order_item and type = 'vente';
  update order_items set stock_applied = false where id = p_order_item;
end $$;

-- À la clôture d'une commande (ou retrait d'une commande à emporter) : décrément de toutes les lignes
create or replace function orders_apply_stock() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if (new.status = 'cloturee' and old.status is distinct from 'cloturee')
     or (new.takeaway_status = 'recuperee' and old.takeaway_status is distinct from 'recuperee') then
    for v_id in select id from order_items where order_id = new.id and not stock_applied and voided_at is null loop
      perform apply_sale_stock(v_id);
    end loop;
  end if;
  return new;
end $$;
create trigger trg_orders_apply_stock after update of status, takeaway_status on orders
  for each row execute function orders_apply_stock();

create or replace function order_items_void_stock() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.voided_at is not null and old.voided_at is null and old.stock_applied then
    perform revert_sale_stock(new.id);
  end if;
  return new;
end $$;
create trigger trg_order_items_void after update of voided_at on order_items
  for each row execute function order_items_void_stock();

-- ---------- Précommandes : plan de production ----------
create or replace view v_preorder_production with (security_invoker = true) as
select p.restaurant_id, p.pickup_date, p.menu_item_id, i.name,
       sum(p.quantity_g) as total_g,
       count(*) as orders_count,
       sum(p.total_cents) as total_cents,
       sum(p.deposit_cents) filter (where p.deposit_paid_at is not null) as deposits_paid_cents
from preorders p
join menu_items i on i.id = p.menu_item_id
where p.status not in ('annulee', 'recuperee')
group by p.restaurant_id, p.pickup_date, p.menu_item_id, i.name;

-- ---------- Alertes stock ----------
create or replace view v_stock_alerts with (security_invoker = true) as
select restaurant_id, 'ingredient'::text as kind, id, name, current_stock, min_stock, unit::text as unit, storage_zone
from ingredients where active and current_stock <= min_stock
union all
select restaurant_id, 'epicerie', id, name || coalesce(' — ' || variant, ''), current_stock, min_stock, 'piece', null
from retail_products where active and current_stock <= min_stock;

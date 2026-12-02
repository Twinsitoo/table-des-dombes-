-- =====================================================================
-- 0004 Achats, réceptions, mouvements de stock, inventaires, pertes, cave
-- =====================================================================

create type stock_movement_type as enum (
  'achat', 'reception', 'vente', 'perte', 'inventaire', 'production', 'consommation_production', 'ajustement', 'retour'
);
create type purchase_order_status as enum ('brouillon', 'a_valider', 'envoye', 'partiel', 'recu', 'annule');

create table purchase_orders (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  supplier_id uuid not null references suppliers (id) on delete restrict,
  reference text,
  status purchase_order_status not null default 'brouillon',
  origin text not null default 'manuel',            -- manuel | seuil_minimum | precommandes | automatisation
  expected_on date,
  sent_at timestamptz,
  sent_to_email text,
  total_cents int not null default 0,
  notes text,
  created_by uuid references profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on purchase_orders (restaurant_id, status);
create trigger trg_po_updated before update on purchase_orders for each row execute function set_updated_at();

create table purchase_order_lines (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  purchase_order_id uuid not null references purchase_orders (id) on delete cascade,
  ingredient_id uuid references ingredients (id) on delete restrict,
  retail_product_id uuid references retail_products (id) on delete restrict,
  quantity numeric(12, 3) not null check (quantity > 0),
  unit unit_kind not null,
  unit_price_cents numeric(12, 2),
  received_qty numeric(12, 3),
  check (num_nonnulls(ingredient_id, retail_product_id) = 1)
);
create index on purchase_order_lines (purchase_order_id);

-- Réception de marchandises : contrôle quantités, prix, température, lot, DLC
create table goods_receipts (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  purchase_order_id uuid references purchase_orders (id) on delete set null,
  supplier_id uuid not null references suppliers (id) on delete restrict,
  received_at timestamptz not null default now(),
  received_by uuid references profiles (id) on delete set null,
  delivery_note_photo_path text,
  temperature_c numeric(4, 1),
  temperature_ok boolean,
  packaging_ok boolean not null default true,
  conforming boolean not null default true,
  notes text,
  -- lignes : [{ ingredient_id, retail_product_id, qty, unit, unit_price_cents, lot, dlc, ok }]
  lines jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create index on goods_receipts (restaurant_id, received_at desc);

-- Journal unique des mouvements (ventes, réceptions, pertes, inventaires, productions)
create table stock_movements (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  ingredient_id uuid references ingredients (id) on delete cascade,
  retail_product_id uuid references retail_products (id) on delete cascade,
  type stock_movement_type not null,
  quantity numeric(12, 3) not null,                 -- signé, dans l'unité de stock (+ entrée / − sortie)
  unit_cost_cents numeric(12, 2),
  lot_number text,
  dlc date,
  reference_table text,                             -- order_items, goods_receipts, waste_logs, inventories…
  reference_id uuid,
  note text,
  created_by uuid references profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (num_nonnulls(ingredient_id, retail_product_id) = 1)
);
create index on stock_movements (restaurant_id, created_at desc);
create index on stock_movements (ingredient_id, created_at desc);
create index on stock_movements (reference_table, reference_id);
create index on stock_movements (restaurant_id, dlc) where dlc is not null;

-- Le stock courant suit le journal
create or replace function stock_movements_apply() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.ingredient_id is not null then
      update ingredients set current_stock = current_stock + new.quantity where id = new.ingredient_id;
    else
      update retail_products set current_stock = current_stock + new.quantity::int where id = new.retail_product_id;
    end if;
    return new;
  elsif tg_op = 'DELETE' then
    if old.ingredient_id is not null then
      update ingredients set current_stock = current_stock - old.quantity where id = old.ingredient_id;
    else
      update retail_products set current_stock = current_stock - old.quantity::int where id = old.retail_product_id;
    end if;
    return old;
  end if;
  return null;
end $$;
create trigger trg_stock_movements_apply after insert or delete on stock_movements
  for each row execute function stock_movements_apply();

create table inventories (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  zone text,                                        -- null = inventaire complet
  status text not null default 'en_cours' check (status in ('en_cours', 'valide')),
  started_at timestamptz not null default now(),
  validated_at timestamptz,
  validated_by uuid references profiles (id) on delete set null,
  variance_value_cents int,
  notes text
);
create index on inventories (restaurant_id, started_at desc);

create table inventory_lines (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  inventory_id uuid not null references inventories (id) on delete cascade,
  ingredient_id uuid references ingredients (id) on delete cascade,
  retail_product_id uuid references retail_products (id) on delete cascade,
  theoretical_qty numeric(12, 3) not null,
  counted_qty numeric(12, 3),
  unit_cost_cents numeric(12, 2),
  counted_by uuid references profiles (id) on delete set null,
  counted_at timestamptz,
  check (num_nonnulls(ingredient_id, retail_product_id) = 1)
);
create index on inventory_lines (inventory_id);

create table waste_logs (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  ingredient_id uuid references ingredients (id) on delete set null,
  menu_item_id uuid references menu_items (id) on delete set null,
  retail_product_id uuid references retail_products (id) on delete set null,
  quantity numeric(12, 3) not null,
  unit unit_kind not null,
  reason text not null check (reason in ('dlc_depassee', 'casse', 'erreur_preparation', 'retour_client', 'surproduction', 'qualite', 'autre')),
  cost_cents int not null default 0,
  note text,
  logged_by uuid references profiles (id) on delete set null,
  logged_at timestamptz not null default now()
);
create index on waste_logs (restaurant_id, logged_at desc);

-- ---------- Cave à vins et boissons ----------
create type wine_color as enum ('rouge', 'blanc', 'rose', 'effervescent', 'liquoreux', 'orange');

create table wines (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  kind text not null default 'vin' check (kind in ('vin', 'champagne', 'biere', 'cidre', 'spiritueux', 'soft', 'cafe_the')),
  name text not null,                               -- cuvée
  domain text,
  appellation text,
  region text,                                      -- Bugey, Beaujolais, Bourgogne, Jura…
  vintage int,
  color wine_color,
  grape_varieties text[],
  bottle_volume_cl int not null default 75,
  glass_volume_cl int default 12,
  purchase_price_cents int not null default 0,      -- HT par bouteille
  bottle_price_cents int,                           -- TTC sur place
  glass_price_cents int,
  takeaway_price_cents int,
  supplier_id uuid references suppliers (id) on delete set null,
  stock_bottles int not null default 0,
  min_stock_bottles int not null default 0,
  location text,                                    -- casier, cave, bar
  ai_description text,
  tasting_notes text,
  on_list boolean not null default true,
  sold_by_glass boolean not null default false,
  used_in_menu_item_id uuid references menu_items (id) on delete set null,  -- ex. champagne du Champagne gourmand
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on wines (restaurant_id, kind);
create trigger trg_wines_updated before update on wines for each row execute function set_updated_at();

create table wine_stock_movements (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  wine_id uuid not null references wines (id) on delete cascade,
  type text not null check (type in ('achat', 'vente_bouteille', 'ouverture_verre', 'perte', 'inventaire', 'ajustement', 'casse')),
  quantity_bottles int not null,                    -- signé
  opened_at timestamptz,                            -- bouteilles ouvertes au verre
  glasses_sold int,
  glasses_lost int,
  unit_cost_cents int,
  note text,
  created_by uuid references profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index on wine_stock_movements (wine_id, created_at desc);

create or replace function wine_movements_apply() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update wines set stock_bottles = stock_bottles + new.quantity_bottles where id = new.wine_id;
  return new;
end $$;
create trigger trg_wine_movements_apply after insert on wine_stock_movements
  for each row execute function wine_movements_apply();

create table wine_pairings (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  wine_id uuid not null references wines (id) on delete cascade,
  menu_item_id uuid references menu_items (id) on delete cascade,
  set_menu_id uuid references set_menus (id) on delete cascade,
  note text,
  check (num_nonnulls(menu_item_id, set_menu_id) = 1)
);
create index on wine_pairings (menu_item_id);

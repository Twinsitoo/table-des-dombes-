-- =====================================================================
-- 0002 Fournisseurs, ingrédients, épicerie, fiches techniques
-- =====================================================================

create type supplier_type as enum (
  'pisciculteur', 'eleveur', 'volailler', 'maraicher', 'fromager', 'vigneron',
  'epicerie_fine', 'grossiste', 'boulanger', 'boucher', 'autre'
);

create table suppliers (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  name text not null,
  type supplier_type not null default 'grossiste',
  is_local_producer boolean not null default false,
  contact_name text,
  email text,
  phone text,
  address text,
  city text,
  delivery_days smallint[] not null default '{}',   -- 1 = lundi
  market_days text,                                 -- ex. « Marché de Villars samedi matin »
  min_order_cents int,
  lead_time_days int default 1,
  labels text[] not null default '{}',              -- Label Rouge, AOP Bresse…
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on suppliers (restaurant_id);
create trigger trg_suppliers_updated before update on suppliers for each row execute function set_updated_at();

create table ingredients (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  name text not null,
  category text,                                    -- poissonnerie, crèmerie, légumes, épicerie…
  unit unit_kind not null default 'kg',             -- unité d'achat / de stock
  price_cents_per_unit numeric(12, 2) not null default 0,  -- prix HT par unité (ex. 4200 = 42 €/kg)
  usable_yield numeric(5, 4) not null default 1 check (usable_yield > 0 and usable_yield <= 1), -- rendement après parage
  supplier_id uuid references suppliers (id) on delete set null,
  current_stock numeric(12, 3) not null default 0,
  min_stock numeric(12, 3) not null default 0,
  reorder_qty numeric(12, 3),
  storage_zone text,                                -- chambre froide, frigo poisson, réserve sèche, congélateur…
  season_months smallint[] not null default '{}',   -- 1..12 ; vide = toute l'année
  allergens allergen_code[] not null default '{}',
  is_homemade_base boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (restaurant_id, name)
);
create index on ingredients (restaurant_id);
create index on ingredients (supplier_id);
create trigger trg_ingredients_updated before update on ingredients for each row execute function set_updated_at();

-- Historique des prix fournisseurs (détection des hausses)
create table supplier_prices (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  supplier_id uuid not null references suppliers (id) on delete cascade,
  ingredient_id uuid not null references ingredients (id) on delete cascade,
  price_cents_per_unit numeric(12, 2) not null,
  valid_from date not null default current_date,
  source text not null default 'manuel',           -- manuel | reception | facture_ia
  created_at timestamptz not null default now()
);
create index on supplier_prices (ingredient_id, valid_from desc);

-- Produits d'épicerie revendus (rillettes du Fumet des Dombes, pâtés, conserves…)
create table retail_products (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  name text not null,
  variant text,                                     -- carpe au citron, truite à la Chartreuse…
  packaging text,                                   -- pot de 90 g, boîte de 111 g…
  net_weight_g int,
  supplier_id uuid references suppliers (id) on delete set null,
  purchase_price_cents int not null default 0,
  current_stock int not null default 0,
  min_stock int not null default 0,
  ean text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on retail_products (restaurant_id);
create trigger trg_retail_updated before update on retail_products for each row execute function set_updated_at();

-- Fiches techniques (plats) et préparations de base (is_base = true)
create table recipes (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  name text not null,
  is_base boolean not null default false,           -- préparation de base réutilisable
  yield_qty numeric(10, 3) not null default 1 check (yield_qty > 0),
  yield_unit unit_kind not null default 'portion',  -- ex. 4 kg de gratin, 1 portion
  loss_pct numeric(5, 4) not null default 0 check (loss_pct >= 0 and loss_pct < 1),
  station kitchen_station not null default 'chaud',
  prep_minutes int,
  shelf_life_days int,                              -- DLC des productions maison
  steps jsonb not null default '[]',                -- [{ "order": 1, "text": "…" }]
  plating_photo_path text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on recipes (restaurant_id, is_base);
create trigger trg_recipes_updated before update on recipes for each row execute function set_updated_at();

create table recipe_ingredients (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  recipe_id uuid not null references recipes (id) on delete cascade,
  ingredient_id uuid references ingredients (id) on delete restrict,
  sub_recipe_id uuid references recipes (id) on delete restrict,
  quantity numeric(12, 3) not null check (quantity > 0),
  unit unit_kind not null default 'g',
  loss_pct numeric(5, 4) not null default 0 check (loss_pct >= 0 and loss_pct < 1),
  position int not null default 0,
  note text,
  check (num_nonnulls(ingredient_id, sub_recipe_id) = 1),
  check (sub_recipe_id is null or sub_recipe_id <> recipe_id)
);
create index on recipe_ingredients (recipe_id);
create index on recipe_ingredients (ingredient_id);
create index on recipe_ingredients (sub_recipe_id);

-- Les préparations de base (gratin dauphinois, pain brioché, saumon fumé maison…)
create view sub_recipes with (security_invoker = true) as
  select * from recipes where is_base;

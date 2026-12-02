-- =====================================================================
-- 0003 Carte : catégories, articles, tailles, double prix, variantes,
--      accompagnements, allergènes, menus à étapes, suggestions de la semaine
-- =====================================================================

create type item_kind as enum (
  'plat',          -- article de la carte
  'epicerie',      -- pot / conserve (stock à l'unité)
  'vente_poids',   -- vendu au kilo sur commande (foie gras, saumon fumé)
  'boisson',
  'gourmand',      -- café / thé / champagne gourmand
  'suggestion'     -- article des suggestions du chef (visible via weekly_specials)
);
create type course_kind as enum ('aperitif', 'entree', 'plat', 'fromage', 'dessert', 'boisson');
create type set_menu_kind as enum ('menu', 'enfant', 'formule_suggestion');

-- ---------- TVA ----------
create table vat_profiles (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  name text not null,                               -- Restauration, Épicerie, Alcool, Mixte champagne…
  description text,
  unique (restaurant_id, name)
);

-- Taux par mode de consommation ; plusieurs lignes par mode = ventilation (somme des parts = 1)
create table vat_profile_rules (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  vat_profile_id uuid not null references vat_profiles (id) on delete cascade,
  mode consumption_mode not null,
  rate numeric(5, 4) not null,                      -- 0.10, 0.055, 0.20
  share numeric(5, 4) not null default 1 check (share > 0 and share <= 1),
  label text                                        -- « part alcool », « part nourriture »
);
create index on vat_profile_rules (vat_profile_id, mode);

-- ---------- Catégories ----------
create table menu_categories (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  name text not null,
  name_en text,
  course course_kind,
  description text,
  food_cost_target numeric(5, 4),                   -- sinon objectif global (settings)
  vat_profile_id uuid references vat_profiles (id) on delete set null,
  default_station kitchen_station not null default 'chaud',
  position int not null default 0,
  visible_public boolean not null default true,
  created_at timestamptz not null default now()
);
create index on menu_categories (restaurant_id, position);

-- ---------- Articles ----------
create table menu_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  category_id uuid references menu_categories (id) on delete set null,
  kind item_kind not null default 'plat',
  name text not null,
  name_en text,
  description text,
  description_en text,
  photo_path text,
  is_homemade boolean not null default true,
  producer_note text,                               -- mise en avant du producteur
  excluded_from_set_menus boolean not null default false,  -- « Hors menus »
  dine_in_available boolean not null default true,
  takeaway_available boolean not null default true,         -- false = non proposé à emporter
  services service_kind[] not null default '{midi,soir}',
  season text[] not null default '{}',
  station kitchen_station,                          -- sinon station de la catégorie
  recipe_id uuid references recipes (id) on delete set null,
  retail_product_id uuid references retail_products (id) on delete set null,
  packaging text,                                   -- « pot de 90 g », « les 8 pièces »
  min_lead_days int,                                -- vente au poids : délai minimum (7)
  qty_step_g int,                                   -- vente au poids : pas (100 g)
  min_qty_g int,
  vat_profile_id uuid references vat_profiles (id) on delete set null,
  is_86 boolean not null default false,             -- rupture : retiré partout instantanément
  eighty_sixed_at timestamptz,
  price_to_confirm boolean not null default false,
  internal_note text,
  position int not null default 0,
  active boolean not null default true,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind <> 'vente_poids' or (min_lead_days is not null and qty_step_g is not null))
);
create index on menu_items (restaurant_id, category_id, position);
create index on menu_items (restaurant_id, kind) where active;
create trigger trg_menu_items_updated before update on menu_items for each row execute function set_updated_at();

create or replace function menu_items_86_stamp() returns trigger language plpgsql as $$
begin
  if new.is_86 is distinct from old.is_86 then
    new.eighty_sixed_at := case when new.is_86 then now() else null end;
  end if;
  return new;
end $$;
create trigger trg_menu_items_86 before update of is_86 on menu_items for each row execute function menu_items_86_stamp();

-- Tailles : unique | petite | grande | enfant
create table menu_item_sizes (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  menu_item_id uuid not null references menu_items (id) on delete cascade,
  code text not null check (code in ('unique', 'petite', 'grande', 'enfant')),
  label text not null,                              -- « petit », « grande », « portion enfant »
  portion_coef numeric(5, 3) not null default 1 check (portion_coef > 0),
  recipe_id uuid references recipes (id) on delete set null,  -- recette propre à la taille (optionnel)
  position int not null default 0,
  unique (menu_item_id, code)
);
create index on menu_item_sizes (menu_item_id);

-- Prix : une ligne par (taille × mode), historisée par période de validité
create table menu_item_prices (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  menu_item_id uuid not null references menu_items (id) on delete cascade,
  size_id uuid references menu_item_sizes (id) on delete cascade,
  mode consumption_mode not null,
  price_cents int not null check (price_cents >= 0),   -- au_kilo : prix par kg
  is_manual_override boolean not null default true,     -- false = calculé par la règle « sur place − 1 € »
  valid_from date not null default current_date,
  valid_to date,
  created_at timestamptz not null default now(),
  check (valid_to is null or valid_to > valid_from)
);
create index on menu_item_prices (menu_item_id, mode, valid_from desc);
create unique index menu_item_prices_current_uq
  on menu_item_prices (menu_item_id, coalesce(size_id, '00000000-0000-0000-0000-000000000000'::uuid), mode)
  where valid_to is null;

-- Variantes au choix (parfum des rillettes, cuisson…)
create table menu_item_options (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  menu_item_id uuid not null references menu_items (id) on delete cascade,
  group_label text not null default 'Au choix',
  label text not null,
  label_en text,
  price_delta_cents int not null default 0,
  recipe_id uuid references recipes (id) on delete set null,
  retail_product_id uuid references retail_products (id) on delete set null,
  is_86 boolean not null default false,
  position int not null default 0
);
create index on menu_item_options (menu_item_id);

-- Accompagnements affichés sous le plat
create table menu_item_sides (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  menu_item_id uuid not null references menu_items (id) on delete cascade,
  label text not null,
  label_en text,
  sub_recipe_id uuid references recipes (id) on delete set null,
  position int not null default 0
);
create index on menu_item_sides (menu_item_id);

create table menu_item_allergens (
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  menu_item_id uuid not null references menu_items (id) on delete cascade,
  allergen allergen_code not null,
  trace boolean not null default false,
  primary key (menu_item_id, allergen)
);

-- ---------- Menus à étapes ----------
create table set_menus (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  name text not null,
  name_en text,
  kind set_menu_kind not null default 'menu',
  description text,
  max_age int,                                      -- menu enfant : moins de 12 ans
  weekly_special_id uuid,                           -- FK ajoutée plus bas
  dine_in_available boolean not null default true,
  takeaway_available boolean not null default true,
  services service_kind[] not null default '{midi,soir}',
  vat_profile_id uuid references vat_profiles (id) on delete set null,
  position int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on set_menus (restaurant_id, kind);
create trigger trg_set_menus_updated before update on set_menus for each row execute function set_updated_at();

-- Variantes de prix d'un menu (Enfant : avec entrée 19 € / sans entrée 15 €)
create table set_menu_variants (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  set_menu_id uuid not null references set_menus (id) on delete cascade,
  label text not null,
  price_sur_place_cents int not null,
  price_emporter_cents int,                         -- null = non proposé à emporter
  position int not null default 0
);
create index on set_menu_variants (set_menu_id);

create table set_menu_steps (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  set_menu_id uuid not null references set_menus (id) on delete cascade,
  position int not null,
  label text not null,                              -- « Entrée », « Fromage ou dessert »
  label_en text,
  course course_kind not null,
  min_choices int not null default 1,
  max_choices int not null default 1,
  unique (set_menu_id, position)
);

-- Étapes incluses dans chaque variante (si aucune ligne : toutes les étapes)
create table set_menu_variant_steps (
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  variant_id uuid not null references set_menu_variants (id) on delete cascade,
  step_id uuid not null references set_menu_steps (id) on delete cascade,
  primary key (variant_id, step_id)
);

-- Choix possibles d'une étape : un article précis OU « au choix de la carte » (catégorie)
create table set_menu_step_choices (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  step_id uuid not null references set_menu_steps (id) on delete cascade,
  menu_item_id uuid references menu_items (id) on delete cascade,
  category_id uuid references menu_categories (id) on delete cascade,
  size_code text not null default 'unique',         -- 'enfant' pour le menu enfant, 'petite' pour une entrée…
  surcharge_cents int not null default 0,           -- dessert à la place du fromage blanc : +300
  is_default boolean not null default false,
  label_override text,                              -- « Glace Haribo » (article hors carte du menu enfant)
  position int not null default 0,
  check (num_nonnulls(menu_item_id, category_id) = 1)
);
create index on set_menu_step_choices (step_id);

-- Suppléments optionnels (café / thé / champagne gourmand), qui remplacent l'étape indiquée
create table set_menu_supplements (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  set_menu_id uuid not null references set_menus (id) on delete cascade,
  replaces_step_id uuid references set_menu_steps (id) on delete set null,
  menu_item_id uuid not null references menu_items (id) on delete cascade,
  surcharge_cents int not null,
  position int not null default 0
);
create index on set_menu_supplements (set_menu_id);

-- ---------- Suggestions du chef de la semaine ----------
create table weekly_specials (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  title text not null,
  valid_from date not null,
  valid_to date not null,
  services service_kind[] not null default '{midi}',
  exclude_public_holidays boolean not null default true,
  status text not null default 'brouillon' check (status in ('brouillon', 'publiee', 'expiree')),
  published_at timestamptz,
  duplicated_from uuid references weekly_specials (id) on delete set null,
  social_post_text text,
  notes text,
  created_by uuid references profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (valid_to >= valid_from)
);
create index on weekly_specials (restaurant_id, valid_from desc);
create trigger trg_weekly_specials_updated before update on weekly_specials for each row execute function set_updated_at();

alter table set_menus
  add constraint set_menus_weekly_special_fk foreign key (weekly_special_id) references weekly_specials (id) on delete cascade;

create table weekly_special_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  weekly_special_id uuid not null references weekly_specials (id) on delete cascade,
  menu_item_id uuid not null references menu_items (id) on delete restrict,
  course course_kind not null,
  price_sur_place_cents int not null,
  price_emporter_cents int,
  position int not null default 0
);
create index on weekly_special_items (weekly_special_id);

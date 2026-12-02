-- =====================================================================
-- 0006 Commandes (sur place / emporter), cuisine, paiements importés,
--      caisse (PosProvider), clôtures, précommandes au kilo, production
-- L'app n'encaisse pas : les paiements viennent de la caisse certifiée NF525
-- (import CSV en V1) ou de Stripe pour la vente en ligne.
-- =====================================================================

create type order_status as enum ('ouverte', 'en_cours', 'addition', 'cloturee', 'annulee');
create type order_channel as enum ('salle', 'telephone', 'en_ligne', 'uber_eats', 'deliveroo', 'autre');
create type takeaway_status as enum ('recue', 'acceptee', 'en_preparation', 'prete', 'recuperee', 'annulee');
create type kitchen_status as enum ('en_attente', 'recu', 'en_preparation', 'pret', 'servi', 'remis', 'annule');
create type payment_method as enum ('cb', 'especes', 'ticket_restaurant', 'cheque', 'cheque_vacances', 'carte_cadeau', 'virement', 'stripe', 'autre');
create type preorder_status as enum ('recue', 'confirmee', 'en_production', 'prete', 'recuperee', 'annulee');

create table orders (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  number int not null,                              -- numéro du jour (affiché en cuisine)
  business_date date not null default (now() at time zone 'Europe/Paris')::date,
  mode consumption_mode not null default 'sur_place',
  channel order_channel not null default 'salle',
  status order_status not null default 'ouverte',
  takeaway_status takeaway_status,
  service service_kind,
  table_id uuid references tables (id) on delete set null,
  reservation_id uuid references reservations (id) on delete set null,
  customer_id uuid references customers (id) on delete set null,
  server_id uuid references profiles (id) on delete set null,
  covers int,
  guest_name text,
  guest_phone text,
  guest_email text,
  pickup_at timestamptz,                            -- créneau de retrait (emporter)
  subtotal_cents int not null default 0,
  discount_cents int not null default 0,
  offered_cents int not null default 0,
  total_cents int not null default 0,
  tip_cents int not null default 0,
  vat_breakdown jsonb not null default '{}',        -- { "0.10": { ht, tva }, "0.20": { … } }
  paid_online boolean not null default false,
  stripe_checkout_session_id text,
  stripe_payment_intent_id text,
  pos_ticket_ref text,
  -- Plateformes / livraison (V2)
  platform text,
  platform_order_id text,
  delivery_address text,
  notes text,
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  ready_notified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (mode <> 'au_kilo'),
  unique (restaurant_id, business_date, number)
);
create index on orders (restaurant_id, business_date desc);
create index on orders (restaurant_id, status) where status not in ('cloturee', 'annulee');
create index on orders (restaurant_id, takeaway_status, pickup_at) where mode = 'emporter';
create index on orders (table_id) where status not in ('cloturee', 'annulee');
create index on orders (customer_id);
create trigger trg_orders_updated before update on orders for each row execute function set_updated_at();

-- Numérotation journalière
create or replace function orders_assign_number() returns trigger language plpgsql as $$
begin
  if new.number is null or new.number = 0 then
    perform pg_advisory_xact_lock(hashtext(new.restaurant_id::text || new.business_date::text));
    select coalesce(max(number), 0) + 1 into new.number
    from orders where restaurant_id = new.restaurant_id and business_date = new.business_date;
  end if;
  if new.mode = 'emporter' and new.takeaway_status is null then
    new.takeaway_status := 'recue';
  end if;
  return new;
end $$;
alter table orders alter column number set default 0;
create trigger trg_orders_number before insert on orders for each row execute function orders_assign_number();

create table order_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  order_id uuid not null references orders (id) on delete cascade,
  menu_item_id uuid references menu_items (id) on delete restrict,
  set_menu_id uuid references set_menus (id) on delete restrict,
  set_menu_variant_id uuid references set_menu_variants (id) on delete restrict,
  size_code text not null default 'unique',
  option_id uuid references menu_item_options (id) on delete set null,
  label text not null,                              -- libellé figé au moment de la commande
  quantity numeric(10, 3) not null default 1 check (quantity > 0),
  unit_price_cents int not null,                    -- prix figé (taille × mode)
  extras_cents int not null default 0,              -- suppléments de menu, variantes payantes
  discount_cents int not null default 0,
  total_cents int not null,
  course course_kind not null default 'plat',
  seat_number int,                                  -- partage de l'addition par personne
  comment text,
  cooking text,                                     -- bleu, saignant, à point…
  allergens_flagged allergen_code[] not null default '{}',
  is_child_portion boolean not null default false,
  fire_status text not null default 'en_attente' check (fire_status in ('en_attente', 'envoye', 'servi')),
  sent_at timestamptz,
  offered boolean not null default false,
  offered_reason text,
  offered_by uuid references profiles (id) on delete set null,
  vat_lines jsonb not null default '[]',            -- [{ rate, share, ht_cents, tva_cents }]
  voided_at timestamptz,
  void_reason text,
  voided_by uuid references profiles (id) on delete set null,
  stock_applied boolean not null default false,
  created_by uuid references profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (num_nonnulls(menu_item_id, set_menu_id) = 1),
  check (not offered or offered_reason is not null)
);
create index on order_items (order_id);
create index on order_items (restaurant_id, created_at desc);
create index on order_items (menu_item_id);
create index on order_items (set_menu_id);

-- Choix faits dans un menu (entrée / plat / fromage-dessert / supplément)
create table order_item_choices (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  order_item_id uuid not null references order_items (id) on delete cascade,
  step_id uuid references set_menu_steps (id) on delete set null,
  supplement_id uuid references set_menu_supplements (id) on delete set null,
  menu_item_id uuid references menu_items (id) on delete restrict,
  label text not null,
  size_code text not null default 'unique',
  option_id uuid references menu_item_options (id) on delete set null,
  course course_kind not null,
  surcharge_cents int not null default 0,
  comment text,
  cooking text,
  position int not null default 0
);
create index on order_item_choices (order_item_id);
create index on order_item_choices (menu_item_id);

-- Bons cuisine : une ligne par plat à préparer (y compris chaque choix de menu)
create table kitchen_tickets (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  order_id uuid not null references orders (id) on delete cascade,
  order_item_id uuid not null references order_items (id) on delete cascade,
  order_item_choice_id uuid references order_item_choices (id) on delete cascade,
  menu_item_id uuid references menu_items (id) on delete set null,
  label text not null,
  size_code text not null default 'unique',
  quantity numeric(10, 3) not null default 1,
  station kitchen_station not null default 'chaud',
  course course_kind not null,
  status kitchen_status not null default 'recu',
  is_takeaway boolean not null default false,
  table_label text,
  comment text,
  cooking text,
  allergens allergen_code[] not null default '{}',
  fired_at timestamptz not null default now(),
  started_at timestamptz,
  ready_at timestamptz,
  served_at timestamptz,
  target_minutes int not null default 15,           -- au-delà : retard (rouge)
  created_at timestamptz not null default now()
);
create index on kitchen_tickets (restaurant_id, status, fired_at) where status in ('recu', 'en_preparation', 'pret');
create index on kitchen_tickets (order_id);

create or replace function kitchen_tickets_status_stamp() returns trigger language plpgsql as $$
begin
  if new.status is distinct from old.status then
    case new.status
      when 'en_preparation' then new.started_at := coalesce(new.started_at, now());
      when 'pret' then new.ready_at := coalesce(new.ready_at, now());
      when 'servi' then new.served_at := coalesce(new.served_at, now());
      when 'remis' then new.served_at := coalesce(new.served_at, now());
      else null;
    end case;
  end if;
  return new;
end $$;
create trigger trg_kitchen_status before update of status on kitchen_tickets
  for each row execute function kitchen_tickets_status_stamp();

-- ---------- Caisse : imports (PosProvider) ----------
create table pos_imports (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  provider text not null default 'manual_csv',      -- manual_csv | zelty | laddition | lightspeed | sumup | innovorder
  kind text not null check (kind in ('z_caisse', 'ventes_articles', 'paiements')),
  file_path text,
  period_start date,
  period_end date,
  status text not null default 'en_cours' check (status in ('en_cours', 'termine', 'erreur')),
  rows_count int not null default 0,
  error text,
  summary jsonb not null default '{}',
  imported_by uuid references profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index on pos_imports (restaurant_id, created_at desc);

-- Ventes par article issues de la caisse (alimentent dashboard, food cost, stock théorique)
create table pos_item_sales (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  pos_import_id uuid references pos_imports (id) on delete cascade,
  business_date date not null,
  service service_kind,
  mode consumption_mode not null default 'sur_place',
  menu_item_id uuid references menu_items (id) on delete set null,
  set_menu_id uuid references set_menus (id) on delete set null,
  external_label text not null,
  external_code text,
  quantity numeric(10, 3) not null,
  revenue_ttc_cents int not null,
  vat_rate numeric(5, 4)
);
create index on pos_item_sales (restaurant_id, business_date);

create table daily_closings (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  business_date date not null,
  z_number text,
  pos_import_id uuid references pos_imports (id) on delete set null,
  revenue_ttc_cents int not null default 0,
  revenue_ht_cents int not null default 0,
  sur_place_cents int not null default 0,
  emporter_cents int not null default 0,
  kilo_cents int not null default 0,
  epicerie_cents int not null default 0,
  food_cents int not null default 0,
  drinks_cents int not null default 0,
  covers_midi int not null default 0,
  covers_soir int not null default 0,
  tickets_count int not null default 0,
  offered_cents int not null default 0,
  discounts_cents int not null default 0,
  tips_cents int not null default 0,
  vat_breakdown jsonb not null default '{}',
  payments_breakdown jsonb not null default '{}',   -- { cb: 123400, especes: 21000, … }
  reconciled boolean not null default false,
  reconciliation_diff_cents int,
  incidents text,
  closed_by uuid references profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (restaurant_id, business_date)
);

create table payments (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  order_id uuid references orders (id) on delete set null,
  daily_closing_id uuid references daily_closings (id) on delete set null,
  preorder_id uuid,                                 -- FK plus bas
  invoice_id uuid,                                  -- FK dans 0009
  method payment_method not null,
  amount_cents int not null,
  tip_cents int not null default 0,
  paid_at timestamptz not null default now(),
  source text not null default 'pos_import' check (source in ('pos_import', 'stripe', 'manuel')),
  external_ref text,
  reconciled boolean not null default false,
  created_at timestamptz not null default now()
);
create index on payments (restaurant_id, paid_at desc);
create index on payments (order_id);

-- ---------- Précommandes au kilo ----------
create table preorders (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  customer_id uuid references customers (id) on delete set null,
  guest_name text not null,
  guest_phone text,
  guest_email text,
  menu_item_id uuid not null references menu_items (id) on delete restrict,
  quantity_g int not null check (quantity_g > 0),
  price_per_kg_cents int not null,
  total_cents int not null,
  pickup_date date not null,
  pickup_slot text,                                 -- « 10:00-12:00 »
  deposit_cents int not null default 0,
  deposit_paid_at timestamptz,
  stripe_checkout_session_id text,
  status preorder_status not null default 'recue',
  channel order_channel not null default 'telephone',
  production_batch_id uuid,                         -- FK plus bas
  reminder_sent_at timestamptz,
  picked_up_at timestamptz,
  notes text,
  created_by uuid references profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on preorders (restaurant_id, pickup_date);
create index on preorders (restaurant_id, status);
create trigger trg_preorders_updated before update on preorders for each row execute function set_updated_at();

-- Contrôles : article vendu au poids, pas de 100 g, délai minimum J+7
create or replace function preorders_validate() returns trigger language plpgsql as $$
declare
  it menu_items%rowtype;
  v_today date := (now() at time zone 'Europe/Paris')::date;
begin
  select * into it from menu_items where id = new.menu_item_id;
  if it.kind <> 'vente_poids' then
    raise exception 'L''article % n''est pas vendu au poids', it.name;
  end if;
  if it.qty_step_g is not null and new.quantity_g % it.qty_step_g <> 0 then
    raise exception 'La quantité doit être un multiple de % g', it.qty_step_g;
  end if;
  if it.min_qty_g is not null and new.quantity_g < it.min_qty_g then
    raise exception 'Quantité minimum : % g', it.min_qty_g;
  end if;
  if tg_op = 'INSERT' and new.pickup_date < v_today + coalesce(it.min_lead_days, 7) then
    raise exception 'Retrait possible au plus tôt le % (délai de % jours)',
      to_char(v_today + coalesce(it.min_lead_days, 7), 'DD/MM/YYYY'), coalesce(it.min_lead_days, 7);
  end if;
  new.total_cents := round(new.quantity_g * new.price_per_kg_cents / 1000.0);
  return new;
end $$;
create trigger trg_preorders_validate before insert or update of quantity_g, menu_item_id, pickup_date on preorders
  for each row execute function preorders_validate();

-- Lots de production maison (fumage du saumon, foie gras, terrines, conserves)
create table production_batches (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  kind text not null check (kind in ('fumage_saumon', 'foie_gras', 'terrine', 'conserve', 'preparation_base', 'autre')),
  recipe_id uuid references recipes (id) on delete set null,
  menu_item_id uuid references menu_items (id) on delete set null,
  lot_number text not null,
  planned_for date,
  for_pickup_date date,                             -- production liée aux précommandes
  produced_at timestamptz,
  quantity numeric(10, 3) not null,
  unit unit_kind not null default 'kg',
  dlc date,
  status text not null default 'planifie' check (status in ('planifie', 'en_cours', 'termine', 'jete')),
  haccp_checks jsonb not null default '[]',         -- [{ step: "salage", at, temp_c, ok, by }]
  cooling_start_temp_c numeric(4, 1),
  cooling_end_temp_c numeric(4, 1),
  cooling_minutes int,
  label_printed_at timestamptz,
  produced_by uuid references profiles (id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  unique (restaurant_id, lot_number)
);
create index on production_batches (restaurant_id, planned_for);

alter table preorders
  add constraint preorders_batch_fk foreign key (production_batch_id) references production_batches (id) on delete set null;
alter table payments
  add constraint payments_preorder_fk foreign key (preorder_id) references preorders (id) on delete set null;

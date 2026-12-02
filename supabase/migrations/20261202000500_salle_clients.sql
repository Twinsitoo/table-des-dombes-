-- =====================================================================
-- 0005 Plan de salle, clients, fidélité, cartes cadeaux, réservations
-- =====================================================================

create type table_shape as enum ('rond', 'carre', 'rectangle');
create type table_state as enum ('libre', 'reservee', 'installee', 'commandee', 'servie', 'addition', 'a_debarrasser');
create type reservation_status as enum ('en_attente', 'confirmee', 'arrivee', 'installee', 'terminee', 'no_show', 'annulee');
create type reservation_source as enum ('en_ligne', 'telephone', 'sans_rdv', 'widget', 'thefork', 'autre');

create table rooms (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  name text not null,                               -- Salle, Terrasse
  is_outdoor boolean not null default false,
  width int not null default 1000,                  -- dimensions du canevas de l'éditeur
  height int not null default 700,
  seasonal boolean not null default false,          -- terrasse : ouverte selon la saison
  active boolean not null default true,
  position int not null default 0
);

create table tables (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  room_id uuid not null references rooms (id) on delete cascade,
  label text not null,                              -- « 7 », « T3 »
  shape table_shape not null default 'carre',
  seats int not null check (seats > 0),
  min_seats int not null default 1,
  x int not null default 0,
  y int not null default 0,
  width int not null default 80,
  height int not null default 80,
  rotation int not null default 0,
  merged_into uuid references tables (id) on delete set null,   -- fusion de tables
  state table_state not null default 'libre',
  state_since timestamptz not null default now(),
  bookable_online boolean not null default true,
  active boolean not null default true,
  unique (restaurant_id, label)
);
create index on tables (room_id);

create or replace function tables_state_stamp() returns trigger language plpgsql as $$
begin
  if new.state is distinct from old.state then new.state_since := now(); end if;
  return new;
end $$;
create trigger trg_tables_state before update of state on tables for each row execute function tables_state_stamp();

-- ---------- Clients ----------
create table customers (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  first_name text,
  last_name text,
  email text,
  phone text,
  company text,
  birthday date,
  important_dates jsonb not null default '[]',      -- [{ label: "Anniversaire de mariage", date: "…" }]
  allergies allergen_code[] not null default '{}',
  allergy_notes text,
  preferences text,
  internal_notes text,
  tags text[] not null default '{}',                -- habitué, vip, pro, fêtes…
  marketing_opt_in boolean not null default false,  -- consentement RGPD
  sms_opt_in boolean not null default false,
  loyalty_points int not null default 0,
  visits_count int not null default 0,
  no_show_count int not null default 0,
  total_spent_cents bigint not null default 0,
  last_visit_at timestamptz,
  first_visit_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on customers (restaurant_id, last_name);
create index on customers (restaurant_id, lower(email));
create index on customers (restaurant_id, phone);
create index on customers (restaurant_id, last_visit_at);
create trigger trg_customers_updated before update on customers for each row execute function set_updated_at();

create table loyalty_transactions (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  customer_id uuid not null references customers (id) on delete cascade,
  points int not null,                              -- signé
  reason text not null,                             -- visite, emporter, récompense, ajustement
  order_id uuid,
  created_at timestamptz not null default now()
);
create index on loyalty_transactions (customer_id, created_at desc);

create or replace function loyalty_apply() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update customers set loyalty_points = loyalty_points + new.points where id = new.customer_id;
  return new;
end $$;
create trigger trg_loyalty_apply after insert on loyalty_transactions for each row execute function loyalty_apply();

create table gift_cards (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  code text not null unique,
  kind text not null check (kind in ('montant', 'menu')),
  amount_cents int,
  balance_cents int,
  set_menu_id uuid references set_menus (id) on delete set null,
  covers int,                                       -- menu offert pour N personnes
  purchaser_customer_id uuid references customers (id) on delete set null,
  beneficiary_name text,
  message text,
  status text not null default 'active' check (status in ('active', 'utilisee', 'expiree', 'annulee')),
  issued_at timestamptz not null default now(),
  expires_on date,
  pdf_path text,
  check (kind <> 'montant' or amount_cents is not null),
  check (kind <> 'menu' or set_menu_id is not null)
);
create index on gift_cards (restaurant_id, status);

-- ---------- Réservations ----------
create table reservations (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  customer_id uuid references customers (id) on delete set null,
  starts_at timestamptz not null,
  duration_minutes int not null default 105,
  service service_kind not null,
  adults int not null check (adults >= 0),
  children int not null default 0 check (children >= 0),   -- moins de 12 ans
  party_size int generated always as (adults + children) stored,
  status reservation_status not null default 'en_attente',
  source reservation_source not null default 'telephone',
  guest_name text not null,
  guest_phone text,
  guest_email text,
  allergies allergen_code[] not null default '{}',
  allergy_notes text,
  occasion text,                                    -- anniversaire, affaires…
  notes text,
  internal_notes text,
  table_ids uuid[] not null default '{}',
  room_id uuid references rooms (id) on delete set null,
  -- Empreinte bancaire (groupes) via lien de paiement Stripe
  deposit_required boolean not null default false,
  stripe_setup_intent_id text,
  stripe_payment_link text,
  card_hold_status text check (card_hold_status in ('aucune', 'demandee', 'enregistree', 'debitee', 'liberee')),
  confirm_token uuid not null default gen_random_uuid(),   -- lien « confirmer / annuler » (rappel J-1)
  confirmed_at timestamptz,
  arrived_at timestamptz,
  seated_at timestamptz,
  finished_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text,
  reminder_sent_at timestamptz,
  created_by uuid references profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (adults + children > 0)
);
create index on reservations (restaurant_id, starts_at);
create index on reservations (restaurant_id, status, starts_at);
create index on reservations (customer_id);
create unique index on reservations (confirm_token);
create trigger trg_reservations_updated before update on reservations for each row execute function set_updated_at();

create or replace function reservations_status_stamp() returns trigger language plpgsql as $$
begin
  if new.status is distinct from old.status then
    case new.status
      when 'confirmee' then new.confirmed_at := coalesce(new.confirmed_at, now());
      when 'arrivee' then new.arrived_at := coalesce(new.arrived_at, now());
      when 'installee' then new.seated_at := coalesce(new.seated_at, now());
      when 'terminee' then new.finished_at := coalesce(new.finished_at, now());
      when 'annulee' then new.cancelled_at := coalesce(new.cancelled_at, now());
      else null;
    end case;
  end if;
  return new;
end $$;
create trigger trg_reservations_status before update of status on reservations
  for each row execute function reservations_status_stamp();

create table waitlist (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  customer_id uuid references customers (id) on delete set null,
  guest_name text not null,
  guest_phone text,
  party_size int not null check (party_size > 0),
  desired_date date not null,
  service service_kind not null,
  desired_time time,
  flexible_minutes int default 30,
  status text not null default 'en_attente' check (status in ('en_attente', 'prevenu', 'converti', 'expire', 'annule')),
  notified_at timestamptz,
  reservation_id uuid references reservations (id) on delete set null,
  notes text,
  created_at timestamptz not null default now()
);
create index on waitlist (restaurant_id, desired_date, service);

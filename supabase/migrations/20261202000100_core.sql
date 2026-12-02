-- =====================================================================
-- La Table des Dombes — 0001 Socle : établissement, profils, rôles, calendrier
-- Conventions : montants en centimes (integer), restaurant_id partout (RLS),
-- timestamptz, fuseau Europe/Paris pour les calculs de dates.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Types ----------
create type app_role as enum ('gerant', 'manager', 'serveur', 'chef', 'commis');
create type consumption_mode as enum ('sur_place', 'emporter', 'au_kilo');
create type service_kind as enum ('midi', 'soir');
create type unit_kind as enum ('g', 'kg', 'ml', 'cl', 'l', 'piece', 'portion');
create type allergen_code as enum (
  'gluten', 'crustaces', 'oeufs', 'poissons', 'arachides', 'soja', 'lait',
  'fruits_coque', 'celeri', 'moutarde', 'sesame', 'sulfites', 'lupin', 'mollusques'
);
create type kitchen_station as enum ('chaud', 'froid', 'patisserie', 'bar');

-- ---------- Utilitaires ----------
create or replace function set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------- Établissement ----------
create table restaurants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  legal_name text,
  siret text,
  vat_number text,
  address text,
  postal_code text,
  city text,
  phone text,
  email text,
  website text,
  logo_path text,
  iban text,
  legal_mentions text,
  timezone text not null default 'Europe/Paris',
  -- Paramètres métier (objectifs, règles de prix, précommandes, no-show, caisse…)
  settings jsonb not null default jsonb_build_object(
    'food_cost_target', 0.30,
    'wine_coefficient', 3.0,
    'labor_cost_target', 0.35,
    'monthly_revenue_target_cents', 0,
    'takeaway_price_rule', jsonb_build_object('type', 'minus_cents', 'value', 100),
    'preorder_min_lead_days', 7,
    'preorder_deposit', jsonb_build_object('type', 'percent', 'value', 0.30),
    'no_show_policy', jsonb_build_object('enabled', false, 'min_party_size', 8, 'fee_per_person_cents', 2000, 'cancel_hours', 24),
    'pos_provider', 'manual_csv',
    'default_table_duration_minutes', 105
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_restaurants_updated before update on restaurants for each row execute function set_updated_at();

-- ---------- Profils (1 ligne par utilisateur Supabase Auth) ----------
create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  full_name text not null,
  role app_role not null default 'serveur',
  phone text,
  employee_id uuid,               -- lien vers employees (FK ajoutée dans 0007)
  pin_hash text,                  -- code PIN tablette (crypt/bcrypt)
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on profiles (restaurant_id);
create trigger trg_profiles_updated before update on profiles for each row execute function set_updated_at();

-- ---------- Fonctions d'autorisation (utilisées par les policies RLS) ----------
create or replace function current_restaurant_id() returns uuid
language sql stable security definer set search_path = public as $$
  select restaurant_id from profiles where id = auth.uid() and active
$$;

create or replace function current_app_role() returns app_role
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid() and active
$$;

create or replace function has_role(variadic roles app_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = any (roles) from profiles where id = auth.uid() and active), false)
$$;

-- Vérification du code PIN (badgeuse / tablette)
create or replace function verify_pin(p_profile uuid, p_pin text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select coalesce((select pin_hash = crypt(p_pin, pin_hash) from profiles where id = p_profile and active), false)
$$;

create or replace function set_pin(p_profile uuid, p_pin text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not (has_role('gerant') or auth.uid() = p_profile) then
    raise exception 'Non autorisé';
  end if;
  if p_pin !~ '^[0-9]{4,6}$' then
    raise exception 'Le code PIN doit contenir 4 à 6 chiffres';
  end if;
  update profiles set pin_hash = crypt(p_pin, gen_salt('bf')) where id = p_profile;
end $$;

-- ---------- Calendrier : services, fermetures, jours fériés ----------
create table service_periods (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  service service_kind not null,
  weekday smallint not null check (weekday between 1 and 7),  -- 1 = lundi (ISO)
  opens_at time not null,
  closes_at time not null,
  last_seating_at time not null,
  slot_interval_minutes int not null default 15,
  max_covers_per_slot int not null default 20,
  capacity_covers int not null default 45,                    -- couverts simultanés (découle du plan de salle)
  takeaway_enabled boolean not null default true,
  active boolean not null default true,
  unique (restaurant_id, service, weekday)
);

create table closures (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  starts_on date not null,
  ends_on date not null,
  services service_kind[] not null default '{midi,soir}',
  reason text,                                                 -- congés annuels, fermeture exceptionnelle…
  check (ends_on >= starts_on)
);
create index on closures (restaurant_id, starts_on, ends_on);

create table public_holidays (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  day date not null,
  label text not null,
  restaurant_open boolean not null default true,
  unique (restaurant_id, day)
);

create or replace function is_public_holiday(p_restaurant uuid, p_day date) returns boolean
language sql stable as $$
  select exists (select 1 from public_holidays where restaurant_id = p_restaurant and day = p_day)
$$;

create or replace function is_closed(p_restaurant uuid, p_day date, p_service service_kind) returns boolean
language sql stable as $$
  select exists (
    select 1 from closures
    where restaurant_id = p_restaurant and p_day between starts_on and ends_on and p_service = any (services)
  ) or exists (
    select 1 from public_holidays where restaurant_id = p_restaurant and day = p_day and not restaurant_open
  ) or not exists (
    select 1 from service_periods
    where restaurant_id = p_restaurant and service = p_service and active
      and weekday = extract(isodow from p_day)
  )
$$;

/** Service correspondant à un instant (heure locale), null si hors service. */
create or replace function service_at(p_restaurant uuid, p_at timestamptz) returns service_kind
language sql stable as $$
  select sp.service from service_periods sp
  join restaurants r on r.id = sp.restaurant_id
  where sp.restaurant_id = p_restaurant and sp.active
    and sp.weekday = extract(isodow from (p_at at time zone r.timezone))
    and (p_at at time zone r.timezone)::time between sp.opens_at and sp.closes_at
  limit 1
$$;

-- Conversion d'unités (masse, volume) ; null si incompatible
create or replace function unit_factor(p_from unit_kind, p_to unit_kind) returns numeric
language sql immutable as $$
  select case
    when p_from = p_to then 1
    when p_from = 'g' and p_to = 'kg' then 0.001
    when p_from = 'kg' and p_to = 'g' then 1000
    when p_from = 'ml' and p_to = 'l' then 0.001
    when p_from = 'cl' and p_to = 'l' then 0.01
    when p_from = 'l' and p_to = 'ml' then 1000
    when p_from = 'l' and p_to = 'cl' then 100
    when p_from = 'ml' and p_to = 'cl' then 0.1
    when p_from = 'cl' and p_to = 'ml' then 10
    -- approximation densité 1 (crème, lait, bouillons) : à affiner par ingrédient si besoin
    when p_from = 'ml' and p_to = 'kg' then 0.001
    when p_from = 'cl' and p_to = 'kg' then 0.01
    when p_from = 'l' and p_to = 'kg' then 1
    when p_from = 'g' and p_to = 'l' then 0.001
    when p_from = 'kg' and p_to = 'l' then 1
    else null
  end
$$;

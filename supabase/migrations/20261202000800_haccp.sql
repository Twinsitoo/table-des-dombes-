-- =====================================================================
-- 0008 Hygiène et HACCP : températures, nettoyage, traçabilité, non-conformités
-- =====================================================================

create table haccp_equipment (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  name text not null,                               -- Chambre froide positive, Frigo poisson…
  kind text not null check (kind in ('chambre_froide_positive', 'chambre_froide_negative', 'frigo', 'congelateur', 'vitrine', 'cellule_refroidissement', 'friteuse', 'autre')),
  min_temp_c numeric(4, 1),
  max_temp_c numeric(4, 1),
  checks_per_day smallint not null default 2,       -- matin / soir
  location text,
  active boolean not null default true
);

create table haccp_temperature_logs (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  equipment_id uuid not null references haccp_equipment (id) on delete cascade,
  moment text not null check (moment in ('matin', 'soir', 'ponctuel')),
  temperature_c numeric(4, 1) not null,
  is_compliant boolean not null,
  corrective_action text,
  recorded_by uuid references profiles (id) on delete set null,
  recorded_at timestamptz not null default now()
);
create index on haccp_temperature_logs (restaurant_id, recorded_at desc);
create index on haccp_temperature_logs (equipment_id, recorded_at desc);

create or replace function haccp_temp_compliance() returns trigger language plpgsql as $$
declare eq haccp_equipment%rowtype;
begin
  select * into eq from haccp_equipment where id = new.equipment_id;
  new.is_compliant := (eq.min_temp_c is null or new.temperature_c >= eq.min_temp_c)
                  and (eq.max_temp_c is null or new.temperature_c <= eq.max_temp_c);
  return new;
end $$;
create trigger trg_haccp_temp before insert or update of temperature_c on haccp_temperature_logs
  for each row execute function haccp_temp_compliance();

-- Plan de nettoyage : tâches et validations horodatées
create table haccp_cleaning_tasks (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  name text not null,
  area text not null,                               -- cuisine, plonge, salle, chambre froide…
  frequency text not null check (frequency in ('apres_service', 'quotidien', 'hebdomadaire', 'mensuel')),
  assigned_position text,                           -- poste responsable
  product text,                                     -- produit / dosage
  method text,
  weekday smallint,                                 -- pour l'hebdomadaire
  active boolean not null default true
);

create table haccp_cleaning_logs (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  task_id uuid not null references haccp_cleaning_tasks (id) on delete cascade,
  done_at timestamptz not null default now(),
  done_by uuid references profiles (id) on delete set null,
  note text
);
create index on haccp_cleaning_logs (restaurant_id, done_at desc);

-- Huiles de friture
create table haccp_oil_logs (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  equipment_id uuid references haccp_equipment (id) on delete set null,
  polar_compounds_pct numeric(4, 1),                -- seuil réglementaire 25 %
  action text not null check (action in ('controle', 'filtrage', 'changement')),
  recorded_by uuid references profiles (id) on delete set null,
  recorded_at timestamptz not null default now()
);

-- Étiquettes de production / traçabilité des préparations
create table haccp_labels (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  production_batch_id uuid references production_batches (id) on delete set null,
  recipe_id uuid references recipes (id) on delete set null,
  product_name text not null,
  lot_number text,
  produced_at timestamptz not null default now(),
  dlc date not null,
  opened_at timestamptz,
  storage text,
  allergens allergen_code[] not null default '{}',
  printed_by uuid references profiles (id) on delete set null,
  printed_at timestamptz not null default now()
);
create index on haccp_labels (restaurant_id, dlc);

create table haccp_nonconformities (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  occurred_at timestamptz not null default now(),
  category text not null check (category in ('temperature', 'reception', 'nettoyage', 'dlc', 'nuisibles', 'production', 'allergene', 'autre')),
  description text not null,
  severity text not null default 'mineure' check (severity in ('mineure', 'majeure', 'critique')),
  corrective_action text,
  preventive_action text,
  status text not null default 'ouverte' check (status in ('ouverte', 'en_cours', 'cloturee')),
  related_table text,
  related_id uuid,
  photo_path text,
  reported_by uuid references profiles (id) on delete set null,
  closed_by uuid references profiles (id) on delete set null,
  closed_at timestamptz
);
create index on haccp_nonconformities (restaurant_id, status, occurred_at desc);

-- Relevé hors norme → non-conformité automatique
create or replace function haccp_temp_nonconformity() returns trigger
language plpgsql security definer set search_path = public as $$
declare eq_name text;
begin
  if not new.is_compliant then
    select name into eq_name from haccp_equipment where id = new.equipment_id;
    insert into haccp_nonconformities (restaurant_id, occurred_at, category, description, severity, related_table, related_id, reported_by, corrective_action)
    values (new.restaurant_id, new.recorded_at, 'temperature',
            format('%s : %s °C relevés (%s)', eq_name, new.temperature_c, new.moment),
            'majeure', 'haccp_temperature_logs', new.id, new.recorded_by, new.corrective_action);
  end if;
  return new;
end $$;
create trigger trg_haccp_temp_nc after insert on haccp_temperature_logs
  for each row execute function haccp_temp_nonconformity();

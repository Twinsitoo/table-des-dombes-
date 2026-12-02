-- =====================================================================
-- 0007 Personnel, planning, badgeuse, absences, pourboires
-- Les données sensibles (taux horaire, documents) sont dans employee_contracts
-- (gérant uniquement), le reste est lisible par les managers.
-- =====================================================================

create type employee_position as enum (
  'gerant', 'chef', 'second', 'cuisinier', 'patissier', 'commis', 'plongeur',
  'maitre_hotel', 'serveur', 'barman', 'apprenti', 'extra'
);
create type contract_type as enum ('cdi', 'cdd', 'extra', 'apprentissage', 'stage', 'saisonnier');
create type absence_type as enum ('conges_payes', 'repos', 'maladie', 'accident_travail', 'formation', 'sans_solde', 'autre');

create table employees (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  first_name text not null,
  last_name text not null,
  position employee_position not null,
  department text not null default 'salle' check (department in ('salle', 'cuisine', 'direction')),
  email text,
  phone text,
  color text,                                       -- couleur dans le planning
  weekly_hours numeric(5, 2) not null default 39,
  hired_on date,
  left_on date,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on employees (restaurant_id, active);
create trigger trg_employees_updated before update on employees for each row execute function set_updated_at();

alter table profiles
  add constraint profiles_employee_fk foreign key (employee_id) references employees (id) on delete set null;

create table employee_contracts (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  employee_id uuid not null references employees (id) on delete cascade,
  contract contract_type not null,
  hourly_rate_cents int not null,                   -- brut
  employer_charges_rate numeric(5, 4) not null default 0.42,
  starts_on date not null,
  ends_on date,
  convention text not null default 'HCR (IDCC 1979)',
  level text,                                       -- niveau / échelon
  social_security_number text,
  address text,
  iban text,
  -- Documents (Storage) : contrat, attestation hygiène, titre de séjour…
  documents jsonb not null default '[]',            -- [{ kind, path, expires_on }]
  created_at timestamptz not null default now()
);
create index on employee_contracts (employee_id);

create table shifts (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  employee_id uuid not null references employees (id) on delete cascade,
  day date not null,
  service service_kind,                             -- coupure : un shift midi + un shift soir
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  break_minutes int not null default 0,
  role_label text,                                  -- poste tenu ce jour-là
  status text not null default 'brouillon' check (status in ('brouillon', 'publie')),
  published_at timestamptz,
  swap_requested_by uuid references employees (id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index on shifts (restaurant_id, day);
create index on shifts (employee_id, day);

create table time_entries (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  employee_id uuid not null references employees (id) on delete cascade,
  shift_id uuid references shifts (id) on delete set null,
  clock_in timestamptz not null,
  clock_out timestamptz,
  break_minutes int not null default 0,
  source text not null default 'tablette' check (source in ('tablette', 'manuel', 'correction')),
  corrected_by uuid references profiles (id) on delete set null,
  note text,
  created_at timestamptz not null default now(),
  check (clock_out is null or clock_out > clock_in)
);
create index on time_entries (employee_id, clock_in desc);
create index on time_entries (restaurant_id, clock_in desc);

create table absences (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  employee_id uuid not null references employees (id) on delete cascade,
  type absence_type not null,
  starts_on date not null,
  ends_on date not null,
  half_day boolean not null default false,
  status text not null default 'demandee' check (status in ('demandee', 'validee', 'refusee')),
  document_path text,
  validated_by uuid references profiles (id) on delete set null,
  note text,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create index on absences (restaurant_id, starts_on);

create table tip_distributions (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  period_start date not null,
  period_end date not null,
  total_cents int not null,
  method text not null default 'heures' check (method in ('heures', 'egal', 'points')),
  allocations jsonb not null default '[]',          -- [{ employee_id, hours, points, amount_cents }]
  validated_at timestamptz,
  validated_by uuid references profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

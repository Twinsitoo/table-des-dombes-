-- =====================================================================
-- 0009 Avis, événements et devis (V2), facturation, factures fournisseurs
-- =====================================================================

create table reviews (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  platform text not null check (platform in ('google', 'tripadvisor', 'thefork', 'facebook', 'interne')),
  external_id text,
  author_name text,
  rating numeric(2, 1) not null check (rating between 0 and 5),
  title text,
  content text,
  language text default 'fr',
  published_at timestamptz not null,
  customer_id uuid references customers (id) on delete set null,
  ai_suggested_reply text,
  reply text,
  replied_at timestamptz,
  replied_by uuid references profiles (id) on delete set null,
  sentiment text check (sentiment in ('positif', 'neutre', 'negatif')),
  topics text[] not null default '{}',
  flagged boolean not null default false,
  created_at timestamptz not null default now(),
  unique (restaurant_id, platform, external_id)
);
create index on reviews (restaurant_id, published_at desc);

-- ---------- Événements et privatisations (V2) ----------
create type event_status as enum ('demande', 'devis_envoye', 'accepte', 'acompte_paye', 'realise', 'facture', 'annule');

create table events (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  customer_id uuid references customers (id) on delete set null,
  contact_name text not null,
  contact_email text,
  contact_phone text,
  company text,
  event_type text not null,                         -- groupe, repas d'affaires, anniversaire, mariage…
  event_date date not null,
  service service_kind,
  guests int not null,
  budget_cents int,
  privatization boolean not null default false,
  room_id uuid references rooms (id) on delete set null,
  status event_status not null default 'demande',
  message text,
  internal_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on events (restaurant_id, event_date);
create trigger trg_events_updated before update on events for each row execute function set_updated_at();

create table quotes (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  event_id uuid not null references events (id) on delete cascade,
  number text,
  version int not null default 1,
  lines jsonb not null default '[]',                -- [{ label, set_menu_id, qty, unit_price_cents, vat_rate }]
  drinks_package text,
  total_ht_cents int not null default 0,
  total_ttc_cents int not null default 0,
  deposit_cents int not null default 0,
  deposit_paid_at timestamptz,
  cancellation_terms text,
  valid_until date,
  pdf_path text,
  sent_at timestamptz,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);
create index on quotes (event_id);

-- ---------- Facturation ----------
create type invoice_status as enum ('brouillon', 'envoyee', 'payee', 'en_retard', 'annulee');

-- Numérotation continue, sans trou, attribuée à l'émission (obligation légale)
create table invoice_sequences (
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  year int not null,
  prefix text not null default 'F',
  last_number int not null default 0,
  primary key (restaurant_id, year, prefix)
);

create table invoices (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  number text,                                      -- F2026-00001 (attribué à l'envoi)
  kind text not null default 'facture' check (kind in ('facture', 'avoir', 'acompte')),
  status invoice_status not null default 'brouillon',
  customer_id uuid references customers (id) on delete set null,
  event_id uuid references events (id) on delete set null,
  order_id uuid references orders (id) on delete set null,
  credited_invoice_id uuid references invoices (id) on delete set null,
  bill_to_name text not null,
  bill_to_company text,
  bill_to_address text,
  bill_to_vat_number text,
  bill_to_siret text,
  issue_date date,
  service_date date,
  due_date date,
  total_ht_cents int not null default 0,
  total_vat_cents int not null default 0,
  total_ttc_cents int not null default 0,
  vat_breakdown jsonb not null default '{}',
  payment_terms text default 'Paiement à réception',
  late_penalty_text text default 'Pénalités de retard : 3 fois le taux d''intérêt légal. Indemnité forfaitaire pour frais de recouvrement : 40 €.',
  notes text,
  pdf_path text,
  sent_at timestamptz,
  paid_at timestamptz,
  reminders jsonb not null default '[]',            -- relances J+7, J+15, J+30
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (restaurant_id, number)
);
create index on invoices (restaurant_id, status, due_date);
create trigger trg_invoices_updated before update on invoices for each row execute function set_updated_at();

create table invoice_lines (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  invoice_id uuid not null references invoices (id) on delete cascade,
  label text not null,
  quantity numeric(10, 3) not null default 1,
  unit_price_ht_cents int not null,
  vat_rate numeric(5, 4) not null,
  total_ht_cents int not null,
  position int not null default 0
);
create index on invoice_lines (invoice_id);

create or replace function next_invoice_number(p_restaurant uuid, p_prefix text default 'F') returns text
language plpgsql security definer set search_path = public as $$
declare
  v_year int := extract(year from (now() at time zone 'Europe/Paris'));
  v_n int;
begin
  insert into invoice_sequences (restaurant_id, year, prefix, last_number)
  values (p_restaurant, v_year, p_prefix, 1)
  on conflict (restaurant_id, year, prefix)
  do update set last_number = invoice_sequences.last_number + 1
  returning last_number into v_n;
  return format('%s%s-%s', p_prefix, v_year, lpad(v_n::text, 5, '0'));
end $$;

-- Numéro attribué au passage brouillon → envoyée ; facture émise non modifiable
create or replace function invoices_issue() returns trigger language plpgsql as $$
begin
  if old.status = 'brouillon' and new.status <> 'brouillon' and new.number is null then
    new.number := next_invoice_number(new.restaurant_id, case new.kind when 'avoir' then 'AV' else 'F' end);
    new.issue_date := coalesce(new.issue_date, (now() at time zone 'Europe/Paris')::date);
  end if;
  if old.status <> 'brouillon' and (
       new.total_ttc_cents <> old.total_ttc_cents or new.bill_to_name <> old.bill_to_name or new.number is distinct from old.number
     ) then
    raise exception 'Une facture émise ne peut pas être modifiée : établissez un avoir';
  end if;
  if new.status = 'payee' and old.status <> 'payee' then
    new.paid_at := coalesce(new.paid_at, now());
  end if;
  return new;
end $$;
create trigger trg_invoices_issue before update on invoices for each row execute function invoices_issue();

alter table payments
  add constraint payments_invoice_fk foreign key (invoice_id) references invoices (id) on delete set null;

-- Factures fournisseurs (photo + lecture IA)
create table supplier_invoices (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  supplier_id uuid references suppliers (id) on delete set null,
  goods_receipt_id uuid references goods_receipts (id) on delete set null,
  number text,
  issue_date date,
  due_date date,
  total_ht_cents int,
  total_vat_cents int,
  total_ttc_cents int,
  file_path text,
  ai_status text not null default 'a_lire' check (ai_status in ('a_lire', 'en_cours', 'lue', 'validee', 'erreur')),
  ai_extraction jsonb,                              -- lignes extraites : [{ label, ingredient_id, qty, unit, unit_price_cents }]
  paid_at timestamptz,
  accounting_exported_at timestamptz,
  created_at timestamptz not null default now()
);
create index on supplier_invoices (restaurant_id, issue_date desc);

-- =====================================================================
-- 0010 Automatisations (webhooks n8n), journal, fil d'activité temps réel
-- =====================================================================

create table automations (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  key text not null,                                -- ex. reservation.created
  name text not null,
  description text,
  trigger_label text not null,                      -- « Nouvelle réservation »
  trigger_type text not null default 'event' check (trigger_type in ('event', 'schedule', 'manual')),
  schedule_cron text,                               -- tâches planifiées (cron Vercel / n8n)
  webhook_env text not null,                        -- nom de la variable d'environnement de l'URL n8n
  enabled boolean not null default false,
  last_run_at timestamptz,
  last_status text check (last_status in ('success', 'error', 'skipped')),
  runs_count int not null default 0,
  errors_count int not null default 0,
  created_at timestamptz not null default now(),
  unique (restaurant_id, key)
);

create table automation_logs (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  automation_id uuid references automations (id) on delete cascade,
  key text not null,
  direction text not null default 'out' check (direction in ('out', 'in')),  -- appel vers n8n / retour de n8n
  status text not null check (status in ('success', 'error', 'skipped')),
  http_status int,
  duration_ms int,
  payload jsonb,
  response jsonb,
  error text,
  created_at timestamptz not null default now()
);
create index on automation_logs (restaurant_id, created_at desc);
create index on automation_logs (automation_id, created_at desc);

create or replace function automation_logs_rollup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.direction = 'out' and new.automation_id is not null then
    update automations
      set last_run_at = new.created_at,
          last_status = new.status,
          runs_count = runs_count + case when new.status <> 'skipped' then 1 else 0 end,
          errors_count = errors_count + case when new.status = 'error' then 1 else 0 end
      where id = new.automation_id;
  end if;
  return new;
end $$;
create trigger trg_automation_logs_rollup after insert on automation_logs
  for each row execute function automation_logs_rollup();

-- ---------- Fil d'activité (Supabase Realtime) ----------
create table activity_feed (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants (id) on delete cascade,
  type text not null,                               -- reservation, encaissement, precommande, emporter, avis, stock, haccp…
  severity text not null default 'info' check (severity in ('info', 'success', 'warning', 'alert')),
  message text not null,
  link text,                                        -- route interne
  payload jsonb not null default '{}',
  actor_id uuid references profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index on activity_feed (restaurant_id, created_at desc);

create or replace function log_activity(
  p_restaurant uuid, p_type text, p_message text, p_link text default null,
  p_payload jsonb default '{}', p_severity text default 'info'
) returns void language sql security definer set search_path = public as $$
  insert into activity_feed (restaurant_id, type, message, link, payload, severity, actor_id)
  values (p_restaurant, p_type, p_message, p_link, p_payload, p_severity, auth.uid());
$$;

-- Événements métier → fil d'activité
create or replace function activity_on_reservation() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform log_activity(new.restaurant_id, 'reservation',
    format('Nouvelle réservation : %s pers. %s %s', new.party_size,
      to_char(new.starts_at at time zone 'Europe/Paris', 'DD/MM'),
      to_char(new.starts_at at time zone 'Europe/Paris', 'HH24"h"MI')),
    '/reservations', jsonb_build_object('reservation_id', new.id), 'info');
  return new;
end $$;
create trigger trg_activity_reservation after insert on reservations
  for each row execute function activity_on_reservation();

create or replace function activity_on_preorder() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  select name into v_name from menu_items where id = new.menu_item_id;
  perform log_activity(new.restaurant_id, 'precommande',
    format('Précommande : %s kg de %s pour le %s',
      replace(to_char(new.quantity_g / 1000.0, 'FM990.0'), '.', ','), lower(v_name), to_char(new.pickup_date, 'DD/MM')),
    '/emporter/precommandes', jsonb_build_object('preorder_id', new.id), 'success');
  return new;
end $$;
create trigger trg_activity_preorder after insert on preorders
  for each row execute function activity_on_preorder();

create or replace function activity_on_order() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_table text;
begin
  if tg_op = 'INSERT' and new.mode = 'emporter' then
    perform log_activity(new.restaurant_id, 'emporter',
      format('Commande à emporter n° %s%s', new.number,
        coalesce(' — retrait ' || to_char(new.pickup_at at time zone 'Europe/Paris', 'HH24"h"MI'), '')),
      '/emporter', jsonb_build_object('order_id', new.id), 'info');
  elsif tg_op = 'UPDATE' and new.status = 'cloturee' and old.status <> 'cloturee' then
    select label into v_table from tables where id = new.table_id;
    perform log_activity(new.restaurant_id, 'encaissement',
      format('%s encaissée — %s €',
        coalesce('Table ' || v_table, 'Commande n° ' || new.number),
        replace(to_char(new.total_cents / 100.0, 'FM999990.00'), '.', ',')),
      '/salle', jsonb_build_object('order_id', new.id, 'total_cents', new.total_cents), 'success');
  end if;
  return new;
end $$;
create trigger trg_activity_order after insert or update of status on orders
  for each row execute function activity_on_order();

create or replace function activity_on_review() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform log_activity(new.restaurant_id, 'avis',
    format('Nouvel avis %s : %s/5%s', initcap(new.platform), new.rating, coalesce(' — ' || new.author_name, '')),
    '/clients/avis', jsonb_build_object('review_id', new.id),
    case when new.rating <= 3 then 'alert' else 'info' end);
  return new;
end $$;
create trigger trg_activity_review after insert on reviews
  for each row execute function activity_on_review();

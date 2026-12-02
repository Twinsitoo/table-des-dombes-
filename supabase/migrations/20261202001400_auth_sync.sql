-- =====================================================================
-- 0014 Synchronisation du rôle et du restaurant dans le JWT (app_metadata)
-- Le middleware Next.js contrôle l'accès aux modules sans requête SQL.
-- La RLS reste la vraie barrière : elle lit la table profiles.
-- =====================================================================

create or replace function profiles_sync_app_metadata() returns trigger
language plpgsql security definer set search_path = public, auth as $$
begin
  update auth.users
    set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
      || jsonb_build_object('role', new.role, 'restaurant_id', new.restaurant_id, 'active', new.active)
    where id = new.id;
  return new;
end $$;

do $$
begin
  -- raw_app_meta_data n'existe que sur un vrai Supabase (ignoré en validation locale)
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'auth' and table_name = 'users' and column_name = 'raw_app_meta_data'
  ) then
    create trigger trg_profiles_sync_app_metadata
      after insert or update of role, restaurant_id, active on profiles
      for each row execute function profiles_sync_app_metadata();
  end if;
end $$;

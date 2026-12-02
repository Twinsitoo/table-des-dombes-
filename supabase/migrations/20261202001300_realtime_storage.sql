-- =====================================================================
-- 0013 Realtime (KDS, salle, fil d'activité, ruptures) et Storage
-- =====================================================================

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      orders, order_items, kitchen_tickets, tables, reservations, activity_feed, menu_items, preorders;
  end if;
end $$;

-- Mises à jour complètes dans les événements Realtime (anciens statuts)
alter table kitchen_tickets replica identity full;
alter table tables replica identity full;
alter table orders replica identity full;

-- Buckets : photos des plats (public), documents internes (privé)
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public) values
      ('menu-photos', 'menu-photos', true),
      ('documents', 'documents', false),
      ('delivery-notes', 'delivery-notes', false),
      ('invoices', 'invoices', false)
    on conflict (id) do nothing;

    -- Photos de la carte : lecture publique, écriture gérant / chef
    execute $p$
      create policy menu_photos_write on storage.objects for all to authenticated
      using (bucket_id = 'menu-photos' and public.has_role('gerant', 'chef'))
      with check (bucket_id = 'menu-photos' and public.has_role('gerant', 'chef'))
    $p$;
    -- Documents : chemin préfixé par l'id du restaurant
    execute $p$
      create policy documents_rw on storage.objects for all to authenticated
      using (bucket_id in ('documents', 'delivery-notes', 'invoices')
             and (storage.foldername(name))[1] = public.current_restaurant_id()::text)
      with check (bucket_id in ('documents', 'delivery-notes', 'invoices')
             and (storage.foldername(name))[1] = public.current_restaurant_id()::text)
    $p$;
  end if;
end $$;

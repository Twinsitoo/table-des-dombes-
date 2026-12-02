-- Généré par scripts/generate-seed.ts — ne pas modifier à la main

insert into restaurants (id, name, legal_name, siret, vat_number, address, postal_code, city, phone, email, website, legal_mentions) values
  ('00000000-0000-4000-a000-000000000001', 'La Table des Dombes', null, null, null, null, null, 'Dombes (Ain)', null, null, null, 'Champs à compléter par le gérant (SIRET, TVA intracommunautaire, adresse, IBAN).');

insert into service_periods (id, restaurant_id, service, weekday, opens_at, closes_at, last_seating_at, slot_interval_minutes, max_covers_per_slot, capacity_covers, takeaway_enabled, active) values
  ('754e414c-f0ba-4102-ae30-bf80af310a7a', '00000000-0000-4000-a000-000000000001', 'midi', 2, '12:00', '14:30', '13:45', 15, 20, 65, true, true),
  ('1fc854ea-4600-465c-af36-25e4305015cc', '00000000-0000-4000-a000-000000000001', 'midi', 3, '12:00', '14:30', '13:45', 15, 20, 65, true, true),
  ('8acef38d-ebd3-4a6e-a2cc-d28398308cd9', '00000000-0000-4000-a000-000000000001', 'midi', 4, '12:00', '14:30', '13:45', 15, 20, 65, true, true),
  ('77af3c74-1c43-48d7-a721-f5fc2e749a6b', '00000000-0000-4000-a000-000000000001', 'midi', 5, '12:00', '14:30', '13:45', 15, 20, 65, true, true),
  ('93337ede-ae5a-4b09-a0f8-a25f003ee486', '00000000-0000-4000-a000-000000000001', 'midi', 6, '12:00', '14:30', '13:45', 15, 20, 65, true, true),
  ('9ee1a35f-40a4-4521-aa41-08e4dcc1d3c1', '00000000-0000-4000-a000-000000000001', 'midi', 7, '12:00', '14:30', '13:45', 15, 20, 65, true, true),
  ('4acab4ab-e56b-4491-aeb4-5ef6151184a7', '00000000-0000-4000-a000-000000000001', 'soir', 4, '19:00', '22:30', '21:15', 15, 20, 45, true, true),
  ('dcf2e199-8d5e-4187-a428-ab1421ced469', '00000000-0000-4000-a000-000000000001', 'soir', 5, '19:00', '22:30', '21:15', 15, 20, 45, true, true),
  ('ba891176-777e-4210-a966-25cc5bcba4e8', '00000000-0000-4000-a000-000000000001', 'soir', 6, '19:00', '22:30', '21:15', 15, 20, 45, true, true);

insert into public_holidays (id, restaurant_id, day, label, restaurant_open) values
  ('8c70de73-eddd-496e-ab1c-dc4338959f30', '00000000-0000-4000-a000-000000000001', '2026-01-01', 'Jour de l''an', true),
  ('acc9dedf-7b70-4510-af38-7c82323aa862', '00000000-0000-4000-a000-000000000001', '2026-04-06', 'Lundi de Pâques', true),
  ('9c7c09cd-febc-45ba-a92f-2e57fcc7a74f', '00000000-0000-4000-a000-000000000001', '2026-05-01', 'Fête du Travail', true),
  ('0714e829-a4a2-418f-a70a-9ecd533ff1eb', '00000000-0000-4000-a000-000000000001', '2026-05-08', 'Victoire 1945', true),
  ('0ae430e6-ec39-45f2-a61e-011a02c5bca5', '00000000-0000-4000-a000-000000000001', '2026-05-14', 'Ascension', true),
  ('78800fe4-b317-47ef-a62b-81f9c7ed91de', '00000000-0000-4000-a000-000000000001', '2026-05-25', 'Lundi de Pentecôte', true),
  ('f0a09d41-1d3c-4547-afb6-b6c19aa71317', '00000000-0000-4000-a000-000000000001', '2026-07-14', 'Fête nationale', true),
  ('2fbeb141-c8c3-4248-aa38-584eacde5eaa', '00000000-0000-4000-a000-000000000001', '2026-08-15', 'Assomption', true),
  ('0f733677-1c22-4406-aade-06ef23cc34bd', '00000000-0000-4000-a000-000000000001', '2026-11-01', 'Toussaint', true),
  ('be08784a-5854-47e1-ac8a-05c8a717227f', '00000000-0000-4000-a000-000000000001', '2026-11-11', 'Armistice 1918', true),
  ('3f524888-be6a-432a-a31a-4f0858fdc020', '00000000-0000-4000-a000-000000000001', '2026-12-25', 'Noël', true),
  ('48102489-d054-47cd-afd6-341e08fd41d3', '00000000-0000-4000-a000-000000000001', '2027-01-01', 'Jour de l''an', true),
  ('27b53e48-5ed4-45fb-a39f-97a719dfc0aa', '00000000-0000-4000-a000-000000000001', '2027-03-29', 'Lundi de Pâques', true),
  ('47172a11-6c31-4e82-a568-cd95b5b06685', '00000000-0000-4000-a000-000000000001', '2027-05-01', 'Fête du Travail', true),
  ('e8286417-0bb1-4f12-a909-5abfe63be990', '00000000-0000-4000-a000-000000000001', '2027-05-06', 'Ascension', true),
  ('b45ca200-d468-40e2-a768-443e5e2ce58f', '00000000-0000-4000-a000-000000000001', '2027-05-08', 'Victoire 1945', true),
  ('cd866eb4-6ebc-4bee-a3b0-a3729d5e16e7', '00000000-0000-4000-a000-000000000001', '2027-05-17', 'Lundi de Pentecôte', true),
  ('ce9ca4f6-5cc8-4ec3-ad2c-024dffe1ba33', '00000000-0000-4000-a000-000000000001', '2027-07-14', 'Fête nationale', true),
  ('2fdbf0a3-8bec-4eb6-ac75-8fca2513b636', '00000000-0000-4000-a000-000000000001', '2027-08-15', 'Assomption', true),
  ('bff42d7d-f966-4639-ab6f-b24b125cc295', '00000000-0000-4000-a000-000000000001', '2027-11-01', 'Toussaint', true),
  ('9961a0b1-dfdb-4ea6-af8c-f34814c32e2f', '00000000-0000-4000-a000-000000000001', '2027-11-11', 'Armistice 1918', true),
  ('0e28b178-3fa8-403a-ae85-de913fb2e132', '00000000-0000-4000-a000-000000000001', '2027-12-25', 'Noël', true);

insert into closures (id, restaurant_id, starts_on, ends_on, services, reason) values
  ('eb498c1c-7658-41d2-ac8b-48b3e6700a32', '00000000-0000-4000-a000-000000000001', '2027-01-04', '2027-01-19', '{"midi","soir"}', 'Congés annuels (exemple, à ajuster)');


-- Généré par scripts/generate-seed.ts — ne pas modifier à la main
-- Plan de salle de démonstration, à ajuster dans Salle → Modifier le plan

insert into rooms (id, restaurant_id, name, is_outdoor, width, height, seasonal, active, position) values
  ('e303e157-cbf4-43b9-ad8a-a1c3d3573cd8', '00000000-0000-4000-a000-000000000001', 'Salle', false, 1000, 640, false, true, 0),
  ('509d9c0f-6905-4ff2-af2d-e3f46724ada5', '00000000-0000-4000-a000-000000000001', 'Terrasse', true, 1000, 640, true, true, 1);

insert into tables (id, restaurant_id, room_id, label, shape, seats, min_seats, x, y, width, height, rotation, bookable_online, active) values
  ('cb92066f-eeac-47d5-a091-66e6ff719c2b', '00000000-0000-4000-a000-000000000001', 'e303e157-cbf4-43b9-ad8a-a1c3d3573cd8', '1', 'carre', 2, 1, 60, 60, 80, 80, 0, true, true),
  ('70e672c2-50f3-49cf-a01f-d455db417bc6', '00000000-0000-4000-a000-000000000001', 'e303e157-cbf4-43b9-ad8a-a1c3d3573cd8', '2', 'carre', 2, 1, 60, 190, 80, 80, 0, true, true),
  ('bc228d71-4d56-4d08-a7db-f784e76d612c', '00000000-0000-4000-a000-000000000001', 'e303e157-cbf4-43b9-ad8a-a1c3d3573cd8', '3', 'carre', 2, 1, 60, 320, 80, 80, 0, true, true),
  ('56b48163-035a-463d-a2cf-6a3e9fffc897', '00000000-0000-4000-a000-000000000001', 'e303e157-cbf4-43b9-ad8a-a1c3d3573cd8', '4', 'carre', 2, 1, 60, 450, 80, 80, 0, true, true),
  ('4f17381b-ec16-4638-ad49-08987872aeb0', '00000000-0000-4000-a000-000000000001', 'e303e157-cbf4-43b9-ad8a-a1c3d3573cd8', '5', 'carre', 2, 1, 220, 60, 80, 80, 0, true, true),
  ('160c2daa-eec8-452c-ad2e-67060c12e826', '00000000-0000-4000-a000-000000000001', 'e303e157-cbf4-43b9-ad8a-a1c3d3573cd8', '6', 'carre', 2, 1, 380, 60, 80, 80, 0, true, true),
  ('c12a0ab8-a31a-4dda-a0dd-37d22ad151b0', '00000000-0000-4000-a000-000000000001', 'e303e157-cbf4-43b9-ad8a-a1c3d3573cd8', '7', 'rectangle', 4, 1, 240, 220, 130, 85, 0, true, true),
  ('b09cd03c-3751-4d00-af17-3f283f37881d', '00000000-0000-4000-a000-000000000001', 'e303e157-cbf4-43b9-ad8a-a1c3d3573cd8', '8', 'rectangle', 4, 1, 440, 220, 130, 85, 0, true, true),
  ('17342fa5-1414-46dd-ab0d-cb2ae506008f', '00000000-0000-4000-a000-000000000001', 'e303e157-cbf4-43b9-ad8a-a1c3d3573cd8', '9', 'rectangle', 4, 1, 640, 220, 130, 85, 0, true, true),
  ('e39bc6d6-f64f-47be-a691-80bf7e717419', '00000000-0000-4000-a000-000000000001', 'e303e157-cbf4-43b9-ad8a-a1c3d3573cd8', '10', 'rectangle', 4, 1, 240, 400, 130, 85, 0, true, true),
  ('67ab5c0f-2f30-4328-a3f7-21c20127a464', '00000000-0000-4000-a000-000000000001', 'e303e157-cbf4-43b9-ad8a-a1c3d3573cd8', '11', 'rectangle', 4, 1, 440, 400, 130, 85, 0, true, true),
  ('a2817b5a-7fe4-419d-a382-cf33dcd03c02', '00000000-0000-4000-a000-000000000001', 'e303e157-cbf4-43b9-ad8a-a1c3d3573cd8', '12', 'rectangle', 4, 1, 640, 400, 130, 85, 0, true, true),
  ('be89eb8c-ad4e-4bf7-a2e3-53022bae96b3', '00000000-0000-4000-a000-000000000001', 'e303e157-cbf4-43b9-ad8a-a1c3d3573cd8', '13', 'rond', 4, 1, 840, 90, 100, 100, 0, true, true),
  ('e72e62eb-5e07-46e8-a77d-68d9ff4d8731', '00000000-0000-4000-a000-000000000001', 'e303e157-cbf4-43b9-ad8a-a1c3d3573cd8', '14', 'rond', 5, 1, 840, 420, 110, 110, 0, true, true),
  ('28031bd3-610e-42da-ad5f-2ed857825938', '00000000-0000-4000-a000-000000000001', '509d9c0f-6905-4ff2-af2d-e3f46724ada5', 'T1', 'rond', 2, 1, 80, 80, 80, 80, 0, true, true),
  ('d0d3a045-e755-4f6f-a4dd-e0e898845cb6', '00000000-0000-4000-a000-000000000001', '509d9c0f-6905-4ff2-af2d-e3f46724ada5', 'T2', 'rond', 2, 1, 260, 80, 80, 80, 0, true, true),
  ('a297c362-515a-4240-a5db-9129bcd12b44', '00000000-0000-4000-a000-000000000001', '509d9c0f-6905-4ff2-af2d-e3f46724ada5', 'T3', 'rond', 2, 1, 440, 80, 80, 80, 0, true, true),
  ('22e6ae91-f170-4a78-a353-201c599d0ab8', '00000000-0000-4000-a000-000000000001', '509d9c0f-6905-4ff2-af2d-e3f46724ada5', 'T4', 'rond', 2, 1, 620, 80, 80, 80, 0, true, true),
  ('d0e88f39-f91c-48f1-abe3-47251b5db386', '00000000-0000-4000-a000-000000000001', '509d9c0f-6905-4ff2-af2d-e3f46724ada5', 'T5', 'rectangle', 4, 1, 120, 340, 130, 85, 0, true, true),
  ('dd4a1f7a-5c6b-45db-a869-3100ce8e94ab', '00000000-0000-4000-a000-000000000001', '509d9c0f-6905-4ff2-af2d-e3f46724ada5', 'T6', 'rectangle', 4, 1, 400, 340, 130, 85, 0, true, true),
  ('df36dc48-9cc9-4559-a00e-586da387f39e', '00000000-0000-4000-a000-000000000001', '509d9c0f-6905-4ff2-af2d-e3f46724ada5', 'T7', 'rectangle', 4, 1, 680, 340, 130, 85, 0, true, true);


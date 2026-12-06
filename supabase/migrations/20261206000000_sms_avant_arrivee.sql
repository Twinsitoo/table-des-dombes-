-- SMS automatique « vous venez toujours ? » ~2 h avant l'arrivée, et confirmation du client par lien.
alter table public.reservations
  add column if not exists last_call_at timestamptz,
  add column if not exists guest_confirmed_at timestamptz;

comment on column public.reservations.last_call_at is 'SMS « vous venez toujours ? » envoyé automatiquement avant l''arrivée';
comment on column public.reservations.guest_confirmed_at is 'Le client a confirmé sa venue via le lien reçu par SMS';

-- =====================================================================
-- 0015 Prise de commande : allergies déclarées par la table
-- (les lignes concernées sont signalées en cuisine via allergens_flagged)
-- =====================================================================

alter table orders add column allergies allergen_code[] not null default '{}';

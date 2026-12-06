# La Table des Dombes

Application de gestion du restaurant bistronomique **La Table des Dombes** (Ain) : réservations, salle, vente à emporter, carte et fiches techniques, cave, stocks et fournisseurs, équipe, clients et avis, facturation, automatisations.

Stack : Next.js 15 (App Router) · TypeScript · Tailwind CSS v4 · shadcn/ui · Framer Motion · Recharts · Supabase · Stripe · n8n · Claude (Anthropic) · Vercel.

> **Ce n'est pas une caisse.** Conformément à la loi anti-fraude TVA (NF525), l'application n'encaisse pas et ne se présente pas comme un logiciel de caisse. Les ventes sont encaissées sur une caisse certifiée ; l'application importe ses clôtures (Z) et ses ventes par article. Stripe ne sert qu'aux paiements en ligne (click & collect, acomptes, empreinte bancaire des groupes).

---

## Démarrer en local

```powershell
npm install
copy .env.example .env.local
npm run dev
```

Sans variables Supabase, l'application démarre en **mode démo** : données réalistes générées en mémoire, rôle modifiable depuis le menu utilisateur, automatisations simulées et journalisées. Redémarrer le serveur régénère les données.

Commandes utiles :

| Commande | Rôle |
| --- | --- |
| `npm run dev` | serveur de développement |
| `npm run build` | build de production |
| `npm run build:check` | build dans un dossier séparé (vérification sans toucher au serveur de dev) |
| `npm run lint` | ESLint |
| `npx tsc --noEmit` | vérification des types |

## Variables d'environnement

Toutes sont listées dans [`.env.example`](.env.example).

| Variable | Usage |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | projet Supabase (absent = mode démo) |
| `SUPABASE_SERVICE_ROLE_KEY` | tâches serveur : crons, webhooks, pages publiques |
| `NEXT_PUBLIC_APP_URL` | URL publique (liens des emails, QR codes, webhooks) |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | paiements en ligne uniquement |
| `ANTHROPIC_API_KEY` | rédaction des emails fournisseurs par Claude ; vide = modèles de texte intégrés |
| `N8N_WEBHOOK_SECRET` | signature HMAC-SHA256 des appels vers et depuis n8n (en-tête `X-Signature`) |
| `CRON_SECRET` | protège `/api/cron/*` (en-tête `Authorization: Bearer …`) |
| `POS_PROVIDER`, `POS_API_KEY`, `POS_API_URL` | connecteur de caisse (voir plus bas) |
| `N8N_WEBHOOK_*` | une URL par automatisation ; vide = automatisation ignorée |

## Base de données (Supabase)

Les migrations sont dans `supabase/migrations` (schéma, RLS par restaurant et par rôle). Avec la CLI Supabase :

```powershell
npx supabase link --project-ref <ref>
npx supabase db push
```

Créez ensuite le premier compte gérant depuis l’onglet **Paramètres › Utilisateurs** ou dans le tableau de bord Supabase.

## Déploiement (Vercel)

1. Importer le dépôt GitHub dans Vercel (framework Next.js détecté).
2. Renseigner les variables d'environnement ci-dessus (Production et Preview).
3. Chaque push sur `main` déclenche un déploiement.
4. Les tâches planifiées sont déclarées dans [`vercel.json`](vercel.json) et appellent `/api/cron/<clé>` avec `CRON_SECRET`.

## Rôles

| Rôle | Accès |
| --- | --- |
| Gérant | tout |
| Manager | accueil, réservations, salle, carte, emporter, cave, équipe, clients |
| Serveur | salle, réservations, emporter |
| Chef | carte, emporter, stocks, cave, planning |
| Commis | stocks |

## Accueil « en 1 clic »

L'accueil regroupe ce qui attend une décision du gérant, chaque ligne se valide en un clic (ou tout d'un coup avec **Tout valider**) :

- **Commandes fournisseurs** : calculées depuis les stocks sous le seuil et les précommandes au kilo, regroupées par fournisseur. L'email est rédigé par Claude (`claude-opus-5-5`, repli serveur activé si le modèle est indisponible), relu et modifiable avant envoi. L'envoi crée le bon de commande et appelle l'automatisation `supplier.order`.
- **Réservations en attente** à confirmer.
- **Avis clients** sans réponse, avec réponse proposée.
- **Factures en retard** à relancer.
- **Clôtures de caisse** sans écart à valider.

L'analyse complète (menu engineering, fréquentation, suggestions, paiements) reste disponible via **Analyse détaillée**.

## Choisir sa caisse

L'application lit la caisse via l'interface `PosProvider` (`lib/pos`). Fournisseurs prévus : `manual_csv`, `zelty`, `laddition`, `lightspeed`, `sumup`, `innovorder`.

- **Sans API** : `POS_PROVIDER=manual_csv`, puis import du Z et des ventes par article en CSV (**Facturation › Clôtures › Importer**).
- **Avec API** : choisir une caisse certifiée NF525 qui expose les clôtures et les ventes par article ; renseigner `POS_API_KEY` et `POS_API_URL`.
- Critères : certification NF525, export des ventes par article, gestion des tables et des notes, API documentée, support local.

## Automatisations n8n

Chaque automatisation est déclarée dans `lib/automations/catalog.ts` et activable depuis la page **Automatisations**, qui montre aussi le journal des exécutions et permet un test.

**Appels sortants** : `POST` sur l'URL `N8N_WEBHOOK_*` correspondante.

```json
{
  "key": "supplier.order",
  "sentAt": "2026-12-06T18:30:00.000Z",
  "appUrl": "https://…",
  "data": { "supplier": "…", "to": "…", "subject": "…", "body": "…", "totalCents": 18450, "expectedOn": "2026-12-08", "draftedBy": "ia" }
}
```

En-têtes : `Content-Type: application/json`, `X-Automation-Key`, `X-Signature` (HMAC-SHA256 du corps avec `N8N_WEBHOOK_SECRET`). Délai maximal : 8 s ; un échec est journalisé et ne bloque jamais l'action métier.

**Retours entrants** : `POST /api/webhooks/n8n/<clé>`, signés de la même façon.

**Réservations sans confirmation manuelle** : une réservation prise par téléphone ou à l'accueil est confirmée d'office. Environ 2 h avant l'arrivée, les clients qui n'ont pas encore confirmé reçoivent un SMS « vous venez toujours ? » avec deux liens, confirmer ou annuler. Une annulation libère la table toute seule. L'envoi est fait par `reservation.last_call` : planifiez dans n8n un appel `GET /api/cron/reservation.last_call` toutes les 15 min, avec l'en-tête `Authorization: Bearer $CRON_SECRET`. La vérification est aussi faite à chaque ouverture de l'application. Il faut appliquer la migration `20261206000000_sms_avant_arrivee.sql`.

**Tâches planifiées** : rappels J-1, remerciements, stock bas, relances de factures, rapports de service et hebdomadaire, anniversaires (horaires dans le catalogue et `vercel.json`).

| Clé | Déclencheur |
| --- | --- |
| `reservation.created` / `reservation.reminder` / `reservation.last_call` / `reservation.no_show` | réservations |
| `visit.thanks` / `review.negative` / `customer.birthday` / `customer.reactivation` | clients et avis |
| `specials.published` / `specials.expired` / `menu.seasonal` | carte |
| `takeaway.created` / `takeaway.ready` / `preorder.created` / `preorder.reminder` / `holiday_preorders.open` | vente à emporter |
| `stock.low` / `supplier.order` / `supplier.price_increase` | stocks et fournisseurs |
| `schedule.published` | équipe |
| `invoice.overdue` / `report.service` / `report.weekly` / `supplier_invoice.ocr` | gestion |

Les exemples de charge utile de chaque automatisation sont affichés dans sa fiche, sur la page Automatisations.

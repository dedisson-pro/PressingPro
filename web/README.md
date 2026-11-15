# PRESSING PRO — Web (Next.js)

Interface du pressing : connexion, inscription, nouveau dépôt, commandes, fiche commande (encaissement, statut, WhatsApp, ticket).

## Démarrer

```bash
copy .env.example .env.local     # Linux/macOS : cp .env.example .env.local
npm install
npm run dev
```

Ouvrir http://localhost:3000 — l'API doit tourner sur http://localhost:8000 (voir `../backend/README.md`).

## Structure

| Chemin | Rôle |
|---|---|
| `lib/api.ts` | appels à l'API, session (jetons), renouvellement automatique |
| `lib/format.ts` | FCFA, dates, libellés des statuts et moyens de paiement |
| `components/ui.tsx` | boutons, champs, cartes, badges |
| `components/BarChart.tsx` | graphique du CA sur 7 jours |
| `app/login`, `app/inscription` | accès |
| `app/(app)/layout.tsx` | navigation selon le rôle + protection des pages |
| `app/(app)/tableau-de-bord` | Mode Patron : chiffres du jour, alertes, équipe |
| `app/(app)/depot` | nouveau dépôt |
| `app/(app)/commandes` | liste, filtres, recherche, fiche commande (encaissement, remboursement, annulation) |
| `app/(app)/caisse` | ouverture, dépenses, fermeture et rapprochement |
| `app/(app)/clients`, `equipe`, `journal` | clients, comptes de l'équipe, journal d'audit |
| `app/(app)/tarifs` | articles et prix du pressing |
| `app/(app)/compte` | changement de mot de passe, code de secours |
| `app/mot-de-passe-oublie` | réinitialisation avec le code de secours |
| `app/suivi/[token]` | page publique de suivi ouverte depuis WhatsApp |
| `app/manifest.ts` | installation sur l'écran d'accueil du téléphone |

## Déploiement (Vercel)

Importer le dossier `web/`, définir `NEXT_PUBLIC_API_URL` avec l'adresse de l'API, et, si vous le souhaitez, `NEXT_PUBLIC_SUPPORT_WHATSAPP` (numéro d'assistance affiché sur la page « Mot de passe oublié »), puis ajouter l'adresse Vercel à `CORS_ORIGINS` et `PUBLIC_BASE_URL` côté API.

## À venir

Fiche client détaillée, filtre par date dans le journal, mode hors-ligne.

# PRESSING PRO — API (FastAPI)

Une seule API pour le Web, le Mobile et le Desktop. Multi-tenant : chaque table porte `organization_id`.

## Démarrer en local

```bash
python -m venv .venv && .venv\Scripts\activate      # Windows  (Linux/macOS : source .venv/bin/activate)
pip install -r requirements-dev.txt
uvicorn app.main:app --reload
```

- Documentation interactive : http://localhost:8000/docs
- Sans `DATABASE_URL`, l'API utilise un fichier SQLite `pressingpro.db` (pratique pour développer).
- Tests : `python -m pytest -q`

## Production (Vercel + Supabase)

1. Supabase : créer un projet, puis copier la chaîne de connexion **Transaction pooler** (port 6543).
2. Vercel : importer ce dépôt avec `backend` comme *Root Directory*. Vercel détecte FastAPI via `app/main.py`.
3. Variables d'environnement du projet Vercel : `DATABASE_URL` (chaîne Supabase), `SECRET_KEY` (longue valeur aléatoire), `PUBLIC_BASE_URL` et `CORS_ORIGINS` (adresse du site web), `AUTO_CREATE_TABLES=0`.

Sans `SECRET_KEY`, l'API utilise une clé de développement publique : à définir impérativement en production.

## Structure

| Fichier | Rôle |
|---|---|
| `app/core.py` | config, base de données, JWT, rôles, cloisonnement par organisation |
| `app/models.py` | tables + fonction `audit()` |
| `app/schemas.py` | validation des entrées / sorties |
| `app/routers/auth.py` | inscription du pressing, connexion, équipe |
| `app/routers/catalog.py` | services & tarifs, clients |
| `app/routers/orders.py` | commandes, paiements, remboursements, annulations, WhatsApp, suivi public |
| `app/routers/cash.py` | caisse (ouverture, fermeture, rapprochement), dépenses |
| `app/routers/dashboard.py` | Mode Patron, alertes, équipe, journal d'audit |

## Règles métier codées

- Montants en **entiers FCFA**.
- Connexion par **numéro de téléphone** (normalisé en `+225…`).
- Mot de passe : chacun change le sien ; le propriétaire change celui de son équipe ; le propriétaire récupère son compte avec un **code de secours** à usage unique (seule son empreinte est stockée).
- Workflow : `recu → en_traitement → pret → retire` (+ `annule`). Reculer d'une étape : responsable uniquement.
- Un paiement ne se modifie pas : remboursement = nouvelle ligne négative, avec motif, par un responsable.
- Annulation : responsable uniquement, motif obligatoire, impossible tant qu'il reste de l'argent encaissé.
- Une commande retirée avec un solde reste « partiel » et déclenche une alerte.
- Prix différent du tarif, réduction, annulation, remboursement : tracés dans `audit_logs` dans la même transaction.
- Fermeture de caisse : le caissier déclare **sans voir** le montant attendu ; l'écart part en alerte au patron.
- `client_uuid` sur commandes et paiements : une requête rejouée ne crée pas de doublon (base du mode hors-ligne).

## Rôles

| Action | owner | manager | employee | cashier |
|---|---|---|---|---|
| Créer une commande / un client, changer le statut | ✔ | ✔ | ✔ | — |
| Encaisser | ✔ | ✔ | ✔ | ✔ |
| Annuler, rembourser, modifier les tarifs | ✔ | ✔ | — | — |
| Caisse et dépenses | ✔ | ✔ | — | ✔ |
| Tableau de bord | ✔ | ✔ | — | — |
| Équipe, journal d'audit, performance | ✔ | — | — | — |

## Pas encore fait

- Migrations Alembic (les tables sont créées au démarrage).
- Testé sur SQLite uniquement : à valider sur PostgreSQL au premier déploiement.
- Limitation des tentatives de connexion, révocation des refresh tokens.
- Envoi WhatsApp automatique (aujourd'hui : lien `wa.me` pré-rempli, envoyé en un clic par l'employé).

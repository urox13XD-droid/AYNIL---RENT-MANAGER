# Mise en route

Projet Supabase déjà créé : `AYNIL Rent Manager` (organisation AYNIL, région Paris `eu-west-3`), URL `https://yayeouqpssemptjamtim.supabase.co`. Schéma appliqué. Il reste les étapes 3 (comptes) et 5 (Vercel).

## 1. Créer le projet Supabase

Sur supabase.com : New project (région Europe, ex. Paris `eu-west-3`). Noter le mot de passe de la base.

Un projet dédié est préférable au projet partagé avec Condition Report / Check List : données métier sensibles, sauvegardes et droits séparés.

## 2. Appliquer le schéma

SQL Editor → New query → coller `supabase/schema.sql` → Run.

Cela crée les tables, les règles anti-double-réservation, la sécurité (RLS : rien n'est lisible sans être connecté), le temps réel et l'agence `MRS - Marseille`.

## 3. Créer les comptes

Authentication → Sign In / Providers → Email : désactiver « Confirm email » (les comptes sont créés par vous, pas par inscription publique) et désactiver « Allow new users to sign up ».

Authentication → Users → Add user → Create new user :
- Email : `nomdesession@rent.aynil.app` (ex. `loris@rent.aynil.app`). Ce n'est pas une vraie boîte mail, juste l'identifiant technique.
- Mot de passe.
- Auto confirm : oui.

À la connexion, l'utilisateur tape seulement `loris` + son mot de passe. Le profil est créé automatiquement avec le rôle `user`. Pour passer quelqu'un en `admin` ou `readonly` : Table Editor → `profiles` → colonne `role`.

Le domaine `rent.aynil.app` se change avec la variable `NEXT_PUBLIC_LOGIN_DOMAIN`.

## 4. Clés

Project Settings → API : `Project URL` et clé `anon public`.

En local : copier `.env.example` en `.env.local` et remplir.

## 5. Déployer sur Vercel

New Project → importer le repo GitHub → ajouter les variables :
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `NEXT_PUBLIC_LOGIN_DOMAIN` (optionnel)
- `NEXT_PUBLIC_COMPANY_NAME` (nom imprimé sur devis / BL)

Deploy. L'adresse obtenue (ex. `aynil-rent-manager.vercel.app`) s'ouvre depuis n'importe quel ordinateur.

## 6. Premier usage

1. Inventaire → Nouvel article (prix/jour, prix d'achat, catégorie).
2. Dans la fiche : ajouter les n° de série et emplacements, puis les articles associés.
3. Projets → Nouveau projet (ex. `GAUMONT - Spider-Man`) → Nouveau job (`Essais 17 oct`, dates).
4. Dans le job : rechercher un article → il s'ajoute avec ses associés → cliquer la ligne → choisir un n° de série dans l'encart de droite.
5. Onglet Devis → Option A, jours facturés, remise, assurance, forfait → Imprimer / PDF.
6. Onglet Documents → liste matériel, bon de livraison avec ou sans associés.

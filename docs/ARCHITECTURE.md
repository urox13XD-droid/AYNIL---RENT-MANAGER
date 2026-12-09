# Architecture

## Pourquoi pas de serveur ni de VPN

L'app est un site web. Chaque poste s'y connecte avec un navigateur, un nom de session et un mot de passe, depuis n'importe quelle connexion (bureau, 4G, partage de connexion). Rien à installer, pas de serveur au bureau, pas de VPN, pas de bureau à distance.

| Brique | Rôle | Service |
|---|---|---|
| Front (les pages) | Affichage, saisie | Vercel (ou Cloudflare Pages) |
| Base de données | Toutes les données, règles anti-conflit | Supabase (Postgres) |
| Comptes | Nom de session + mot de passe | Supabase Auth |
| Synchro entre postes | Mise à jour instantanée des écrans | Supabase Realtime |

Une panne réseau d'un poste ne touche que ce poste : à la reconnexion, la page se resynchronise toute seule (rechargement au retour du réseau et au retour sur l'onglet).

## Comment on évite doublons et erreurs de planning à 5 postes

La protection est dans la base, pas dans l'écran :

1. Contrainte `reservations_no_overlap` (Postgres `EXCLUDE USING gist`) : un même numéro de série ne peut pas être réservé sur deux périodes qui se chevauchent. Si deux personnes cliquent sur le même n° au même instant, la base accepte la première et refuse la seconde, qui voit le message « déjà réservé ».
2. Changement de dates d'un job : les réservations suivent automatiquement. Si une unité est déjà prise sur les nouvelles dates, toute la modification est annulée (rien n'est enregistré à moitié).
3. Une unité en maintenance / HS / perdue / vendue ne peut pas être réservée (trigger `check_device_rentable`) et n'est pas comptée en dispo.
4. Numéros de projet / job générés par la base (`26-0001`, `26-0001.01`) : pas de doublon possible.
5. Temps réel : chaque écran ouvert (liste, planning, inventaire) se recharge dès qu'un autre poste modifie les données.

Testé sur Postgres 16 : double réservation refusée, décalage de dates en conflit annulé, réservation d'une unité HS refusée, ajout d'un article avec ses associés en une transaction.

## Modèle de données

```
sites ─┬─ locations (emplacements)
       │
items ─┼─ devices (n° de série, statut ok/maintenance/hs/lost/sold, site, emplacement)
       ├─ stock_levels (articles gérés en quantité, par site/emplacement)
       └─ item_accessories (articles associés ajoutés automatiquement)

clients ── projects ── jobs ─┬─ job_lines (liste ; parent_line_id = associé)
                             ├─ reservations (n° de série bloqués ; période = dates du job)
                             └─ quotes (options de devis)

maintenance_logs (historique SAV par n° de série)
profiles (utilisateurs : admin / user / readonly)
```

Vues et fonctions : `inventory_summary` (total / au stock / dehors / maintenance / HS par article et site), `device_now` (où est chaque unité maintenant), `device_availability()` (encart n° de série d'une liste), `quantity_available()` (articles en quantité), `add_item_to_job()` (article + associés).

## Multi-sites (préparé, pas encore activé)

Déjà en place :
- table `sites`, chaque unité, stock et job est rattaché à un site ;
- l'inventaire, l'encart n° de série et le planning filtrent par site ;
- le sélecteur d'agence apparaît automatiquement dans la barre latérale dès qu'un deuxième site existe.

À faire le jour où une deuxième agence ouvre :
- transferts d'unités entre sites (table `transfers` : unité, site départ/arrivée, dates) — une unité en transfert est bloquée au planning sur la période ;
- option « voir la dispo des autres agences » dans l'encart n° de série ;
- droits par site si besoin (un utilisateur ne modifie que son agence).

## Coûts

5 postes simultanés, c'est une très petite charge pour ces services. Tarifs connus à ma date de connaissance, à vérifier sur les sites avant de souscrire :

| Service | Gratuit | Recommandé pour un usage pro |
|---|---|---|
| Supabase | Plan Free : le projet se met en veille après une période sans activité, pas de sauvegarde quotidienne | Plan Pro, environ 25 $/mois : pas de mise en veille, sauvegardes quotidiennes |
| Vercel | Plan Hobby : réservé à un usage non commercial selon leurs conditions | Plan Pro, environ 20 $/mois par membre — ou Cloudflare Pages (offre gratuite utilisable en commercial) |

Budget réaliste : 25 à 45 $/mois. Un cron (`vercel.json` → `/api/keepalive`) évite la mise en veille si vous démarrez sur le plan gratuit.

Sauvegardes : le plan Pro Supabase fait une sauvegarde quotidienne. En complément, un export `pg_dump` hebdomadaire vers un stockage à vous est conseillé.

## Prochaines étapes proposées

1. Sortie / retour par scan code-barre (douchette USB = clavier, aucun matériel spécial).
2. Import du parc depuis EasyJob (export CSV/Excel des articles, n° de série, associés).
3. Sous-location (matériel loué à un confrère, ajouté au planning sans être au parc).
4. Page admin des utilisateurs (aujourd'hui : création dans le tableau de bord Supabase).
5. Facturation / export comptable.
6. Transferts multi-sites (voir plus haut).

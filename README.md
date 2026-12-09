# AYNIL — Rent Manager

Gestion de parc matériel de location : inventaire, projets → jobs, listes matériel avec numéros de série, planning temps réel, devis, bons de livraison.

Stack identique aux autres apps AYNIL : Next.js + Tailwind (front), Supabase (base Postgres, comptes, temps réel), hébergement Vercel.

- Mise en route : [docs/MISE-EN-ROUTE.md](docs/MISE-EN-ROUTE.md)
- Choix techniques, coûts, multi-sites : [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Schéma de la base : [supabase/schema.sql](supabase/schema.sql)

## Développement

```bash
npm install
cp .env.example .env.local   # puis renseigner les clés Supabase
npm run dev
```

## Pages

| Route | Rôle |
|---|---|
| `/` | Départs, retours, ce qui est dehors |
| `/projects` → `/projects/[id]` | Projets (ex : GAUMONT - Spider-Man) et leurs jobs |
| `/jobs/[id]` | Liste matériel + encart n° de série, devis multi-options, documents |
| `/planning` | Gantt par article / n° de série, temps réel |
| `/inventory` → `/inventory/[id]` | Parc : quantités au stock / dehors / maintenance / HS, fiche article, associés, n° de série |
| `/clients` | Clients |
| `/print/{devis,liste,bl,bl-simple}/[id]` | Documents imprimables / PDF |

# DTMI Service Agreements

Estimating site for commercial HVAC service agreements. Reps sign in, build an agreement
(customer, equipment, checklists, pricing) and produce a quote numbered `SAQ-#####`.

- **App:** Next.js 16 (App Router), deployed on Sevalla
- **Data + login:** Supabase project "DTMI Service Agreements" (`wuenwqnzfrczjtqhavkg`)
- **Schema:** `supabase/migrations/` (row level security: reps see their own agreements, managers/admins see all)

## Run locally

```bash
cp .env.example .env.local   # fill in the publishable key
npm install
npm run dev
```

## Deploy on Sevalla

1. Sevalla > Applications > Add application > connect GitHub > pick `dtmi-estimating`, branch `main`.
2. Build: Nixpacks (default). Build command `npm run build`, start command `npm start`. Node 20+.
3. Environment variables (Settings > Environment variables), available at **build and runtime**:
   - `NEXT_PUBLIC_SUPABASE_URL` = `https://wuenwqnzfrczjtqhavkg.supabase.co`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` = the `sb_publishable_...` key from Supabase > Project settings > API Keys
4. Deploy. Turn on automatic deployments so every merge to `main` ships.

## Users

There is no public sign-up. Add people in Supabase > Authentication > Users > Add user
(email + password, "Auto confirm"). New users are reps; change `profiles.role` to
`manager` or `admin` in the table editor. Also turn off "Allow new users to sign up" under
Authentication > Sign In / Providers.

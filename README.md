# SK Home Baker — Production Website (Vercel version)

Production cake-shop website for **SK Home Baker, Malad East, Mumbai** —
100% eggless, FSSAI approved, pre-order 48 hours prior. Customers pick a
cake, weight in kg, flavour and message on the cake, enter their mobile
number, and the order opens on WhatsApp (**+91 99879 50426**) with a custom
thank-you naming the cake and kg ordered. **No payment option anywhere** —
prices are confirmed on WhatsApp unless the owner sets prices in Admin.

Stack (all free tier): **Vercel** (hosting + serverless API, free
`*.vercel.app` domain) + **Turso** (libSQL database). The catalogue
(14 products) and settings seed automatically on first load; tables are
created automatically — no migration step.

## Deploy through GitHub import (one time)

1. Push this folder to a GitHub repository (this is the repo root — do not
   nest it inside another folder).
2. Go to [vercel.com](https://vercel.com), sign in with GitHub, click
   **Add New → Project**, and **Import** the repository.
3. Vercel auto-detects the settings from `vercel.json`; confirm:
   - Framework Preset: **Vite**
   - Build Command: `npm run build`
   - Output Directory: `dist`
   - Root Directory: `./` (repo root)
4. Click **Deploy**. The site goes live at a free domain like
   `https://sk-home-baker-website.vercel.app`. It already works at this
   point (menu, kg ordering, WhatsApp, thank-you) using a local in-browser
   fallback — but orders/admin data are per-device until Turso is connected
   in the next steps.

## Connect the free Turso database (shared orders + admin)

5. Create a free account at [turso.tech](https://turso.tech) and create a
   database (e.g. `sk-home-baker-db`). From the database page copy:
   - the **Database URL** (`libsql://...turso.io`)
   - an **Auth Token** (create one in the database's token section)
6. In Vercel open the project → **Settings → Environment Variables** and add
   these three variables (Production, and Preview if you want):
   - `TURSO_DATABASE_URL` = the libsql URL from Turso
   - `TURSO_AUTH_TOKEN` = the Turso auth token
   - `ADMIN_SETUP_TOKEN` = a long random secret only you know (used once to
     set the admin PIN; never share it or commit it to GitHub)
7. Go to **Deployments → ⋯ → Redeploy** so the variables take effect.
   From now on products, orders, coupons and settings live in Turso and are
   shared across all devices. Tables and the 14-product catalogue are
   created/seeded automatically on the first visit.

## Set the admin PIN (first time)

8. Open the live site, tap **⚙ Admin**, and do the first-time setup: enter
   the `ADMIN_SETUP_TOKEN` you set in Vercel plus the new PIN you want.
   There is no default PIN. Afterwards, Admin opens with just the PIN.
   In Admin the owner can upload cake photos from her device, set
   price-per-kg / flat prices, create percent or flat-₹ coupons, see
   orders with customer phone numbers and kg details, view analytics
   (selling-fast sections vs needs-attention) and edit store settings.

## Custom domain later (optional)

9. Buy a domain in the shop's name (around ₹800/year), then in Vercel →
   Project → **Settings → Domains** add it and follow the DNS instructions
   shown. SSL is free and automatic. The free `*.vercel.app` address keeps
   working too.

## Local development

```bash
npm install
npm run build      # typecheck + production build into dist/
npm run typecheck  # frontend + api/ function
npm run dev        # frontend only; API calls use the local fallback
```

To test the API locally against a file database, set
`TURSO_DATABASE_URL=file:local.db` and `ADMIN_SETUP_TOKEN=...` and run with
the Vercel CLI (`npx vercel dev`).

## Notes

- Never commit real `.env` values; only `.env.example` (placeholders) is in
  the repo. `.gitignore` already excludes `node_modules/`, `dist/`, `.env`.
- If the Turso variables are missing, `/api/actions` returns a clear JSON
  error (`DB_NOT_CONFIGURED`) and the frontend switches to its local
  fallback, so customers can still order on WhatsApp.
- Uploaded admin photos are stored as capped data URLs in the database
  (about 1 MB per photo) — no separate storage service needed.
- Vercel's free Hobby plan is officially for personal/non-commercial use;
  if the shop grows, the same code can move to Cloudflare Pages + D1
  (a ready version exists) or a paid Vercel plan without UI changes.

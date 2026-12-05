# WA Transport — Customer App (Next.js)

Uber-like ride booking for **Sydney, Australia only**. Customer side only
for now — no driver side and no admin panel (those come later, when Faraz
says so).

## Stack

- **Frontend:** Next.js 16 (App Router, TypeScript) + Tailwind CSS 4, Dark Glass design
- **Backend:** existing Node.js API on Render — `https://wa-transport-api.onrender.com`
  (this repo does NOT contain the backend)
- **Database:** MongoDB `wa-transport` (Atlas, already live)
- **Maps:** Google Maps JavaScript API + Places (key via env var, never committed)

## What is built

- **Sign-in gate** — Customer / Driver choice. Customer signs in by email:
  real 6-digit OTP via `POST /api/auth/request-otp` + `POST /api/auth/verify-otp`,
  then name + Australian mobile (compulsory, `04XX` / `+61 4XX`).
  Driver sign-up shows "coming soon" — drivers apply with licence details and
  the owner approves them first (that flow lives on the backend already).
- **Book tab** — pickup + drop-off as full Sydney street addresses (Places
  suggestions), car classes Standard / Comfort / XL / Premium only, live fare
  from `GET /api/fares` (base + km×perKm + min×perMin, $9 minimum), live route
  via Directions, real Google Map.
- **Booking tab** — same flow for later: calendar on top, pickup-time dropdown
  in 30-minute steps plus a box to type a custom time, current location,
  separate pickup/drop-off, car choice, then "Schedule this ride" — payment
  only after a driver accepts.
- **Rides tab** — the customer's upcoming AND previous rides from
  `GET /api/rides/mine`, status polling. Chat + driver contact appear ONLY
  after the booking is confirmed. Payment popup appears ONLY after a driver
  accepts, showing the real fare.
- **Profile tab** — name, number, account details, plus Wallet and My rides
  rows on the Profile side. Wallet shows balance, saved card and top-ups.

## Honest limitations (do not hide these)

1. **Email OTP is currently broken server-side.** `POST /api/auth/request-otp`
   answers `ok:false — "Could not send the email. Check the Gmail SMTP
   settings in Render"` after ~11s: Gmail SMTP times out from Render. The app
   calls the real endpoint and shows the backend's error as-is. There is
   intentionally NO skip-code/demo bypass. Real sign-in works again as soon as
   Gmail SMTP (or Amazon SES) is fixed on the Render service. Until then no
   real ride can be created, because the backend requires a session token.
2. **No payment gateway yet.** The payment popup shows the real fare after a
   driver accepts, but no charge can be taken until a gateway (e.g. Stripe)
   is connected. The app says so on the popup instead of faking a success.
3. **Wallet is device-local for now.** No wallet endpoint exists on the
   backend, so balance/card/activity live in the browser's local storage
   until a payments backend is connected.
4. **Google Maps key is not in this repo.** Set `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`
   in Cloudflare Pages env vars. Without it the app shows a notice instead of
   a map — it never shows a fake/demo map.

## Run locally

```bash
cp .env.example .env.local   # add NEXT_PUBLIC_GOOGLE_MAPS_API_KEY
npm install
npm run dev                  # http://localhost:3000
npm run build                # production build check
```

## Deploy (Cloudflare Pages)

1. Connect this repo (`fazi-uv/wa-transport-nextjs`) as a new Pages project.
   Do NOT reuse the old `wa-transport` Pages project / old repo `fazi-uv/WA-Transport`.
2. Build command: `npm run build`. For Next.js on Cloudflare Pages use the
   Cloudflare Next.js adapter / `@cloudflare/next-on-pages` (see Cloudflare
   docs for the current recommended path). Plain static export is not used
   because the app calls the API at runtime.
3. Env vars: `NEXT_PUBLIC_API_URL=https://wa-transport-api.onrender.com`
   and `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=<key>`.
4. Custom domain: `watransport.com.au` (already on Cloudflare).

## API used (all real, no mocks)

`GET /api/health` · `GET /api/fares` · `POST /api/auth/request-otp` ·
`POST /api/auth/verify-otp` · `POST /api/rides` · `GET /api/rides/available` ·
`GET /api/rides/mine` · `GET /api/rides/:id` · `GET/POST /api/rides/:id/chat`

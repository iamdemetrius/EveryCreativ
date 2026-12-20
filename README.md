# EveryCreativ.com

A members-only library of static Facebook and Instagram ads, with verified MRR beside each company
where you have it. You add ads by hand: screenshot an ad, paste it into the admin page, fill in a few fields.
Everything runs on Netlify: the site, the database and image storage. Buyers sign in without a password, with a
6-digit email code or the license key from their receipt.

## What's in the project

| Path | What it is | Touched by a redesign? |
|---|---|---|
| `public/index.html` | Home page + members' library | Yes |
| `public/admin.html` | Your admin page for adding ads | Rarely |
| `public/samples/` | Demo copies of the seed ads (`demo.json` + images), used only when the API isn't reachable. Rebuild with `python3 scripts/build-demo.py` | Delete whenever you like |
| `netlify/functions/` | The API (library, home preview, saved ads, images, admin) | No |
| `netlify/database/migrations/` | Database tables | No |
| `lib/` | Shared server code and input checks | No |
| `seed/` | Your 784 ads (images + text in `ads.json`) and the script that uploads them | No |

## Set up (about 20 minutes)

1. **Put the folder on GitHub**, then in Netlify: *Add new project → Import an existing project* → pick the repo.
   Build settings come from `netlify.toml`. Netlify Database needs a credit-based plan (Free, Personal or Pro).
2. **The database** is created on the first deploy, and the tables are applied automatically.
3. **Add environment variables** in *Project configuration → Environment variables*, then redeploy:

   | Name | Value |
   |---|---|
   | `ADMIN_TOKEN` | A long random string. This is your admin password. |
   | `AUTH_SECRET` | Another long random string, used to protect sign-in codes and sessions. Don't change it later, or everyone is signed out. |
   | `RESEND_API_KEY` | From [resend.com](https://resend.com) (free for 3,000 emails a month). Add and verify your domain there first. |
   | `MAIL_FROM` | The sender, `EveryCreativ <hello@everycreativ.com>`. Verify everycreativ.com in Resend first. |
   | `STRIPE_WEBHOOK_SECRET` | From step 4. |
   | `SITE_URL` | Your site address, `https://everycreativ.com` (used for the sign-in link in receipt emails). |

   Make a random string with `openssl rand -hex 32`.
4. **Connect Stripe** (see *Payments and sign-in* below).
5. **Load your 784 ads** from your computer, inside the project folder:
   ```bash
   npm install
   SITE_URL=https://YOUR-SITE.netlify.app ADMIN_TOKEN=your-token npm run seed
   ```
   (Or add them one by one on the admin page.)

## Adding ads (daily workflow)

1. Open `https://YOUR-SITE.netlify.app/admin.html` and enter your admin token.
2. Screenshot an ad in your feed (on Mac: ⌘⇧4, then hold Ctrl so it copies to the clipboard).
3. On the admin page press **⌘V** (or Ctrl+V). You can also drop a file or click to choose one. Big screenshots are
   shrunk to 1200px wide automatically.
4. Pick the company (or **+ New company**: name, category, and optionally verified MRR, growth, price, website and
   the URL where the MRR is verified) and tick the platforms the ad runs on.
5. From the ad's card in the [Meta Ad Library](https://www.facebook.com/ads/library/), copy:
   **Library ID** (pasting "Library ID: 1138…" works; the letters are stripped), **Started running** date,
   **Primary text** (above the image), **Headline** (bold line under the image), **Description** (the small line
   under it, if different), **Button**, and **Ads using this creative** if it says "3 ads use this creative and text".
   With a start date, members see *days running*; without one they see *seen Dec 17*. With a Library ID, the
   "Open in Ad Library" button goes straight to that ad.
6. Optional **Notes** are shown to members (for example other Library IDs that run the same creative).
7. Static images only: skip video ads.
8. **Save ad.** The form keeps the company selected, so you can paste the next ad straight away.

To fix an ad or add a missing Library ID or start date later, click **Edit** on it in the list.

When an ad disappears from the Ad Library, click **Mark stopped** in the list on the admin page. It stays in the
archive with its run length. **Delete** asks for a second click.

## Payments and sign-in

1. The six Stripe Payment Links live in **one place**: `stripeLinks` in `window.SITE_CONFIG`, near the top of
   `public/index.html`. They are TEST links now. To go live, create the same six links in live mode and paste them over
   the test ones (`p45` … `p165`). Nothing else changes.
2. In Stripe, open *Developers → Webhooks → Add endpoint*. Use `https://everycreativ.com/api/stripe/webhook` and pick the events
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded` and
   `charge.dispute.created`. Copy its **signing secret** into `STRIPE_WEBHOOK_SECRET`. Test mode and live mode have
   separate webhooks and separate secrets: when you switch to live, add the endpoint again in live mode and replace the secret.

What happens then:

- **After a purchase**, the buyer is added with a license key (like `EC-7KQM-3XTA-9PRW`) and gets a receipt email with
  the key and a sign-in link. A webhook retry never creates a second key or email.
- **Spots and price update by themselves.** `GET /api/spots` counts paid buyers who still have access. The page uses it
  for "N spots left", the price chart, the price cards, the button price and which Payment Link the buttons open.
  When the 25th $45 spot sells, the page moves to $75 with 50 left. Refunds give the spot back; access you grant by
  hand doesn't use one. Sales made elsewhere before launch can be added with `SPOTS_SOLD_OFFSET`.
- **Signing in:** on the site they click *Sign in* and type the email they paid with. If that email bought, they get a
  6-digit code that works for 10 minutes. The reply is the same either way, so nobody can check who's a buyer. Or they paste their license key. Either way that device stays signed in for 180 days.
- **Sharing is limited:** each buyer can be signed in on 5 devices at once. Signing in on a sixth signs out the oldest.
- **Refunds and chargebacks** remove access straight away and sign the buyer out everywhere.
- **Guessing is blocked:** 5 wrong tries per code, a 30-second wait between codes, 5 codes per email an hour, and
  30 failed tries per network an hour.

On the admin page, **Buyers** lists everyone who bought, with their key and how many devices are signed in. Use
**Grant access** to add someone by hand (a giveaway, or a buyer who paid another way). **Remove access** asks for a
second click.

## API (for scripts or a future redesign)

Sign-in (JSON `POST`):
- `/api/auth/send-code` `{ email }` → emails a 6-digit code if that email bought (same reply either way)
- `/api/auth/verify` `{ email, code }` → sets the session cookie
- `/api/auth/license` `{ key }` → sets the session cookie
- `/api/auth/logout` → clears it; `GET /api/auth/me` → `{ email }` or 401
- `/api/stripe/webhook` → called by Stripe only

Members only (session cookie from sign-in):
- `GET /api/ads` → `{ companies[], ads[], saved[] }`
- `POST /api/saved` `{ adId, saved }`

Public:
- `GET /api/spots` → `{ sold }` for the spots counter
- `GET /api/preview` → stats and up to 8 running ads for the home page
- `GET /api/media/:key` → an ad screenshot

Admin (`Authorization: Bearer <ADMIN_TOKEN>`):
- `GET /api/admin/data`
- `POST /api/admin/companies` JSON `{ name, category, mrr, growth, price, website, mrr_source }`
- `POST /api/admin/ads` multipart: `image` file (JPEG/PNG/WebP, max 4 MB) + `company_id` or `company_name`,
  `platforms` (comma list of `facebook, instagram, audience_network, messenger, whatsapp, threads`), `library_id`,
  `headline`, `description`, `body`, `cta`, `link_url`, `start_date`, `first_seen` (YYYY-MM-DD), `versions`,
  `is_active`, `notes`, `image_w`, `image_h`
- `PATCH /api/admin/ads/:id` JSON with any of those fields
- `DELETE /api/admin/ads/:id`
- `GET /api/admin/buyers`, `POST /api/admin/buyers` `{ email, sendEmail }`, `PATCH /api/admin/buyers/:email` `{ revoked }`

Fields the library relies on (keep them stable when redesigning):
companies `id, name, category, mrr, growth, price, website`; ads
`id, company, libraryId, platforms[], headline, description, versions, body, cta, link, start, firstSeen, lastSeen,
active, image, w, h, notes`.
Add new fields rather than renaming. Test redesigns on a branch: each deploy preview gets its own copy of the
database.

## Notes

- **MRR is optional.** Companies without verified revenue simply show no figure. Big brands like OpenAI or
  monday.com won't have one; indie startups listed on TrustMRR will. Showing TrustMRR's figures needs their permission.
- **Screenshots are stored in Netlify Blobs** and served through `/api/media/…`. Those image URLs aren't secret,
  so the screenshots themselves can be viewed by anyone with a link; the library list, text and filters are members only.
- The ads belong to their advertisers. Every ad links back to the Meta Ad Library.
- Opened outside Netlify, the site runs in a labelled demo mode with the sample ads.

## Local development

```bash
npm install
npm test                                  # input-check and sign-in tests
npx netlify dev                           # site + functions + local database
npx netlify database migrations apply     # create tables locally
```

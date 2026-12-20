-- EveryCreativ: companies, their static ads (screenshots added by hand) and members' saved ads.
-- Never edit this file after it has been deployed. Add a new migration instead.

CREATE TABLE companies (
  id          text PRIMARY KEY,                 -- short slug, e.g. "deeplead"
  name        text NOT NULL,
  category    text NOT NULL DEFAULT 'Other',
  mrr         integer,                          -- verified MRR in whole dollars; empty if unknown
  growth      numeric,                          -- 30-day MRR growth, percent; empty if unknown
  price       text,                             -- e.g. "$37/mo"
  website     text,
  mrr_source  text,                             -- where the MRR is verified, e.g. a TrustMRR URL
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE ads (
  id          text PRIMARY KEY,                 -- short id, e.g. "notion-automate-busywork"
  company_id  text NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  library_id  text UNIQUE,                      -- Meta Ad Library ID, if known
  platforms   text NOT NULL DEFAULT 'facebook', -- comma list: facebook,instagram,messenger,whatsapp,threads,audience_network
  headline    text NOT NULL DEFAULT '',         -- bold link title under the image
  description text NOT NULL DEFAULT '',         -- smaller line under the headline
  body        text NOT NULL DEFAULT '',         -- primary text / caption
  cta         text NOT NULL DEFAULT '',
  link_url    text,                             -- landing page or display domain
  versions    integer,
  impressions text,                             -- Meta's impression range, e.g. "100-999" or "<100" (low impression count)                          -- "N ads use this creative and text", if shown
  start_date  date,                             -- "Started running on" from the Ad Library, if known
  first_seen  date NOT NULL DEFAULT CURRENT_DATE,
  last_seen   date NOT NULL DEFAULT CURRENT_DATE,
  is_active   boolean NOT NULL DEFAULT true,
  image_key   text NOT NULL,                    -- key in the "ad-media" blob store
  image_w     integer NOT NULL DEFAULT 1080,
  image_h     integer NOT NULL DEFAULT 1350,
  notes       text NOT NULL DEFAULT '',         -- your notes, shown to members
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ads_company_idx ON ads(company_id);

CREATE TABLE saved_ads (
  user_id    text NOT NULL,                     -- Netlify Identity user ID
  ad_id      text NOT NULL REFERENCES ads(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, ad_id)
);

-- Sign-in without passwords: buyers get a 6-digit email code or use their license key.
-- Never edit this file after it has been deployed. Add a new migration instead.

CREATE TABLE buyers (
  email        text PRIMARY KEY,                 -- lower-case, the email used at checkout
  license_key  text NOT NULL UNIQUE,             -- EC-XXXX-XXXX-XXXX, sent in the receipt email
  source       text NOT NULL DEFAULT 'stripe',   -- 'stripe' or 'manual'
  stripe_id    text UNIQUE,                      -- Stripe checkout session ID, so a webhook retry is ignored
  stripe_payment_intent text UNIQUE,             -- used to remove access after a refund or chargeback
  amount_cents integer,
  currency     text,
  revoked      boolean NOT NULL DEFAULT false,   -- set true after a refund or chargeback to remove access
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE login_codes (
  id         bigserial PRIMARY KEY,
  email      text NOT NULL REFERENCES buyers(email) ON DELETE CASCADE,
  code_hash  text NOT NULL,                      -- sha256 of the code + AUTH_SECRET; the code itself is never stored
  attempts   integer NOT NULL DEFAULT 0,
  used       boolean NOT NULL DEFAULT false,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX login_codes_email_idx ON login_codes(email, created_at DESC);

CREATE TABLE sessions (
  token_hash   text PRIMARY KEY,                 -- sha256 of the cookie value
  email        text NOT NULL REFERENCES buyers(email) ON DELETE CASCADE,
  method       text NOT NULL,                    -- 'code' or 'license'
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL
);
CREATE INDEX sessions_email_idx ON sessions(email, created_at DESC);

-- Failed sign-in attempts per IP, for rate limiting.
CREATE TABLE auth_attempts (
  id         bigserial PRIMARY KEY,
  ip         text NOT NULL,
  kind       text NOT NULL,                      -- 'send-code', 'verify' or 'license'
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX auth_attempts_ip_idx ON auth_attempts(ip, kind, created_at DESC);

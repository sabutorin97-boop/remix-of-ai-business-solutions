BEGIN;

CREATE TABLE profi_market.password_credentials (
  customer_id uuid PRIMARY KEY REFERENCES profi_market.customers(id),
  login text NOT NULL UNIQUE CHECK (login ~ '^[a-z0-9][a-z0-9_.-]{2,31}$'),
  verifier text NOT NULL CHECK (verifier ~ '^[a-f0-9]{32}:[a-f0-9]{64}$'),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 8),
  window_ends_at timestamptz NOT NULL DEFAULT now()
);

REVOKE ALL ON TABLE profi_market.password_credentials FROM PUBLIC;
COMMIT;

BEGIN;

CREATE TABLE profi_market.purchase_email_send_limits (
  bucket text PRIMARY KEY,
  window_start timestamptz NOT NULL,
  sent integer NOT NULL CHECK (sent > 0)
);

CREATE FUNCTION profi_market.save_purchase_email_code(address text, challenge uuid, code_digest text)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $save$
DECLARE
  target_customer uuid;
  now_at timestamptz := now();
  hour_start timestamptz := date_trunc('hour', now_at);
  minute_start timestamptz := date_trunc('minute', now_at);
BEGIN
  SELECT email.customer_id INTO target_customer
    FROM profi_market.verified_customer_emails AS email
    WHERE email.email = address AND EXISTS (
      SELECT 1 FROM profi_market.orders AS purchase
      JOIN profi_market.payments AS payment ON payment.order_id = purchase.id
      WHERE purchase.customer_id = email.customer_id AND purchase.status = 'paid'
        AND payment.provider = 'monecle' AND payment.status = 'paid'
        AND starts_with(purchase.checkout_key, 'monecle-catalog-')
    );
  IF target_customer IS NULL THEN RETURN false; END IF;

  -- Коды по всем адресам используют общий лимит отправки.
  PERFORM pg_advisory_xact_lock(hashtextextended('profi_market.purchase_email_send_limits', 0));
  IF EXISTS (
    SELECT 1 FROM profi_market.purchase_email_send_limits
    WHERE (bucket = 'all' AND window_start = minute_start AND sent >= 12)
       OR (bucket = target_customer::text AND window_start = hour_start AND sent >= 3)
  ) THEN RETURN false; END IF;

  IF NOT profi_market.save_email_code(address, challenge, code_digest) THEN RETURN false; END IF;
  INSERT INTO profi_market.purchase_email_send_limits AS current_limit(bucket, window_start, sent)
    VALUES ('all', minute_start, 1), (target_customer::text, hour_start, 1)
    ON CONFLICT (bucket) DO UPDATE SET
      sent = CASE WHEN current_limit.window_start = EXCLUDED.window_start THEN current_limit.sent + 1 ELSE 1 END,
      window_start = EXCLUDED.window_start;
  RETURN true;
END;
$save$;

REVOKE ALL ON TABLE profi_market.purchase_email_send_limits FROM PUBLIC;
REVOKE ALL ON FUNCTION profi_market.save_purchase_email_code(text, uuid, text) FROM PUBLIC;
COMMIT;

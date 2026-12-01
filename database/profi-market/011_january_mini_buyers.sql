BEGIN;

-- Связь между проверенным Telegram user.id и существующим покупателем.
-- OIDC sub и user.id связываются доверенным оператором после проверки личности.
CREATE TABLE profi_market.telegram_mini_buyers (
  telegram_user_id bigint PRIMARY KEY CHECK (telegram_user_id > 0),
  customer_id uuid NOT NULL UNIQUE REFERENCES profi_market.customers(id)
);
REVOKE ALL ON TABLE profi_market.telegram_mini_buyers FROM PUBLIC;

COMMIT;

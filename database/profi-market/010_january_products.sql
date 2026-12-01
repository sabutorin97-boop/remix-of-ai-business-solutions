BEGIN;

INSERT INTO profi_market.products(sku, name, price_minor)
VALUES ('january-reset', 'Январь с любого дня', 199000),
       ('wish-map', 'Карта желаний', 149900);

CREATE OR REPLACE FUNCTION profi_market.create_checkout_with_inputs(
  authenticated_subject text, request_key text, requested_skus text[], inputs jsonb
) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $checkout$
DECLARE
  purchase_id uuid;
  purchase_status text;
  stored_inputs jsonb;
  input_skus text[];
BEGIN
  IF inputs IS NULL OR jsonb_typeof(inputs) <> 'object' OR octet_length(inputs::text) > 147456 THEN
    RAISE EXCEPTION 'Некорректный пакет анкет' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT array_agg(key ORDER BY key) INTO input_skus FROM jsonb_each(inputs);
  IF input_skus IS NULL OR input_skus IS DISTINCT FROM ARRAY(
    SELECT sku FROM unnest(requested_skus) AS selected(sku) ORDER BY sku
  ) OR EXISTS (
    SELECT FROM jsonb_each(inputs)
    WHERE key NOT IN ('reactive-ai', 'ai-radar', 'january-reset', 'wish-map') OR jsonb_typeof(value) <> 'object'
  ) THEN
    RAISE EXCEPTION 'Анкеты должны совпадать с товарами заказа' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  purchase_id := profi_market.create_verified_checkout(authenticated_subject, request_key, requested_skus);
  SELECT status INTO purchase_status FROM profi_market.orders WHERE id = purchase_id FOR UPDATE;
  SELECT jsonb_object_agg(sku, payload) INTO stored_inputs
    FROM profi_market.product_inputs WHERE order_id = purchase_id;
  IF stored_inputs = inputs THEN RETURN purchase_id; END IF;
  IF stored_inputs IS NOT NULL OR purchase_status <> 'pending' THEN
    RAISE EXCEPTION 'Анкеты заказа уже зафиксированы' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  INSERT INTO profi_market.product_inputs(order_id, sku, payload)
    SELECT purchase_id, key, value FROM jsonb_each(inputs);
  RETURN purchase_id;
END;
$checkout$;

COMMIT;

import postgres from "postgres";

const database = process.env.PROFI_DATABASE_URL ?? "";
const subject = process.env.PROFI_MONECLE_CONTROL_SUBJECT;
const url = new URL(database);
if (!subject || url.hostname !== "127.0.0.1" || url.pathname !== "/profi_market_test" ||
    !["postgres:", "postgresql:"].includes(url.protocol)) {
  throw new Error("Укажите покупателя и локальную базу profi_market_test");
}

const sql = postgres(database, { max: 1, connect_timeout: 5, prepare: false });
try {
  const orderId = await sql.begin(async transaction => {
    const [buyer] = await transaction.unsafe<{ id: string; status: string }[]>(`
      SELECT id FROM profi_market.customers WHERE auth_subject = $1 FOR UPDATE
    `, [subject]);
    if (!buyer) throw new Error("Тестовый покупатель не найден");
    const [existing] = await transaction.unsafe<{ id: string; status: string }[]>(`
      SELECT id FROM profi_market.orders
      WHERE customer_id = $1 AND checkout_key = 'monecle-control-100'
    `, [buyer.id]);
    if (existing) return existing.id;
    const [order] = await transaction.unsafe<{ id: string; status: string }[]>(`
      INSERT INTO profi_market.orders(customer_id, checkout_key, gross_minor)
      VALUES ($1, 'monecle-control-100', 10000) RETURNING id
    `, [buyer.id]);
    await transaction.unsafe<{ id: string; status: string }[]>(`
      INSERT INTO profi_market.order_items(order_id, sku, name_snapshot, quantity, unit_minor)
      VALUES ($1, 'wish-map', 'Карта желаний', 1, 10000)
    `, [order.id]);
    await transaction.unsafe<{ id: string; status: string }[]>(`
      INSERT INTO profi_market.product_inputs(order_id, sku, payload)
      VALUES ($1, 'wish-map', '{}'::jsonb)
    `, [order.id]);
    return order.id;
  });
  console.log(orderId);
} finally {
  await sql.end({ timeout: 3 });
}

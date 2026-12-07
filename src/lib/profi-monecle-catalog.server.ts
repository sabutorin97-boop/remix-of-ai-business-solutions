import { createHash } from "node:crypto";
import { getProfiDatabase } from "./profi-checkout-runtime.server";
import { januaryProducts, type JanuarySku } from "./january-products";
import { readMonecleOrder } from "./profi-monecle-pay.server";
import { safeSignatureEqual } from "./profi-payment-contract.server";
import { createPostgresProductWorkerStore, fulfillNextProductOrder } from "./profi-product-worker.server";

const cards = new Map<string, JanuarySku>([["101936", "wish-map"], ["101938", "january-reset"]]);
const response = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });

async function readForm(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const bytes = new Uint8Array(32768);
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return new URLSearchParams(new TextDecoder().decode(bytes.subarray(0, length)));
      if (length + value.length > bytes.length) {
        void reader.cancel().catch(() => {});
        return null;
      }
      bytes.set(value, length);
      length += value.length;
    }
  } finally { reader.releaseLock(); }
}

type ReadOrder = typeof readMonecleOrder;

export function createMonecleCatalogHandler(readOrder: ReadOrder = readMonecleOrder) {
  return async (request: Request) => {
    if (process.env.PROFI_MONECLE_CATALOG_TEST_ENABLED !== "1") return response(404);
    const key = process.env.PROFI_MONECLE_API_KEY;
    const seller = process.env.PROFI_MONECLE_SELLER_ID;
    if (!key || !seller) return response(503);
    if (request.headers.get("content-type")?.split(";")[0] !== "application/x-www-form-urlencoded") return response(415);
    try {
      const form = await readForm(request);
      if (!form) return response(413);
      const secrets = form.getAll("secret");
      if (secrets.length !== 1 || !safeSignatureEqual(key, secrets[0])) return response(403);
      const type = form.get("type");
      if (type === "new_order") return response(200);
      const externalIds = form.getAll("order[order_id]");
      if (externalIds.length !== 1 || !/^\d{1,20}$/.test(externalIds[0])) return response(400);
      const orderId = externalIds[0];

      const dbUrl = new URL(process.env.PROFI_DATABASE_URL ?? "");
      if (dbUrl.hostname !== "127.0.0.1" || dbUrl.pathname !== "/profi_market_test") return response(503);
      const sql = getProfiDatabase();
      if (type !== "paid_order") {
        // Отмена и возврат требуют подтверждения суммы и отдельной обработки.
        const [known] = await sql`SELECT 1 FROM profi_market.payments WHERE provider='monecle' AND external_id=${orderId}`;
        return response(known ? 503 : 200);
      }
      const order = await readOrder(seller, key, orderId);
      const sku = order.productIds.length === 1 ? cards.get(order.productIds[0]) : undefined;
      if (!sku) return response(order.productIds.some(id => cards.has(id)) ? 422 : 200);
      const product = januaryProducts[sku];
      const amountMinor = product.price * 100;
      const email = order.buyerEmail?.trim().toLowerCase();
      if (!order.fullyPaid || !order.amountMatches || order.totalMinor !== amountMinor ||
          !email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return response(409);
      const subject = "monecle-email:" + createHash("sha256").update(email).digest("hex");
      const localId = await sql.begin(async transaction => {
        await transaction.unsafe("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", ["monecle-order:" + orderId]);
        const [existing] = await transaction.unsafe<{ order_id: string }[]>(`
          SELECT order_id FROM profi_market.payments WHERE provider='monecle' AND external_id=$1
        `, [orderId]);
        if (existing) return existing.order_id;
        await transaction.unsafe("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [subject]);
        const [linked] = await transaction.unsafe<{ customer_id: string }[]>(`
          SELECT customer_id FROM profi_market.verified_customer_emails WHERE email=$1
        `, [email]);
        let customerId = linked?.customer_id;
        if (!customerId) {
          const [customer] = await transaction.unsafe<{ id: string }[]>(`
            INSERT INTO profi_market.customers(auth_subject) VALUES ($1) RETURNING id
          `, [subject]);
          customerId = customer.id;
          await transaction.unsafe(`
            INSERT INTO profi_market.verified_customer_emails(email,customer_id) VALUES ($1,$2::uuid)
          `, [email, customerId]);
        }
        const [local] = await transaction.unsafe<{ id: string }[]>(`
          INSERT INTO profi_market.orders(customer_id,gross_minor,checkout_key)
          VALUES ($1::uuid,$2,$3) RETURNING id
        `, [customerId, amountMinor, "monecle-catalog-" + orderId]);
        await transaction.unsafe(`
          INSERT INTO profi_market.order_items(order_id,sku,name_snapshot,quantity,unit_minor)
          VALUES ($1::uuid,$2,$3,1,$4)
        `, [local.id, sku, product.name, amountMinor]);
        await transaction.unsafe(`
          INSERT INTO profi_market.product_inputs(order_id,sku,payload) VALUES ($1::uuid,$2,'{}'::jsonb)
        `, [local.id, sku]);
        await transaction.unsafe(`
          INSERT INTO profi_market.payments(order_id,provider,external_id,amount_minor)
          VALUES ($1::uuid,'monecle',$2,$3)
        `, [local.id, orderId, amountMinor]);
        await transaction.unsafe(`
          SELECT profi_market.settle_verified_payment($1::uuid,'monecle',$2,$3,$4)
        `, [local.id, "catalog-paid:" + orderId, orderId, amountMinor]);
        return local.id;
      });

      const ready = async () => Boolean((await sql`
        SELECT 1 FROM profi_market.product_results WHERE order_id=${localId}::uuid AND sku=${sku}
      `)[0]);
      if (!(await ready())) await fulfillNextProductOrder(createPostgresProductWorkerStore(sql));
      return response(await ready() ? 200 : 503);
    } catch { return response(503); }
  };
}

export const handleMonecleCatalog = createMonecleCatalogHandler();

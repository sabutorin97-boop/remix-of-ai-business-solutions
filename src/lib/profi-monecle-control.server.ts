import { createMoneclePaymentForm, readMonecleOrder, verifyMoneclePaySignature } from "./profi-monecle-pay.server";
import { getProfiDatabase } from "./profi-checkout-runtime.server";
import { isProfiJson, readProfiJson } from "./profi-json.server";
import { createSessionVerifier } from "./profi-session.server";

import { createPostgresProductWorkerStore, fulfillNextProductOrder } from "./profi-product-worker.server";

const amountMinor = 10000;
const headers = { "Cache-Control": "no-store" };
const reply = (status: number) => new Response(null, { status, headers });

export async function handleMonecleControl(request: Request) {
  if (process.env.PROFI_MONECLE_CONTROL_ENABLED !== "1") return reply(404);

  const orderId = process.env.PROFI_MONECLE_CONTROL_ORDER ?? "";
  const buyerEmail = process.env.PROFI_MONECLE_CONTROL_EMAIL ?? "";
  const sellerId = process.env.PROFI_MONECLE_SELLER_ID ?? "";
  const key = process.env.PROFI_MONECLE_API_KEY ?? "";
  const origin = process.env.PROFI_CHECKOUT_ORIGIN ?? "";
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(orderId) ||
      !/^\d+$/.test(sellerId) || !key || !buyerEmail || !origin.startsWith("https://")) return reply(503);

  const productId = "profi-control-" + orderId;
  try {
    const databaseUrl = new URL(process.env.PROFI_DATABASE_URL ?? "");
    if (databaseUrl.hostname !== "127.0.0.1" || databaseUrl.pathname !== "/profi_market_test") return reply(503);
    const sql = getProfiDatabase();

    if (request.method === "GET") {
      const session = await createSessionVerifier(async (statement, [hash]) => ({
        rows: await sql.unsafe<{ auth_subject: string }[]>(statement, [hash]),
      }))(request);
      if (!session) return reply(401);
      const [order] = await sql`
        SELECT orders.id FROM profi_market.orders
        JOIN profi_market.customers ON customers.id = orders.customer_id
        WHERE orders.id = ${orderId}::uuid AND customers.auth_subject = ${session.subject}
          AND orders.checkout_key = 'monecle-control-100' AND orders.status = 'pending' AND orders.payable_minor = ${amountMinor}
      `;
      if (!order) return reply(404);
      const form = createMoneclePaymentForm({
        sellerId, key, origin, buyerEmail, buyerName: "Сергей",
        productId, productName: "Карта желаний", amountMinor,
      });
      const escape = (value: string) => value.replaceAll("&", "&amp;").replaceAll('"', "&quot;")
        .replaceAll("<", "&lt;").replaceAll(">", "&gt;");
      const fields = Object.entries(form.fields).map(([name, value]) =>
        '<input type="hidden" name="' + escape(name) + '" value="' + escape(value) + '">').join("");
      return new Response('<!doctype html><html lang="ru"><meta charset="utf-8"><title>Контрольная оплата</title>' +
        '<h1>Карта желаний</h1><p>Контрольный заказ · 100 ₽</p><form method="post" action="' +
        escape(form.action) + '">' + fields + '<button>Перейти к оплате 100 ₽</button></form></html>', {
        headers: { ...headers, "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy": "default-src 'none'; form-action https://monecle.com; frame-ancestors 'none'",
          "Referrer-Policy": "no-referrer" },
      });
    }

    if (!isProfiJson(request)) return reply(415);
    const parsed = await readProfiJson(request);
    if ("error" in parsed) return reply(parsed.error);
    if (!verifyMoneclePaySignature(parsed.value, key)) return reply(403);
    const event = parsed.value as Record<string, unknown>;
    if (event.type !== "purchase" || event.status !== "success" ||
        String(event.user_id) !== sellerId || event.external_good_id !== productId ||
        typeof event.buyer_email !== "string" || event.buyer_email.toLowerCase() !== buyerEmail.toLowerCase() ||
        !/^\d+$/.test(String(event.order_id))) return reply(422);

    const externalId = String(event.order_id);
    const payment = await readMonecleOrder(sellerId, key, externalId);
    // Для контрольной формы рассрочка выключена. Сумму заказа сверяем отдельно от суммы после удержаний.
    if (!payment.fullyPaid || !payment.amountMatches || payment.totalMinor !== amountMinor ||
        payment.buyerEmail?.toLowerCase() !== buyerEmail.toLowerCase()) return reply(409);

    const settled = await sql.begin(async transaction => {
      const [order] = await transaction.unsafe<{ id: string; status: string }[]>(`
        SELECT status FROM profi_market.orders
        WHERE id = $1::uuid AND checkout_key = 'monecle-control-100' AND payable_minor = $2 FOR UPDATE
      `, [orderId, amountMinor]);
      if (!order) return false;
      if (order.status === "paid") {
        const [existing] = await transaction.unsafe<{ id: string; status: string }[]>(`
          SELECT id FROM profi_market.payments
          WHERE order_id = $1::uuid AND provider = 'monecle'
            AND external_id = $2 AND status = 'paid'
        `, [orderId, externalId]);
        return Boolean(existing);
      }
      if (order.status !== "pending") return false;
      await transaction.unsafe<{ id: string; status: string }[]>(`
        INSERT INTO profi_market.payments(order_id, provider, external_id, amount_minor)
        VALUES ($1::uuid, 'monecle', $2, $3)
      `, [orderId, externalId, amountMinor]);
      await transaction.unsafe<{ id: string; status: string }[]>(`
        SELECT profi_market.settle_verified_payment(
          $1::uuid, 'monecle', $2, $3, $4
        )
      `, [orderId, "control:" + externalId, externalId, amountMinor]);
      return true;
    });
    if (!settled) return reply(409);
    const ready = async () => {
      const [result] = await sql`
        SELECT 1 FROM profi_market.product_results WHERE order_id = ${orderId}::uuid AND sku = 'wish-map'
      `;
      return Boolean(result);
    };
    if (await ready()) return reply(204);
    await fulfillNextProductOrder(createPostgresProductWorkerStore(sql));
    return reply(await ready() ? 204 : 503);
  } catch {
    return reply(503);
  }
}

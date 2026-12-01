import { createFileRoute } from "@tanstack/react-router";
import { getProfiDatabase } from "@/lib/profi-checkout-runtime.server";
import { readProfiJson, isProfiJson } from "@/lib/profi-json.server";
import { createSessionIssuer, createSessionVerifier } from "@/lib/profi-session.server";
import { verifiedMiniAppUser } from "@/lib/january-mini-auth.server";
import { seasonalWorkbook } from "@/lib/january-materials.server";
import { isJanuarySku } from "@/lib/january-products";

const headers = { "Cache-Control": "no-store" };
const reply = (status: number, data: object) => Response.json(data, { headers, status });
const disabled = () => new Response(null, { headers, status: 404 });

export const Route = createFileRoute("/api/january-app")({
  server: { handlers: {
    GET: async ({ request }) => {
      if (process.env.PROFI_JANUARY_APP_ENABLED !== "1") return disabled();
      try {
        const sql = getProfiDatabase();
        const verify = createSessionVerifier(async (statement, args) => ({
          rows: await sql.unsafe<{ auth_subject: string }[]>(statement, args),
        }));
        const buyer = await verify(request);
        if (!buyer) return reply(401, { error: "sign_in_required" });
        const rows = await sql<{ sku: string; order_id: string }[]>`
          SELECT DISTINCT ON (material.sku) material.sku, material.order_id
          FROM profi_market.product_results AS material
          JOIN profi_market.orders AS purchase ON purchase.id = material.order_id
          JOIN profi_market.customers AS customer ON customer.id = purchase.customer_id
          WHERE customer.auth_subject = ${buyer.subject}
            AND purchase.status = 'paid' AND material.sku IN ('january-reset', 'wish-map')
          ORDER BY material.sku, purchase.created_at DESC, purchase.id DESC
        `;
        return reply(200, {
          books: rows.flatMap(({ sku, order_id }) => isJanuarySku(sku) ? [{ ...seasonalWorkbook(sku), orderId: order_id }] : []),
        });
      } catch {
        return reply(503, { error: "library_unavailable" });
      }
    },
    POST: async ({ request }) => {
      if (process.env.PROFI_JANUARY_APP_ENABLED !== "1" || process.env.PROFI_JANUARY_MINI_ENABLED !== "1") return disabled();
      try {
        const configured = process.env.PROFI_CHECKOUT_ORIGIN;
        const token = process.env.PROFI_JANUARY_MINI_BOT_TOKEN;
        if (!configured || !token) return reply(503, { error: "sign_in_unavailable" });
        const origin = new URL(configured);
        if (origin.protocol !== "https:" && !(origin.protocol === "http:" && origin.hostname === "127.0.0.1")) {
          return reply(503, { error: "sign_in_unavailable" });
        }
        if (request.headers.get("origin") !== origin.origin) return reply(403, { error: "invalid_origin" });
        if (!isProfiJson(request)) return reply(415, { error: "invalid_input" });
        const body = await readProfiJson(request, 8192);
        if ("error" in body) return reply(body.error, { error: "invalid_input" });
        const value = body.value;
        const telegramId = value && typeof value === "object" && "initData" in value && typeof value.initData === "string"
          ? verifiedMiniAppUser(value.initData, token) : null;
        if (!telegramId) return reply(401, { error: "invalid_telegram_session" });
        const sql = getProfiDatabase();
        const [buyer] = await sql<{ auth_subject: string }[]>`
          SELECT customer.auth_subject
          FROM profi_market.telegram_mini_buyers AS mini
          JOIN profi_market.customers AS customer ON customer.id = mini.customer_id
          WHERE mini.telegram_user_id = ${telegramId}::bigint
        `;
        if (!buyer) return reply(401, { error: "buyer_not_linked" });
        const issue = createSessionIssuer(async (statement, args) => ({
          rows: await sql.unsafe<{ token_hash: string }[]>(statement, args),
        }));
        const cookie = await issue(buyer.auth_subject);
        if (!cookie) return reply(401, { error: "buyer_not_linked" });
        return Response.json({ authenticated: true }, { headers: { ...headers, "Set-Cookie": cookie } });
      } catch {
        return reply(503, { error: "sign_in_unavailable" });
      }
    },
  } },
});

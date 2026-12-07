import { isProfiEmailLoginEnabled } from "@/lib/profi-email-runtime.server";
import { createFileRoute } from "@tanstack/react-router";
import { getProfiDatabase } from "@/lib/profi-checkout-runtime.server";
import { createPasswordLoginHandler } from "@/lib/profi-password.server";
import { createSessionIssuer, createSessionVerifier, sessionHash } from "@/lib/profi-session.server";

async function handle(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  if (process.env.PROFI_PASSWORD_LOGIN_ENABLED !== "1") return new Response(null, { status: 404, headers });
  try {
    const origin = new URL(process.env.PROFI_CHECKOUT_ORIGIN ?? "");
    if (origin.protocol !== "https:" && !(origin.protocol === "http:" && origin.hostname === "127.0.0.1")) {
      throw new Error("Для входа нужен HTTPS");
    }
    const sql = getProfiDatabase();
    const verify = createSessionVerifier(async (statement, args) => ({
      rows: await sql.unsafe<{ auth_subject: string }[]>(statement, args),
    }));
    return await createPasswordLoginHandler(origin.origin, {
      authorize: async current => Boolean(await verify(current)),
      async replace(current, login, verifier) {
        const hash = sessionHash(current);
        if (!hash) return "expired";
        try {
          return await sql.begin(async transaction => {
            const [buyer] = await transaction.unsafe<{ id: string }[]>(`
              SELECT customer.id FROM profi_market.customers AS customer
              JOIN profi_market.sessions AS session ON session.customer_id = customer.id
              WHERE session.token_hash = $1 AND session.expires_at > now() AND session.revoked_at IS NULL
              FOR UPDATE OF customer
            `, [hash]);
            if (!buyer) return "expired" as const;
            const [stillActive] = await transaction.unsafe<{ token_hash: string }[]>(`
              SELECT token_hash FROM profi_market.sessions WHERE token_hash = $1
              AND revoked_at IS NULL AND expires_at > now() FOR UPDATE
            `, [hash]);
            if (!stillActive) return "expired" as const;
            await transaction.unsafe(`
              INSERT INTO profi_market.password_credentials(customer_id, login, verifier)
              VALUES ($1::uuid, $2, $3)
              ON CONFLICT (customer_id) DO UPDATE SET login=excluded.login, verifier=excluded.verifier,
                attempts=0, window_ends_at=now()
            `, [buyer.id, login, verifier]);
            await transaction.unsafe(`
              UPDATE profi_market.sessions SET revoked_at=now()
              WHERE customer_id = $1::uuid AND token_hash <> $2 AND revoked_at IS NULL
            `, [buyer.id, hash]);
            return "saved" as const;
          });
        } catch (error) {
          if (typeof error === "object" && error && "code" in error && error.code === "23505") return "taken";
          throw error;
        }
      },
      async attempt(login) {
        const [candidate] = await sql<{ subject: string; verifier: string }[]>`
          UPDATE profi_market.password_credentials AS credential
          SET attempts = CASE WHEN credential.window_ends_at <= now() THEN 1 ELSE credential.attempts + 1 END,
              window_ends_at = CASE WHEN credential.window_ends_at <= now()
                THEN now() + interval '15 minutes' ELSE credential.window_ends_at END
          FROM profi_market.customers AS customer
          WHERE credential.customer_id = customer.id AND credential.login = ${login}
            AND (credential.window_ends_at <= now() OR credential.attempts < 8)
          RETURNING customer.auth_subject AS subject, credential.verifier
        `;
        return candidate ?? null;
      },
      async issue(subject, verifier) {
        return await sql.begin(async transaction => {
          const [current] = await transaction.unsafe<{ id: string }[]>(`
            SELECT id FROM profi_market.customers WHERE auth_subject = $1 FOR UPDATE
          `, [subject]);
          if (!current) return null;
          const [credential] = await transaction.unsafe<{ customer_id: string }[]>(`
            SELECT customer_id FROM profi_market.password_credentials
            WHERE customer_id = $1::uuid AND verifier = $2
          `, [current.id, verifier]);
          if (!credential) return null;
          const issue = createSessionIssuer(async (statement, args) => ({
            rows: await transaction.unsafe<{ token_hash: string }[]>(statement, args),
          }));
          return issue(subject);
        });
      },
    })(request);
  } catch {
    return Response.json({ error: "password_login_unavailable" }, { status: 503, headers });
  }
}

export const Route = createFileRoute("/api/profi-login/password")({
  server: { handlers: {
    GET: () => process.env.PROFI_PASSWORD_LOGIN_ENABLED === "1"
      ? Response.json({ recovery: isProfiEmailLoginEnabled() }, { headers: { "Cache-Control": "no-store" } })
      : new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } }),
    POST: ({ request }) => handle(request),
    PUT: ({ request }) => handle(request),
  } },
});

import nodemailer from "nodemailer";
import { getProfiDatabase } from "./profi-checkout-runtime.server";
import { createEmailCodeService, createPostgresEmailCodeStore } from "./profi-email-code.server";
import { createEmailLoginHandler } from "./profi-email-login.server";
import { createSessionIssuer } from "./profi-session.server";

let handler: ReturnType<typeof createEmailLoginHandler> | undefined;

export function isProfiEmailLoginEnabled() {
  return process.env.PROFI_EMAIL_TEST_ENABLED === "1" || process.env.PROFI_PURCHASE_EMAIL_ENABLED === "1";
}

export async function handleEmailLogin(request: Request, step: "request" | "confirm") {
  const headers = { "Cache-Control": "no-store" };
  if (!isProfiEmailLoginEnabled()) {
    return new Response(null, { status: 404, headers });
  }
  try {
    if (!handler) {
      const testMode = process.env.PROFI_EMAIL_TEST_ENABLED === "1";
      const {
        PROFI_CHECKOUT_ORIGIN: origin,
        PROFI_EMAIL_CODE_SECRET: secret,
        PROFI_EMAIL_TEST_RECIPIENT: recipient,
        PROFI_EMAIL_SMTP_HOST: host,
        PROFI_EMAIL_SMTP_USER: user,
        PROFI_EMAIL_SMTP_PASSWORD: pass,
      } = process.env;
      const port = Number(process.env.PROFI_EMAIL_SMTP_PORT ?? "465");
      if (!origin || new URL(origin).protocol !== "https:" || !secret || (testMode && !recipient)
        || !host || !user || !pass || (port !== 465 && port !== 587)) {
        throw new Error("Почтовый вход не настроен");
      }
      const tunnel = process.env.PROFI_EMAIL_TEST_SMTP_TUNNEL_PORT;
      if (tunnel && (!testMode || !recipient || host !== "smtp.gmail.com" || port !== 465 ||
          !/^\d{4,5}$/.test(tunnel) || Number(tunnel) < 1024 || Number(tunnel) > 65535 ||
          new URL(origin).hostname !== "localhost" || user.trim().toLowerCase() !== recipient.trim().toLowerCase())) {
        throw new Error("Проброс Gmail разрешён только для теста с отправкой на тот же ящик");
      }
      const allowed = recipient?.trim().toLowerCase();
      const sql = getProfiDatabase();
      const store = createPostgresEmailCodeStore(async (statement, parameters) =>
        sql.unsafe<{ saved?: boolean; subject?: string | null }[]>(statement, parameters)
      );
      const smtp = nodemailer.createTransport({
        host: tunnel ? "127.0.0.1" : host, port: tunnel ? Number(tunnel) : port,
        secure: port === 465, requireTLS: true,
        tls: tunnel ? { servername: host } : undefined,
        auth: { user, pass },
        connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 8000,
      });
      const emailCode = createEmailCodeService({
        secret,
        async save(input) {
          if (allowed && input.email !== allowed) return false;
          if (testMode) return store.save(input);
          const [result] = await sql<{ saved: boolean }[]>`
            SELECT profi_market.save_purchase_email_code(${input.email}, ${input.id}::uuid, ${input.digest}) AS saved
          `;
          return result?.saved === true;
        },
        consume: store.consume,
        issue: createSessionIssuer(async (statement, parameters) => ({
          rows: await sql.unsafe<{ token_hash: string }[]>(statement, parameters),
        })),
        async send(email, code) {
          try {
            await smtp.sendMail({
              from: user, to: email, subject: testMode ? "Тестовый код входа в Profi Market" : "Код входа в Profi Market",
              text: `Ваш одноразовый код: ${code}. Он действует 10 минут.`,
            });
          } catch (error) {
            if (testMode) throw error;
            console.error("Не удалось отправить код входа покупателя");
          }
        },
      });
      handler = createEmailLoginHandler({ origin, ...emailCode });
    }
    return await handler(request, step);
  } catch {
    return Response.json({ error: "email_login_unavailable" }, { status: 503, headers });
  }
}

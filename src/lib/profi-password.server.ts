import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { isProfiJson, readProfiJson } from "./profi-json.server";

const form = z.object({
  login: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9_.-]{2,31}$/),
  password: z.string().min(12).max(128),
}).strict();

const dummy = "0".repeat(32) + ":" + "0".repeat(64);

function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, Buffer.from(salt, "hex"), 32, { N: 32768, r: 8, p: 1, maxmem: 67108864 },
      (error, value) => error ? reject(error) : resolve(value));
  });
}

export async function makePasswordVerifier(password: string) {
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + (await derive(password, salt)).toString("hex");
}

export async function matchesPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(":");
  return timingSafeEqual(await derive(password, salt), Buffer.from(hash, "hex"));
}

type PasswordStore = {
  authorize(request: Request): Promise<boolean>;
  replace(request: Request, login: string, verifier: string): Promise<"saved" | "taken" | "expired">;
  attempt(login: string): Promise<{ subject: string; verifier: string } | null>;
  issue(subject: string, verifier: string): Promise<string | null>;
};

export function createPasswordLoginHandler(origin: string, store: PasswordStore) {
  return async (request: Request) => {
    const headers = new Headers({ "Cache-Control": "no-store" });
    const reply = (status: number, body: object) => Response.json(body, { status, headers });
    if (request.method !== "POST" && request.method !== "PUT") return reply(405, { error: "method_not_allowed" });
    if (request.headers.get("origin") !== origin) return reply(403, { error: "invalid_origin" });
    if (!isProfiJson(request)) return reply(415, { error: "invalid_input" });
    try {
      if (request.method === "PUT" && !await store.authorize(request)) {
        return reply(401, { error: "sign_in_required" });
      }
      const body = await readProfiJson(request);
      if ("error" in body) return reply(body.error, { error: "invalid_input" });
      const decoded = form.safeParse(body.value);
      if (!decoded.success) return reply(400, { error: "invalid_input" });
      const { login, password } = decoded.data;
      if (request.method === "PUT") {
        const outcome = await store.replace(request, login, await makePasswordVerifier(password));
        if (outcome === "taken") return reply(409, { error: "login_unavailable" });
        if (outcome === "expired") return reply(401, { error: "sign_in_required" });
        return reply(200, { saved: true });
      }
      const record = await store.attempt(login);
      const valid = await matchesPassword(password, record?.verifier ?? dummy);
      if (!record || !valid) return reply(401, { error: "invalid_credentials" });
      const cookie = await store.issue(record.subject, record.verifier);
      if (!cookie) return reply(401, { error: "invalid_credentials" });
      headers.set("Set-Cookie", cookie);
      return reply(200, { authenticated: true });
    } catch {
      return reply(503, { error: "password_login_unavailable" });
    }
  };
}

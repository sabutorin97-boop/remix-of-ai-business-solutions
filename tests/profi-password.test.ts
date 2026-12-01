import assert from "node:assert/strict";
import { it } from "node:test";
import { createPasswordLoginHandler, makePasswordVerifier, matchesPassword } from "../src/lib/profi-password.server";

const origin = "https://shop.example.test";
const fixture = { login: "Buyer-01", password: "fictional test password" };
const input = (method: string, value: unknown, from = origin) => new Request(origin, {
  method, headers: { origin: from, "Content-Type": "application/json" }, body: JSON.stringify(value),
});

it("хеширует пароль с солью и выдаёт сессию только при совпадении", async () => {
  const verifier = await makePasswordVerifier(fixture.password);
  assert.notEqual(verifier, await makePasswordVerifier(fixture.password));
  assert.equal(await matchesPassword(fixture.password, verifier), true);
  let canTry = true;
  const handler = createPasswordLoginHandler(origin, {
    authorize: async () => false,
    replace: async () => assert.fail(),
    attempt: async login => {
      assert.equal(login, "buyer-01");
      return canTry ? { subject: "existing-buyer", verifier } : null;
    },
    issue: async subject => {
      assert.equal(subject, "existing-buyer");
      return "__Host-profi_session=test; Secure; HttpOnly; Path=/";
    },
  });
  const result = await handler(input("POST", fixture));
  assert.equal(result.status, 200);
  assert.match(result.headers.get("set-cookie")!, /HttpOnly/);
  assert.equal((await handler(input("POST", { ...fixture, password: "another incorrect password" }))).status, 401);
  canTry = false;
  assert.equal((await handler(input("POST", fixture))).status, 401);
});

it("смена пароля требует действующей сессии и запроса с адреса магазина", async () => {
  let authenticated = false;
  const handler = createPasswordLoginHandler(origin, {
    authorize: async () => authenticated,
    replace: async (_, login, verifier) => {
      assert.equal(login, "buyer-01");
      assert(await matchesPassword(fixture.password, verifier));
      return "saved";
    },
    issue: async () => assert.fail(),
    attempt: async () => assert.fail(),
  });
  assert.equal((await handler(input("PUT", fixture))).status, 401);
  authenticated = true;
  assert.equal((await handler(input("PUT", fixture, "https://other.example.test"))).status, 403);
  assert.equal((await handler(input("PUT", { ...fixture, password: "short" }))).status, 400);
  assert.equal((await handler(input("PUT", fixture))).status, 200);
});

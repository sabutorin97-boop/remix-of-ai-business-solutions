import assert from "node:assert/strict";
import { it } from "node:test";
import { seasonalProductHtml } from "../src/lib/january-materials.server";
import { fulfillNextProductOrder } from "../src/lib/profi-product-worker.server";
import { createAccountHandler } from "../src/lib/profi-account.server";

const origin = "https://shop.example.test";
const orderId = "24af9012-1234-4321-1234-121212121212";

it("готовит два разных самостоятельных цифровых товара", async () => {
  const result = await fulfillNextProductOrder({
    claim: async () => ({ order_id: orderId, lease_token: "test-lease" }),
    items: async () => ["january-reset", "wish-map"],
    input: async () => ({}),
    save: async (_, materials) => {
      assert.equal(materials.length, 2);
      assert.match(JSON.stringify(materials[0].payload), /День 14/);
      assert.match(JSON.stringify(materials[1].payload), /Открытка к подарку/);
      return true;
    },
    retry: async () => assert.fail(),
  });
  assert.equal(result, "completed");
});

it("выдаёт сезонный файл из кабинета как вложение после проверки входа", async () => {
  const url = origin + "/api/profi-account?results=" + orderId;
  const html = seasonalProductHtml("wish-map");
  const handler = createAccountHandler({
    origin,
    verifySession: async request => request.headers.get("x-test") ? { subject: "buyer-from-session" } : null,
    load: async () => assert.fail(),
    revoke: async () => assert.fail(),
    readResults: async (subject, id) => {
      assert.deepEqual([subject, id], ["buyer-from-session", orderId]);
      return [{ sku: "wish-map", payload: { type: "workbook", html } }];
    },
  });
  assert.equal((await handler(new Request(url))).status, 401);
  const response = await handler(new Request(url, { headers: { "x-test": "fixture" } }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-disposition"), 'attachment; filename="wish-map.html"');
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(await response.text(), html);
});

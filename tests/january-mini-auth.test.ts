import { createHmac } from "node:crypto";
import assert from "node:assert/strict";
import { it } from "node:test";
import { verifiedMiniAppUser } from "../src/lib/january-mini-auth.server";

const key = "123456:local-fixture-key";
const sentAt = 1796140800;
const fields = [["auth_date", String(sentAt)], ["query_id", "fixture"], ["user", '{"id":12345}']];
const signature = createHmac("sha256", createHmac("sha256", "WebAppData").update(key).digest())
  .update(fields.map(([name, value]) => name + "=" + value).join("\n")).digest("hex");
const signed = new URLSearchParams([...fields, ["hash", signature]]).toString();

it("принимает только свежую подписанную сессию нужного Telegram-бота", () => {
  assert.equal(verifiedMiniAppUser(signed, key, sentAt * 1000), "12345");
  assert.equal(verifiedMiniAppUser(signed.replace("12345", "99999"), key, sentAt * 1000), null);
  assert.equal(verifiedMiniAppUser(signed, "другой бот", sentAt * 1000), null);
  assert.equal(verifiedMiniAppUser(signed, key, (sentAt + 301) * 1000), null);
  assert.equal(verifiedMiniAppUser(signed + "&auth_date=" + sentAt, key, sentAt * 1000), null);
});

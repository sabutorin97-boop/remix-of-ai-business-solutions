import { createHmac } from "node:crypto";
import { safeSignatureEqual } from "./profi-payment-contract.server";

function signValues(fields: Record<string, unknown>, key: string): string | null {
  const names = Object.keys(fields).filter((name) => name !== "signature").sort();
  if (names.length === 0) return null;
  const values: string[] = [];
  for (const name of names) {
    const value = fields[name];
    if (value === null || value === false) values.push("");
    else if (value === true) values.push("1");
    else if (typeof value === "string") values.push(value);
    else if (typeof value === "number" && Number.isFinite(value)) values.push(String(value));
    else return null;
  }

  return createHmac("sha256", key).update(values.join(";"), "utf8").digest("hex");
}

/** Проверяет только HMAC. Подтверждение оплаты требует отдельной сверки с заказом. */
export function verifyMoneclePaySignature(payload: unknown, key: string): boolean {
  if (!key || !payload || typeof payload !== "object" || Array.isArray(payload)) return false;

  const fields = payload as Record<string, unknown>;
  const { signature } = fields;
  if (typeof signature !== "string" || !/^[a-f0-9]{64}$/.test(signature)) return false;

  const calculated = signValues(fields, key);
  return calculated !== null && safeSignatureEqual(calculated, signature);
}

type PaymentForm = {
  sellerId: string;
  key: string;
  origin: string;
  buyerEmail: string;
  buyerName: string;
  productId: string;
  productName: string;
  amountMinor: number;
};

export function createMoneclePaymentForm(input: PaymentForm) {
  const site = new URL(input.origin);
  if (site.protocol !== "https:" || site.username || site.password || !input.key ||
      !/^\d+$/.test(input.sellerId) || !Number.isSafeInteger(input.amountMinor) ||
      input.amountMinor < 1000 || input.amountMinor > 25000000 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.buyerEmail) ||
      !/^[A-Za-z0-9_-]+$/.test(input.productId)) {
    throw new Error("Параметры оплаты MoneclePay некорректны");
  }

  const account = new URL("/profi-account", site);
  const fields = {
    buyer_email: input.buyerEmail,
    buyer_name: input.buyerName.trim(),
    good_name: input.productName.trim(),
    good_price: (input.amountMinor / 100).toFixed(2),
    installment: "0",
    success_url: new URL("?payment=returned", account).href,
    fail_url: new URL("?payment=failed", account).href,
    callback_url: new URL("/api/profi-payment/monecle", site).href,
    user_id: input.sellerId,
    external_good_id: input.productId,
  };
  if (Object.values(fields).some(value => !value || value.length > 255 || /[;\u0000-\u001f\u007f]/.test(value))) {
    throw new Error("Поля оплаты MoneclePay некорректны");
  }
  const signature = signValues(fields, input.key);
  if (!signature) throw new Error("Не удалось подписать форму оплаты");
  return { action: "https://monecle.com/payment", fields: { ...fields, signature } };
}

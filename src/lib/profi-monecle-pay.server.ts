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

function parseRubles(value: unknown): number {
  const match = (typeof value === "number" || typeof value === "string")
    ? /^(\d{1,6})(?:\.(\d{1,2}))?$/.exec(String(value))
    : null;
  if (!match) throw new Error("Сумма заказа MoneclePay не распознана");
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

// Возвращает данные для сверки. Само чтение ответа не подтверждает выдачу.
export async function readMonecleOrder(
  sellerId: string, key: string, orderId: string, send = fetch,
) {
  if (!/^\d+$/.test(sellerId) || !key || !/^\d+$/.test(orderId)) {
    throw new Error("Нужны настройки продавца и номер заказа MoneclePay");
  }
  const response = await send("https://monecle.com/api/", {
    method: "POST",
    body: new URLSearchParams({ method: "GetOrder", id: sellerId, key, order_id: orderId }),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("MoneclePay не вернул данные заказа");
  const result = await response.json();
  if (result?.status !== "ok" || String(result.order?.order_id) !== orderId) {
    throw new Error("Ответ MoneclePay не относится к ожидаемому заказу");
  }
  const order = result.order;
  const productIds: string[] = Array.isArray(order.goods)
    ? order.goods.map((item: { good_id?: unknown } | null) => String(item?.good_id)) : [];
  const totalMinor = parseRubles(order.total_price);
  const reportedMinor = parseRubles(order.result_price);
  const feesMinor = [order.service_sum, order.comission, order.callcenter_sum, order.partner1_sum, order.partner2_sum]
    .reduce<number>((sum, fee) => sum + parseRubles(fee ?? 0), 0);
  const expectedNetMinor = totalMinor - feesMinor;
  // Если API вернул целые рубли, сверяем с ожидаемой суммой, округлённой до рубля.
  const netMatches = expectedNetMinor >= 0 && (reportedMinor === expectedNetMinor ||
    (/^\d+$/.test(String(order.result_price)) && reportedMinor === Math.round(expectedNetMinor / 100) * 100));
  return {
    orderId,
    totalMinor,
    paidMinor: reportedMinor,
    feesMinor,
    amountMatches: feesMinor <= totalMinor && (reportedMinor === totalMinor || netMatches),
    fullyPaid: String(result.order.status) === "1" && String(result.order.del) === "0",
    buyerEmail: typeof result.order.email === "string" ? result.order.email : null,
    productIds,
  };
}

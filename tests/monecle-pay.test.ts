import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createMoneclePaymentForm, readMonecleOrder, verifyMoneclePaySignature } from "../src/lib/profi-monecle-pay.server";

const officialExample = {
  user_id: 123,
  buyer_email: "john@doe.com",
  buyer_name: "John Doe",
  buyer_phone: "+7 999 999 99 99",
  good_name: "Item 1",
  good_price: 99,
  installment: 1,
  success_url: "https://my-site.ru/pay/success",
  fail_url: "https://my-site.ru/pay/fail",
  callback_url: "https://my-site.ru/pay",
  external_good_id: "external_good_id-1",
  signature: "68bfb4a64f54583238363d7193b472fb13e6e6bcfe5275b2d9ebc77fe5c92f77",
};

describe("подпись MoneclePay", () => {
  it("совпадает с опубликованным примером независимо от порядка полей", () => {
    assert.equal(verifyMoneclePaySignature(officialExample, "secret"), true);
  });

  it("отклоняет изменённые данные, неверный ключ и отсутствующую подпись", () => {
    assert.equal(verifyMoneclePaySignature({ ...officialExample, good_price: 1 }, "secret"), false);
    assert.equal(verifyMoneclePaySignature(officialExample, "другой ключ"), false);
    assert.equal(verifyMoneclePaySignature({ ...officialExample, signature: null }, "secret"), false);
  });

  it("отклоняет неподдерживаемые значения и пустой ключ", () => {
    assert.equal(verifyMoneclePaySignature({ ...officialExample, buyer_name: [] }, "secret"), false);
    assert.equal(verifyMoneclePaySignature(officialExample, ""), false);
    assert.equal(verifyMoneclePaySignature(null, "secret"), false);
  });
});

it("готовит подписанную форму MoneclePay с серверной ценой в рублях", () => {
  const fields = createMoneclePaymentForm({
    sellerId: "123", key: "secret", origin: "https://shop.example.test",
    buyerEmail: "buyer@example.test", buyerName: "Тестовый покупатель",
    productId: "wish-map", productName: "Карта желаний", amountMinor: 149900,
  });
  assert.equal(fields.action, "https://monecle.com/payment");
  assert.equal(fields.fields.good_price, "1499.00");
  assert.equal(fields.fields.installment, "0");
  assert.equal(verifyMoneclePaySignature(fields.fields, "secret"), true);
  assert.throws(() => createMoneclePaymentForm({
    sellerId: "123", key: "secret", origin: "https://shop.example.test",
    buyerEmail: "buyer@example.test", buyerName: "Тест;покупатель",
    productId: "wish-map", productName: "Карта желаний", amountMinor: 149900,
  }));
});

it("читает один заказ и отличает полную стоимость от полученной суммы", async () => {
  const send: typeof fetch = async (target, options) => {
    assert.equal(target, "https://monecle.com/api/");
    assert.equal(options?.method, "POST");
    assert.equal(options?.redirect, "error");
    assert.equal((options?.body as URLSearchParams).get("order_id"), "111");
    return Response.json({status:"ok", order:{order_id:"111",total_price:"100.00",result_price:"92",service_sum:"5",comission:"3.5",callcenter_sum:"0",status:1,del:0,email:"buyer@example.test"}});
  };
  assert.deepEqual(await readMonecleOrder("123", "фиктивный", "111", send),
    {orderId:"111",totalMinor:10000,paidMinor:9200,feesMinor:850,amountMatches:true,fullyPaid:true,buyerEmail:"buyer@example.test",productIds:[]});
  const mismatch = await readMonecleOrder("123", "фиктивный", "111", async () =>
    Response.json({status:"ok", order:{order_id:"111",total_price:"100",result_price:"90",service_sum:5,comission:3.5,status:1,del:0}}));
  assert.equal(mismatch.amountMatches, false);
  await assert.rejects(readMonecleOrder("123", "фиктивный", "112", async () =>
    Response.json({status:"ok", order:{order_id:"111",total_price:"1499.00",result_price:"1499"}})));
});

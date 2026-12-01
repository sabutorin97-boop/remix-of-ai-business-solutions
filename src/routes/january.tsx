import { createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { januaryProducts, type JanuarySku } from "@/lib/january-products";
import "./january-collection.css";

const checkoutEnabled = createServerFn({ method: "GET" }).handler(async () => {
  const { isProfiAccountEnabled } = await import("@/lib/profi-account-runtime.server");
  return isProfiAccountEnabled() && process.env.PROFI_CHECKOUT_ENABLED === "1";
});

export const Route = createFileRoute("/january")({
  loader: () => checkoutEnabled(),
  head: () => ({ meta: [
    { title: "Январь с любого дня и Карта желаний" },
    { name: "description", content: "Два цифровых набора для себя и в подарок. Карта желаний и план небольших перемен на 14 дней." },
    { property: "og:title", content: "Январь с любого дня и Карта желаний" },
  ] }),
  component: JanuaryCollection,
});

const examples = {
  "january-reset": ["Хочу меньше сидеть в телефоне", "После ужина прочитаю две страницы", "Если день суматошный, начну с одной"],
  "wish-map": ["Дом и быт", "Отдых и энергия", "Отношения", "Деньги и покупки", "Творчество", "Мой обычный день"],
} as const;

function JanuaryCollection() {
  const canOrder = Route.useLoaderData();
  return <div className="january-collection">
    <nav className="january-nav" aria-label="Коллекция"><Link to="/">AI Profigrup</Link><a href="#products">Выбрать набор</a></nav>
    <header className="january-hero">
      <h1>Начать можно<br />с любого дня.</h1>
      <p>Два цифровых набора для себя и в подарок. Выберите, чего хочется, или сделайте первый шаг к тому, что уже важно.</p>
      <a href="#products">Посмотреть наборы ↓</a>
    </header>
    <div id="products" className="january-products">
      {(Object.keys(januaryProducts) as JanuarySku[]).map((sku) => {
        const product = januaryProducts[sku];
        return <article className={`january-product january-${sku}`} key={sku}>
          <div className="january-cover" aria-hidden="true">
            <div className="january-leaf">
              <strong>{product.name}</strong>
              <div>{examples[sku].map((line) => <span key={line}>{line}</span>)}</div>
            </div>
          </div>
          <div className="january-info">
            <p className="january-label">{product.label}</p>
            <h2>{product.name}</h2>
            <p>{product.promise}</p>
            <ul>{product.includes.map((item) => <li key={item}>{item}</li>)}</ul>
            <div className="january-buy">
              <strong>{product.price.toLocaleString("ru-RU")} ₽</strong>
              {canOrder
                ? <Link to="/profi-account" search={{ product: sku }}>Оформить тестовый заказ</Link>
                : <span>Скоро в продаже</span>}
            </div>
          </div>
        </article>;
      })}
    </div>
    <p className="january-format">Цифровые файлы открываются в браузере и подходят для печати. На тестовой витрине оплата отключена.</p>
  </div>;
}

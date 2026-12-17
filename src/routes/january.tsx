import { createFileRoute, Link, useRouterState } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { januaryProducts, type JanuarySku } from "@/lib/january-products";
import "./january-fonts.css";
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

const previews = {
  "january-reset": {
    heading: "Мой первый шаг",
    fields: [
      ["Какое изменение я выбираю?", "Хочу меньше сидеть в телефоне по вечерам."],
      ["Что я сделаю за 5–10 минут?", "После ужина оставлю телефон в другой комнате и открою книгу."],
      ["Что сделаю за две минуты, если день пойдёт иначе?", "Прочитаю две страницы."],
    ],
  },
  "wish-map": {
    heading: "Шесть сфер жизни",
    fields: [
      ["Дом и быт", "Что дома сделает обычный день удобнее или приятнее?"],
      ["Отдых и энергия", "От какого отдыха у меня действительно прибавляется сил?"],
      ["Отношения", "С кем хочется чаще общаться?"],
      ["Деньги и покупки", "На что мне хочется выделить деньги?"],
      ["Творчество и интересы", "Что мне давно интересно попробовать?"],
      ["Мой обычный день", "Чего хотелось бы больше в обычной неделе?"],
    ],
  },
} as const;

const januaryPaymentUrls = {
  "january-reset": "https://monecle.com/buy/101938",
  "wish-map": "https://monecle.com/buy/101936",
} satisfies Record<JanuarySku, string>;

function januaryPaymentUrl(sku: JanuarySku, search: string) {
  const paymentUrl = new URL(januaryPaymentUrls[sku]);
  const params = new URLSearchParams(search);

  for (const key of ["utm_source", "utm_medium", "utm_campaign", "utm_content"]) {
    for (const value of params.getAll(key)) {
      paymentUrl.searchParams.append(key, value);
    }
  }

  return paymentUrl.href;
}

function JanuaryCollection() {
  const canOrder = Route.useLoaderData();
  const search = useRouterState({ select: (state) => state.location.searchStr });
  return <div className="january-collection">
    <nav className="january-nav" aria-label="Коллекция"><Link to="/">AI Profigrup</Link><a href="#products">Выбрать набор</a></nav>
    <header className="january-hero">
      <h1>Подарок себе.<br />На весь год.</h1>
      <p>Два интерактивных набора: соберите карту желаний или начните 14 дней перемен в своём темпе.</p>
      <a href="#products">Посмотреть наборы ↓</a>
    </header>
    <div id="products" className="january-products">
      {(Object.keys(januaryProducts) as JanuarySku[]).map((sku) => {
        const product = januaryProducts[sku];
        const preview = previews[sku];
        return <article id={sku} className={`january-product january-${sku}`} key={sku}>
          <div className="january-cover" aria-hidden="true">
            <div className="january-leaf january-front">
              <small>{sku === "january-reset" ? "Дневник на 14 дней" : "Шесть сфер жизни"}</small>
              <strong>{product.name}</strong>
              <span className="january-cover-mark">{sku === "january-reset" ? "✦" : "✳"}</span>
            </div>
            <div className="january-leaf january-back">
              <b>{preview.heading}</b>
              <div>{preview.fields.map(([label, text]) => <span key={label}><b>{label}</b>{text}</span>)}</div>
            </div>
          </div>
          <div className="january-info">
            <p className="january-label">{product.label}</p>
            <h2>{product.name}</h2>
            <p>{product.promise}</p>
            <ul>{product.includes.map((item) => <li key={item}>{item}</li>)}</ul>
            <details className="january-sample">
              <summary>Посмотреть страницу из набора</summary>
              <dl>{preview.fields.map(([label, text]) => (
                <div key={label}><dt>{label}</dt><dd>{text}</dd></div>
              ))}</dl>
            </details>
            <div className="january-buy">
              <strong>{product.price.toLocaleString("ru-RU")} ₽</strong>
              {canOrder
                ? <Link to="/profi-account" search={{ product: sku }}>Оформить тестовый заказ</Link>
                : <a href={januaryPaymentUrl(sku, search)}>Купить за {product.price.toLocaleString("ru-RU")} ₽</a>}
            </div>
          </div>
        </article>;
      })}
    </div>
    <p className="january-format">Наборы открываются в браузере. Записи можно скачать в PDF или Word.</p>
  </div>;
}

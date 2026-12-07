import { createHash, timingSafeEqual } from "node:crypto";
import { isJanuarySku, januaryProducts, type JanuarySku } from "./january-products";
import resetBanner from "../assets/january/partner/january-reset.jpg?inline";
import wishBanner from "../assets/january/partner/wish-map.jpg?inline";

const path = "/monecle-partners";
const cookieName = "__Secure-monecle_partner";
const cookieOptions = "Path=" + path + "; Secure; HttpOnly; SameSite=Lax";
const headers = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
};

const promotions = {
  "january-reset": {
    banner: resetBanner,
    post: "Переменам не нужен идеальный понедельник. «Январь с любого дня» — короткий интерактивный дневник на 14 дней. Выберите одну привычку или идею и каждый день делайте шаг, который помещается в ваш график. Открывается в браузере.",
    subject: "14 дней, чтобы дать одной перемене шанс",
    email: "Выберите то, что хочется изменить в обычном дне. В наборе «Январь с любого дня» есть короткие задания, трекер прогресса и подсказки на случай пропуска. Начать можно сегодня, даже если январь уже закончился.",
  },
  "wish-map": {
    banner: wishBanner,
    post: "Если желание давно крутится в голове, попробуйте записать его. «Карта желаний» задаёт вопросы о доме, отдыхе, отношениях, деньгах, интересах и обычном дне. Заполняйте в браузере, а готовую карту сохраните в PDF или Word.",
    subject: "Шесть вопросов к тому, чего хочется вам",
    email: "От какого отдыха прибавляется сил? С кем хочется видеться чаще? «Карта желаний» помогает собрать ответы по шести сферам жизни, выбрать главное и сделать первый шаг. Свои записи можно скачать в PDF или Word.",
  },
} satisfies Record<JanuarySku, { banner: string; post: string; subject: string; email: string }>;

function html(value: string) {
  return value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char] ?? char));
}

function accepted(code: string | null, validHashes: string[]) {
  if (!code || !/^[A-Za-z0-9_-]{43}$/.test(code)) return false;
  const digest = createHash("sha256").update(code).digest();
  return validHashes.some(hash => timingSafeEqual(digest, Buffer.from(hash, "hex")));
}

function page(title: string, content: string, status = 200) {
  return new Response(`<!doctype html><html lang="ru"><meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1"><title>${html(title)}</title>
  <style>
  *{box-sizing:border-box}body{margin:0;color:#163125;background:#f4efe4;font:1rem/1.6 system-ui,sans-serif}
  main{max-width:980px;margin:auto;padding:clamp(16px,5vw,56px)}header{color:#fff8e9;background:#173e2c;
  border-radius:24px;padding:clamp(22px,6vw,46px);margin-bottom:20px}
  h1,h2{font-family:Georgia,serif;line-height:1.08}h1{font-size:clamp(2rem,7vw,4rem);margin:.2em 0}
  h2{font-size:clamp(1.45rem,4vw,2rem)}p{margin:.5em 0}.kicker{color:#f3d9aa}nav{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:16px}
  a,button{display:inline-block;color:#fff9eb;background:#234b35;text-decoration:none;padding:9px 16px;
  min-height:44px;border:1px solid #234b35;border-radius:999px;font:inherit;cursor:pointer}
  nav a[aria-current="page"]{background:#713442;border-color:#713442}
  .secondary{color:#234b35;background:transparent}article,section{background:#fffaf0;border:1px solid #d5c9b7;
  border-radius:18px;padding:clamp(16px,4vw,28px);margin-bottom:14px}
  img{width:100%;height:auto;border-radius:12px;display:block;margin-bottom:12px}
  .grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
  label{display:block}input,textarea{width:100%;padding:10px;border:1px solid #637765;border-radius:8px;
  margin:6px 0 12px;color:#163125;background:#fffdf6;font:inherit}textarea{resize:vertical}
  a:focus-visible,button:focus-visible,input:focus-visible,textarea:focus-visible{outline:2px solid #a04854;outline-offset:3px}
  @media(max-width:620px){.grid{grid-template-columns:1fr}}
  </style><main><header><p class="kicker">Profi Market · Партнёры Monecle</p><h1>${html(title)}</h1></header>
  ${content}</main></html>`, { status, headers: {
    ...headers, "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'; frame-ancestors 'none'",
  } });
}

async function readForm(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const buffer = new Uint8Array(512);
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return new URLSearchParams(new TextDecoder().decode(buffer.subarray(0, length)));
      if (length + value.length > buffer.length) {
        void reader.cancel().catch(() => {});
        return null;
      }
      buffer.set(value, length);
      length += value.length;
    }
  } finally {
    reader.releaseLock();
  }
}

export async function handleMoneclePartners(request: Request) {
  const validHashes = (process.env.PROFI_MONECLE_PARTNER_INVITE_HASHES ?? "").split(",")
    .map(hash => hash.trim()).filter(hash => /^[a-f0-9]{64}$/.test(hash));
  if (process.env.PROFI_MONECLE_PARTNERS_ENABLED !== "1" || !validHashes.length) {
    return new Response(null, { status: 404, headers });
  }

  const url = new URL(request.url);
  const requested = url.searchParams.get("product") ?? "";
  const sku = isJanuarySku(requested) ? requested : "wish-map";
  const productUrl = path + "?product=" + sku;
  const submitted = request.method === "POST";
  const product = januaryProducts[sku];
  const promotion = promotions[sku];
  const credentialCookies = (request.headers.get("cookie") ?? "").split(";")
    .map(cookie => cookie.trim()).filter(cookie => cookie.startsWith(cookieName + "="));
  const signedIn = credentialCookies.length === 1 &&
    accepted(credentialCookies[0].slice(cookieName.length + 1), validHashes);

  if (submitted) {
    if (request.headers.get("origin") !== process.env.PROFI_MONECLE_PARTNER_ORIGIN ||
        request.headers.get("content-type")?.split(";")[0] !== "application/x-www-form-urlencoded" ||
        Number(request.headers.get("content-length")) > 512) {
      return new Response(null, { status: 403, headers });
    }
    const data = await readForm(request);
    if (!data) return new Response(null, { status: 413, headers });
    if (data.get("action") === "logout" && signedIn) return new Response(null, {
      status: 303, headers: { ...headers, Location: productUrl, "Set-Cookie": cookieName + "=; " + cookieOptions + "; Max-Age=0" },
    });
    const code = data.get("code")?.trim() ?? "";
    if (accepted(code, validHashes)) return new Response(null, {
      status: 303, headers: { ...headers, Location: productUrl, "Set-Cookie": cookieName + "=" + code + "; " + cookieOptions + "; Max-Age=28800" },
    });
  }

  if (!signedIn) {
    if (url.searchParams.has("banner")) return new Response(null, { status: 401, headers });
    return page("Материалы для партнёров", `<section><h2>${html(product.name)}</h2>
      <p>Введите код приглашения, чтобы открыть описания и материалы для продвижения.</p>
      ${submitted ? '<p role="alert">Код не подошёл. Проверьте приглашение.</p>' : ''}
      <form method="post" action="${productUrl}"><label>Код приглашения
        <input name="code" type="password" maxlength="64" required autocomplete="off"></label>
        <button>Открыть материалы</button></form></section>`, submitted ? 401 : 200);
  }

  if (url.searchParams.has("banner")) {
    return new Response(new Uint8Array(Buffer.from(promotion.banner.split(",")[1], "base64")), {
      headers: { ...headers, "Content-Type": "image/jpeg",
        ...(url.searchParams.has("download") ? { "Content-Disposition": `attachment; filename="${sku}-promo.jpg"` } : {}) },
    });
  }

  const tabs = (Object.keys(januaryProducts) as JanuarySku[]).map(key =>
    `<a href="${path}?product=${key}"${key === sku ? ' aria-current="page"' : ""}>${html(januaryProducts[key].name)}</a>`).join("");
  return page(product.name, `<nav aria-label="Товары">${tabs}</nav>
    <div class="grid"><article><img src="${productUrl}&amp;banner=1" width="1080" height="1080" alt="Промобаннер набора">
      <a href="${productUrl}&amp;banner=1&amp;download=1">Скачать баннер JPEG</a></article>
    <section><h2>О наборе</h2><p><strong>${product.price.toLocaleString("ru-RU")} ₽</strong> · ${html(product.label)}</p>
      <p>${html(product.promise)}</p><ul>${product.includes.map(item => "<li>" + html(item) + "</li>").join("")}</ul>
      <p>Для продвижения добавьте к материалам свою партнёрскую ссылку из Monecle.</p></section></div>
    <section><h2>Готовые тексты</h2>
      <label>Пост<textarea readonly rows="4">${html(promotion.post)}</textarea></label>
      <label>Тема письма<input readonly value="${html(promotion.subject)}"></label>
      <label>Текст письма<textarea readonly rows="4">${html(promotion.email)}</textarea></label>
    </section>
    <form method="post" action="${productUrl}"><button class="secondary" name="action" value="logout">Выйти</button></form>`);
}

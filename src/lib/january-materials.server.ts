import { januaryProducts, type JanuarySku } from "./january-products";

const days = [
  ["Выберите одно изменение", "Что в обычном дне вы хотели бы делать чуть иначе? Запишите одно действие, которое займёт до десяти минут."],
  ["Привяжите действие к привычке", "Выберите событие, после которого удобно начать. Например, после утреннего чая или сразу после ужина."],
  ["Подготовьте короткую версию", "Сократите действие до двух минут. Эта версия пригодится в загруженный день."],
  ["Уберите одно препятствие", "Что сегодня может помешать? Подготовьте нужную вещь заранее или переставьте дело на другое время."],
  ["Упростите напоминание", "Оставьте предмет на виду или поставьте одно напоминание на удобное время."],
  ["Проверьте темп", "Повторите действие в самом удобном объёме. Отметьте, в какой момент начать оказалось проще."],
  ["Подведите итог недели", "Что помогало? Что мешало? Выберите одно изменение в плане на вторую неделю."],
  ["Вернитесь после пропуска", "Если был перерыв, попробуйте короткую версию. Если перерыва не было, повторите действие без увеличения нагрузки."],
  ["Смените обстановку", "Попробуйте сделать то же действие в другое время или в другом месте. Что удобнее?"],
  ["Сделайте результат заметным", "Запишите один наблюдаемый результат. Например, сколько страниц прочитали или сколько раз вышли на прогулку."],
  ["Оставьте запасной вариант", "Что вы сделаете, если привычный момент выпадет? Запишите время или место для второй попытки."],
  ["Повторите удачный день", "Вспомните один день, когда было легче всего. Повторите условия, которые сработали."],
  ["Составьте план на неделю", "Выберите два или три момента, в которые хотите сохранить действие после завершения дневника."],
  ["Решите, что оставить", "Что изменилось? Что хочется продолжить, уменьшить или заменить? Запишите следующий конкретный шаг."],
] as const;

const areas = [
  ["Дом и быт", "Что дома сделает обычный день удобнее или приятнее?"],
  ["Отдых и энергия", "От какого отдыха у меня действительно прибавляется сил?"],
  ["Отношения", "С кем хочется чаще общаться? Какой встрече или разговору я обрадуюсь?"],
  ["Деньги и покупки", "На что мне хочется выделить деньги или перестать их тратить?"],
  ["Творчество и интересы", "Что мне давно интересно попробовать хотя бы раз?"],
  ["Мой обычный день", "Чего хотелось бы больше в обычной неделе? Чего меньше?"],
] as const;

function field(id: string, label: string) {
  return `<label for="${id}">${label}</label><textarea id="${id}" data-note rows="3" maxlength="1600"></textarea><div class="printed" data-print="${id}"></div>`;
}

export function seasonalProductHtml(sku: JanuarySku) {
  const product = januaryProducts[sku];
  const diary = sku === "january-reset";
  const content = diary
    ? `<section><h2>Мой первый шаг</h2>${field("goal", "Какое изменение я выбираю?")}
    ${field("action", "Что я сделаю за 5–10 минут?")}${field("fallback", "Что сделаю за две минуты, если день пойдёт иначе?")}</section>
    ${days.map(([title, task], i) => `<section><p class="tag">День ${i + 1}</p><h2>${title}</h2><p>${task}</p>
    ${field("day-" + i, "Моя заметка")}<label class="check"><input type="checkbox" id="done-${i}" data-note> День отмечен</label></section>`).join("")}`
    : `<div class="grid">${areas.map(([name, prompt], i) => `<section><h2>${name}</h2>${field("area-" + i, prompt)}</section>`).join("")}</div>
    <section><h2>Три желания, которые важны мне</h2>${field("priority-1", "Первое желание")}${field("priority-2", "Второе желание")}
    ${field("priority-3", "Третье желание")}${field("first", "Что я попробую сделать на ближайшей неделе?")}</section>
    <section><h2>Открытка к подарку</h2><p>Пусть в новом году будет время на то, чего хочется именно тебе.</p>${field("card", "Кому и от кого")}</section>`;
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${product.name}</title><style>
  *{box-sizing:border-box}body{margin:0;background:${diary ? "#f8eee0" : "#e9edf8"};color:#202542;font:17px/1.5 system-ui,sans-serif}
  main{max-width:900px;margin:auto;padding:clamp(16px,5vw,52px)}h1,h2{font-family:Georgia,serif;line-height:1.13}h1{font-size:clamp(2.5rem,9vw,5rem);margin:.4em 0}
  .grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}section{border:1px solid #b9b8cb;background:white;border-radius:14px;padding:20px;margin-top:12px}
  .tag{font-weight:bold;color:#494e76}label{display:block;font-weight:600}.check{margin-top:10px}textarea{width:100%;margin-top:4px;padding:8px;font:inherit;border:1px solid #979bb2;border-radius:6px;resize:vertical}
  button{font:inherit;background:#262149;color:white;border:0;border-radius:8px;padding:8px 14px;cursor:pointer}.printed{display:none;white-space:pre-wrap;overflow-wrap:anywhere}
  @media(max-width:600px){.grid{grid-template-columns:1fr}}
  @media print{body{background:white}main{padding:0}section{break-inside:avoid}button,#status,textarea{display:none}.printed{display:block;min-height:2em;border-bottom:1px dotted #777}}
  </style></head><body><main><header><p class="tag">${product.label}</p><h1>${product.name}</h1>
  <p>${diary ? "Начните сегодня или в любой удобный день. После пропуска продолжайте с короткой версии." : "Ответьте на вопросы в любом порядке. В конце выберите желания, которым готовы уделить время."}</p>
  <button type="button" id="print">Печать / PDF</button><p id="status" role="status">Записи сохраняются в этом браузере, если он разрешает локальное хранение.</p>
  </header>${content}</main><script>
  const key = "profi-${sku}-v1";
  const fields = [...document.querySelectorAll("[data-note]")];
  const status = document.getElementById("status");
  let saved = {};
  try { const data = JSON.parse(localStorage.getItem(key) || "{}"); if (data && typeof data === "object") saved = data; }
  catch { status.textContent = "Локальное сохранение недоступно. Для копии используйте печать в PDF."; }
  function show(field) {
    const target = document.querySelector('[data-print="' + field.id + '"]');
    if (target) target.textContent = field.value;
  }
  for (const field of fields) {
    if (field.type === "checkbox") field.checked = saved[field.id] === true;
    else if (typeof saved[field.id] === "string") field.value = saved[field.id];
    show(field);
    field.addEventListener("input", () => {
      show(field);
      const data = Object.fromEntries(fields.map(item => [item.id, item.type === "checkbox" ? item.checked : item.value]));
      try { localStorage.setItem(key, JSON.stringify(data)); status.textContent = "Записано в этом браузере."; }
      catch { status.textContent = "Локальное сохранение недоступно. Для копии используйте печать в PDF."; }
    });
  }
  document.getElementById("print").addEventListener("click", () => window.print());
  </script></body></html>`;
}

export function seasonalWorkbook(sku: JanuarySku) {
  const product = januaryProducts[sku];
  const sections = sku === "january-reset" ? [
    { id: "first", title: "Мой первый шаг", prompts: [
      "Какое изменение я выбираю?", "Что я сделаю за 5–10 минут?", "Что сделаю за две минуты, если день пойдёт иначе?",
    ], track: false },
    ...days.map(([title, task], i) => ({
      id: "day-" + (i + 1), title: `День ${i + 1}. ${title}`, prompts: [task], track: true,
    })),
  ] : [
    ...areas.map(([title, question], i) => ({ id: "area-" + i, title, prompts: [question], track: false })),
    { id: "priorities", title: "Три желания", prompts: [
      "Первое желание", "Второе желание", "Третье желание", "Какой первый шаг я сделаю на ближайшей неделе?",
    ], track: false },
    { id: "card", title: "Открытка к подарку", prompts: ["Кому и от кого"], track: false },
  ];
  return { sku, title: product.name, sections };
}

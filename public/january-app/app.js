const api = "/api/january-app";
const offlineKey = "january-app-offline-v1";
const node = id => document.getElementById(id);
const setStatus = message => { node("status").textContent = message; };
const mini = new URLSearchParams(location.search).get("mini") === "1";
let books = [];
let offline = false;
let installPrompt;
const bookKey = book => book.orderId + ':' + book.sku;

function element(tag, text = "") {
  const item = document.createElement(tag);
  item.textContent = text;
  return item;
}

function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback; }
  catch { return fallback; }
}

function button(label, action, secondary = false) {
  const item = element("button", label);
  item.type = "button";
  if (secondary) item.className = "secondary";
  item.addEventListener("click", action);
  return item;
}

function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; }
  catch { setStatus("Не удалось сохранить данные на этом устройстве."); return false; }
}

async function telegramLogin() {
  const script = element("script");
  script.src = "https://telegram.org/js/telegram-web-app.js";
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("telegram_timeout")), 8000);
    script.onload = () => { clearTimeout(timer); resolve(); };
    script.onerror = () => { clearTimeout(timer); reject(new Error("telegram_load")); };
    document.head.append(script);
  });
  const app = window.Telegram?.WebApp;
  if (!app?.initData) throw new Error("telegram_context");
  app.ready();
  const response = await fetch(api, {
    method: "POST", cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ initData: app.initData }),
  });
  if (!response.ok) {
    const reason = await response.json().catch(() => ({}));
    throw new Error(reason.error === "buyer_not_linked" ? "telegram_link" : "telegram_auth");
  }
}

async function refresh() {
  if (mini) {
    try { await telegramLogin(); }
    catch (error) {
      setStatus(error.message === "telegram_link"
        ? "Этот аккаунт Telegram ещё не связан с покупателем."
        : "Вход через мини-приложение недоступен. Откройте библиотеку из кабинета на сайте.");
      node("session-actions").hidden = false;
      return;
    }
  }
  let response;
  try { response = await fetch(api, { cache: "no-store" }); }
  catch {
    if (mini) { setStatus("Подключитесь к интернету, чтобы открыть библиотеку в Telegram."); return; }
    offline = true;
    books = read(offlineKey, []);
    showLibrary();
    return;
  }
  if (!response.ok) {
    // При явном отказе сервера сохранённая копия доступа больше не открывается.
    if (!mini && [401, 403, 404].includes(response.status)) localStorageRemove(offlineKey);
    node("session-actions").hidden = false;
    setStatus(response.status === 401 ? "Войдите, чтобы увидеть свои наборы." : "Библиотека временно недоступна.");
    return;
  }
  const payload = await response.json();
  books = payload.books;
  if (!mini) {
    const savedIds = new Set(read(offlineKey, []).map(bookKey));
    save(offlineKey, books.filter(book => savedIds.has(bookKey(book))));
  }
  showLibrary();
}

function localStorageRemove(key) {
  try { localStorage.removeItem(key); } catch { /* Хранилище недоступно. */ }
}

function showLibrary() {
  if (!books.length) {
    setStatus(offline ? "На устройстве пока нет сохранённых наборов. Подключитесь к интернету." : "Готовые наборы появятся здесь после покупки и выдачи.");
    return;
  }
  setStatus(offline ? "Открыта копия с этого устройства." : "");
  const nav = node("books");
  nav.hidden = false;
  nav.replaceChildren(...books.map(book => {
    const tab = button(book.title, () => openBook(book));
    tab.dataset.order = bookKey(book);
    return tab;
  }));
  const requested = new URLSearchParams(location.search).get("book");
  openBook(books.find(book => book.sku === requested) ?? books[0]);
}

function openBook(book) {
  const key = "january-notes-v1:" + book.orderId + ":" + book.sku;
  const notes = Object.assign(Object.create(null), read(key, {}));
  const root = node("workbook");
  root.hidden = false;
  root.replaceChildren(element("h2", book.title));
  for (const tab of node("books").children) tab.setAttribute("aria-pressed", String(tab.dataset.order === bookKey(book)));
  const actions = element("div");
  actions.className = "actions";
  const progress = element("progress");
  const tracked = book.sections.filter(section => section.track);
  const progressText = element("p");
  const updateProgress = () => {
    if (!tracked.length) return;
    progress.max = tracked.length;
    progress.value = tracked.filter(section => notes[section.id + ":done"] === true).length;
    progressText.textContent = "Отмечено " + progress.value + " из " + progress.max;
    progress.setAttribute("aria-label", progressText.textContent);
  };
  if (tracked.length) root.append(progressText, progress);
  updateProgress();
  if (!mini && !offline) actions.append(button("Сохранить для офлайн", () => {
    if (!navigator.serviceWorker?.controller) {
      setStatus("Офлайн-режим ещё не готов. Обновите страницу через несколько секунд.");
      return;
    }
    const previous = read(offlineKey, []).filter(entry => bookKey(entry) !== bookKey(book));
    if (save(offlineKey, [...previous, book])) setStatus("Набор сохранён для использования без интернета.");
  }, true));
  actions.append(button("Скачать копию записей", () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ version: 1, sku: book.sku, notes }, null, 2)], { type: "application/json" }));
    const link = element("a");
    link.href = url;
    link.download = book.sku + "-notes.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, true));
  const importField = element("input");
  importField.type = "file";
  importField.accept = "application/json,.json";
  importField.hidden = true;
  actions.append(button("Восстановить записи", () => importField.click(), true), importField);
  importField.addEventListener("change", async () => {
    try {
      const file = importField.files?.[0];
      if (!file || file.size > 200000) throw new Error("invalid");
      const data = JSON.parse(await file.text());
      if (data.version !== 1 || data.sku !== book.sku || !data.notes || typeof data.notes !== "object") throw new Error("invalid");
      for (const [field, value] of Object.entries(data.notes)) {
        if (allowed.has(field) && typeof value === allowed.get(field) &&
            (typeof value !== "string" || value.length <= 1600)) notes[field] = value;
      }
      if (save(key, notes)) { openBook(book); setStatus("Записи восстановлены."); }
    } catch { setStatus("Не удалось открыть копию. Выберите файл записей для этого набора."); }
  });
  root.append(actions);
  const allowed = new Map();
  for (const section of book.sections) {
    const article = element("article");
    article.append(element("h3", section.title));
    for (const [index, prompt] of section.prompts.entries()) {
      const id = section.id + ":" + index;
      allowed.set(id, "string");
      const label = element("label", prompt);
      const input = element("textarea");
      input.rows = 3;
      input.maxLength = 1600;
      input.value = typeof notes[id] === "string" ? notes[id] : "";
      input.addEventListener("input", () => { notes[id] = input.value; save(key, notes); });
      label.append(input);
      article.append(label);
    }
    if (section.track) {
      const id = section.id + ":done";
      allowed.set(id, "boolean");
      const label = element("label", " День отмечен");
      label.className = "check";
      const input = element("input");
      input.type = "checkbox";
      input.checked = notes[id] === true;
      input.addEventListener("change", () => { notes[id] = input.checked; save(key, notes); updateProgress(); });
      label.prepend(input);
      article.append(label);
    }
    root.append(article);
  }
}

if (!mini) {
  if (!matchMedia("(display-mode: standalone)").matches && !navigator.standalone) node("install-help").hidden = false;
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});
  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    installPrompt = event;
    node("install").hidden = false;
  });
  node("install").addEventListener("click", async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    installPrompt = undefined;
    node("install").hidden = true;
  });
}
refresh().catch(() => setStatus("Библиотека временно недоступна."));

import { createJourney } from "./journey.js";

const api = "/api/january-app";
const offlineKey = "january-app-offline-v1";
const node = id => document.getElementById(id);
const setStatus = message => { node("status").textContent = message; };
const mini = new URLSearchParams(location.search).get("mini") === "1";
let books = [];
let offline = false;
let installPrompt;
let passwordEnabled = false;
let recoveringPassword = false;
const passwordApi = "/api/profi-login/password";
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
  try {
    response = await fetch(api, { cache: "no-store" });
    if (!mini) {
      const option = await fetch(passwordApi, { cache: "no-store" }).catch(() => null);
      passwordEnabled = Boolean(option?.ok);
      if (passwordEnabled) {
        const { recovery } = await option.json();
        node("recover").hidden = !recovery;
        node("email-entry").hidden = !recovery;
      }
    }
  }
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
    if (response.status === 401 && passwordEnabled) showAuth("password-login");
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

function showAuth(formId) {
  node("auth").hidden = false;
  node("auth-back").hidden = formId === "password-login";
  for (const id of ["password-login","recovery-email","recovery-code","password-setup"]) {
    node(id).hidden = formId !== id;
  }
  for (const id of ["recover", "email-entry"]) {
    node(id).style.display = formId === "password-login" ? "" : "none";
  }
}

node("auth-back").addEventListener("click", () => {
  for (const id of ["recovery-email","recovery-code","password-setup"]) node(id).reset();
  if (node("auth-back").dataset.step === "login") {
    showAuth("password-login");
    setStatus("");
  } else {
    refresh().catch(() => setStatus("Библиотека временно недоступна."));
  }
});

function send(path, method, data) {
  return fetch(path, { method, cache:"no-store", headers:{"Content-Type":"application/json"}, body:JSON.stringify(data) });
}

function bindAuth(id, action) {
  const form = node(id);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const submit = form.querySelector('button[type="submit"]');
    if (submit.disabled) return;
    submit.disabled = true;
    try { await action(Object.fromEntries(new FormData(form))); }
    catch { setStatus("Действие временно недоступно. Попробуйте ещё раз."); }
    finally { submit.disabled = false; }
  });
}

for (const id of ["recover", "email-entry"]) {
  node(id).addEventListener("click", () => {
    recoveringPassword = id === "recover";
    node("auth-back").dataset.step = "login";
    showAuth("recovery-email");
    setStatus("");
  });
}
bindAuth("password-login", async ({login,password}) => {
  const result = await send(passwordApi, "POST", {login,password});
  if (result.status === 401) { setStatus("Не удалось войти. Проверьте логин и пароль или восстановите доступ через почту."); return; }
  if (!result.ok) throw new Error();
  node("password-login").reset();
  await refresh();
});
bindAuth("recovery-email", async ({email}) => {
  const result = await send("/api/profi-login/email/request", "POST", {email});
  if (!result.ok) { setStatus("Не удалось запросить код. Проверьте подтверждённую почту и повторите позже."); return; }
  showAuth("recovery-code");
  setStatus("Введите шестизначный код из письма.");
});
bindAuth("recovery-code", async ({code}) => {
  const result = await send("/api/profi-login/email/confirm", "POST", {code});
  if (!result.ok) { setStatus("Код не принят. Проверьте его или вернитесь к запросу нового кода."); return; }
  node("recovery-code").reset();
  if (!recoveringPassword) {
    await refresh();
    return;
  }
  node("auth-back").dataset.step = "library";
  showAuth("password-setup");
  setStatus("Почта подтверждена. Задайте логин и новый пароль.");
});
bindAuth("password-setup", async ({login,password,confirmation}) => {
  if (password !== confirmation) { setStatus("Пароли должны совпадать."); return; }
  const result = await send(passwordApi, "PUT", {login,password});
  if (result.status === 409) { setStatus("Этот логин уже занят. Выберите другой."); return; }
  if (result.status === 401) { showAuth("password-login"); setStatus("Сеанс истёк. Войдите повторно."); return; }
  if (!result.ok) throw new Error();
  node("password-setup").reset();
  await refresh();
  setStatus("Логин и пароль сохранены. Остальные сеансы завершены.");
});

function showLibrary() {
  node("auth").hidden = true;
  node("session-actions").hidden = true;
  const settings = node("password-settings");
  settings.hidden = !passwordEnabled || offline;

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

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = element("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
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
  const allowed = new Map();
  const articles = new Map();
  const goto = id => {
    const article = articles.get(id);
    if (!article) return;
    for (const entry of articles.values()) entry.hidden = entry !== article;
    article.querySelector("h3").focus({ preventScroll: true });
    article.scrollIntoView({ block: "nearest" });
  };
  const journey = createJourney({ book, notes, goto, allowed, download: downloadBlob, status: setStatus,
    persist: () => save(key, notes),
  });
  if (journey) root.append(journey.panel);
  if (!mini && !offline) actions.append(button("Сохранить для офлайн", () => {
    if (!navigator.serviceWorker?.controller) {
      setStatus("Офлайн-режим ещё не готов. Обновите страницу через несколько секунд.");
      return;
    }
    const previous = read(offlineKey, []).filter(entry => bookKey(entry) !== bookKey(book));
    if (save(offlineKey, [...previous, book])) setStatus("Набор сохранён для использования без интернета.");
  }, true));
  for (const [label, format] of [["Скачать PDF", "pdf"], ["Скачать Word", "docx"]]) {
    const exportButton = button(label, async () => {
      exportButton.disabled = true;
      try {
        const { exportWorkbook } = await import("./export.generated.js");
        const blob = await exportWorkbook(book, { ...notes }, format);
        downloadBlob(blob, book.sku + "." + format);
      } catch {
        setStatus("Не удалось подготовить файл. Попробуйте ещё раз.");
      } finally {
        exportButton.disabled = false;
      }
    }, true);
    exportButton.dataset.export = format;
    actions.append(exportButton);
  }
  actions.append(button("Резервная копия (JSON)", () => {
    const blob = new Blob([JSON.stringify({ version: 1, sku: book.sku, notes }, null, 2)], { type: "application/json" });
    downloadBlob(blob, book.sku + "-notes.json");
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
  for (const section of book.sections) {
    const article = element("article");
    const heading = element("h3", section.title);
    heading.tabIndex = -1;
    article.append(heading);
    articles.set(section.id, article);
    article.hidden = Boolean(journey) && section !== book.sections[0];
    for (const [index, prompt] of section.prompts.entries()) {
      const id = section.id + ":" + index;
      allowed.set(id, "string");
      const label = element("label", prompt);
      const input = element("textarea");
      input.rows = 3;
      input.maxLength = 1600;
      input.value = typeof notes[id] === "string" ? notes[id] : "";
      input.addEventListener("input", () => { notes[id] = input.value; save(key, notes); journey?.update(); });
      label.append(input);
      article.append(label);
    }
    if (section.track) {
      const id = section.id + ":done";
      allowed.set(id, "boolean");
      const label = element("label", " Отметить попытку · зажечь фонарь");
      label.className = "check";
      const input = element("input");
      input.type = "checkbox";
      input.checked = notes[id] === true;
      input.addEventListener("change", () => { notes[id] = input.checked; save(key, notes); journey?.update(); });
      label.prepend(input);
      article.append(label);
    }
    if (journey) {
      const index = book.sections.indexOf(section);
      const previous = book.sections[index - 1];
      const next = book.sections[index + 1];
      const navigation = element("div");
      navigation.className = "actions";
      if (previous) navigation.append(button("Назад", () => goto(previous.id), true));
      if (next) navigation.append(button("Дальше", () => goto(next.id), true));
      article.append(navigation);
    }
    root.append(article);
  }
  journey?.update();
}

if (!mini) {
  node("password-settings").addEventListener("click", () => { node("auth-back").dataset.step = "library"; showAuth("password-setup"); setStatus(""); });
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

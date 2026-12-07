const roles = ["дом", "отдых", "отношения", "деньги", "творчество", "ритм"];
const objects = ["домик", "кресло", "два огня", "шкатулка", "мольберт", "часы"];
const dateFormat = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", year: "numeric" });

function localDate(value) {
  return [value.getFullYear(), String(value.getMonth() + 1).padStart(2, "0"), String(value.getDate()).padStart(2, "0")].join("-");
}

function make(tag, text = "", className = "") {
  const item = document.createElement(tag);
  item.textContent = text;
  if (className) item.className = className;
  return item;
}

function control(text, action, className = "") {
  const item = make("button", text, className);
  item.type = "button";
  item.addEventListener("click", action);
  return item;
}

function firstAnswer(notes, section) {
  const answer = notes[section.id + ":0"];
  return typeof answer === "string" ? answer.trim() : "";
}

function posterCanvas(areas, notes) {
  const canvas = make("canvas");
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#401e2a";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#f4d0a6";
  ctx.font = "30px Georgia";
  ctx.fillText("МОИ ЖЕЛАНИЯ", 66, 144);
  ctx.fillStyle = "#fff8eb";
  ctx.font = "72px Georgia";
  ctx.fillText("Карта желаний", 66, 232);
  areas.forEach((section, index) => {
    const x = 66 + (index % 2) * 484;
    const y = 316 + Math.floor(index / 2) * 485;
    ctx.fillStyle = "#fcf2e3";
    ctx.beginPath();
    ctx.roundRect(x, y, 464, 448, 28);
    ctx.fill();
    ctx.fillStyle = "#713b49";
    ctx.font = "bold 30px system-ui";
    ctx.fillText(section.title, x + 24, y + 56, 416);
    ctx.font = "32px Georgia";
    const text = firstAnswer(notes, section);
    const words = (text.length > 118 ? text.slice(0, 115).trim() + "…" : text).split(/\s+/);
    let line = "";
    let baseline = y + 122;
    for (const word of words) {
      const proposed = line ? line + " " + word : word;
      if (line && ctx.measureText(proposed).width > 416) {
        ctx.fillText(line, x + 24, baseline, 416);
        baseline += 44;
        line = word;
      } else line = proposed;
    }
    ctx.fillText(line, x + 24, baseline, 416);
  });
  return canvas;
}

function room(book, notes, goto, download, status) {
  const areas = book.sections.filter(section => /^area-[0-5]$/.test(section.id));
  const panel = make("section", "", "journey-panel wish-world");
  const heading = make("h3", "Обустроить свою комнату");
  const track = make("progress");
  track.max = areas.length;
  const count = make("p", "", "journey-count");
  const scene = make("div", "", "wish-scene");
  scene.setAttribute("role", "group");
  scene.setAttribute("aria-label", "Шесть зон комнаты");
  const zones = areas.map(section => {
    const index = Number(section.id.slice(-1));
    const zone = control("", () => goto(section.id), "wish-zone");
    zone.dataset.object = objects[index];
    const prop = make("span", "", "wish-prop");
    prop.setAttribute("aria-hidden", "true");
    const label = make("span", section.title, "wish-label");
    const note = make("span", "", "wish-note");
    zone.append(prop, label, note);
    zone.title = roles[index];
    scene.append(zone);
    return { section, zone, note };
  });
  const exportPoster = control("Скачать постер PNG", () => {
    posterCanvas(areas, notes).toBlob(blob => {
      if (blob) download(blob, "wish-map-poster.png");
      else status("Не удалось сохранить постер.");
    }, "image/png");
  }, "secondary");
  const next = control("Выбрать первый шаг на 48 часов", () => goto("priorities"), "secondary");
  panel.append(heading, make("p", "Выберите зону, запишите одно желание и посмотрите, как меняется комната."),
    count, track, scene, exportPoster, next);
  return { panel, update() {
    const ready = zones.filter(({ section, zone, note }) => {
      const answer = firstAnswer(notes, section);
      note.textContent = answer;
      zone.classList.toggle("is-lit", Boolean(answer));
      zone.setAttribute("aria-label", section.title + (answer ? " · заполнено" : " · открыть вопрос"));
      return Boolean(answer);
    }).length;
    count.textContent = `Собрано ${ready} из ${areas.length} карточек`;
    track.value = ready;
    track.setAttribute("aria-label", count.textContent);
    exportPoster.disabled = ready === 0;
  } };
}

function route(book, notes, goto, persist, allowed) {
  const panel = make("section", "", "journey-panel winter-route");
  const count = make("p", "", "journey-count");
  const track = make("progress");
  const days = book.sections.filter(section => section.track);
  track.max = days.length;
  const scene = make("div", "", "winter-scene");
  scene.setAttribute("role", "group");
  scene.setAttribute("aria-label", "Зимний маршрут на 14 дней");
  const lanterns = days.map((section, index) => {
    const light = control(String(index + 1), () => goto(section.id), "winter-lantern");
    scene.append(light);
    return light;
  });
  const durationKey = "route:duration";
  allowed.set(durationKey, "string");
  const durations = make("div", "", "journey-buttons");
  durations.setAttribute("role", "group");
  durations.setAttribute("aria-label", "Время на первое действие");
  const choices = ["2", "5", "10"].map(minutes => {
    const choice = control(minutes + " мин", () => {
      notes[durationKey] = minutes;
      persist();
      selectDuration();
      goto("first");
    }, "secondary");
    durations.append(choice);
    return { choice, minutes };
  });
  const selectDuration = () => {
    for (const { choice, minutes } of choices) choice.setAttribute("aria-pressed", String(notes[durationKey] === minutes));
  };
  selectDuration();
  const next = control("Открыть следующий день", () =>
    goto(days.find(section => notes[section.id + ":done"] !== true)?.id ?? days.at(-1)?.id), "secondary");
  const envelope = make("section", "", "winter-envelope");
  const letterKey = "letter:text";
  const dateKey = "letter:date";
  allowed.set(letterKey, "string");
  allowed.set(dateKey, "string");
  const today = new Date();
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 13);
  function showEnvelope() {
    envelope.replaceChildren(make("h4", "Письмо себе"));
    const date = notes[dateKey];
    const letter = notes[letterKey];
    if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) && typeof letter === "string" && letter.trim()) {
      const unlock = new Date(date + "T00:00:00");
      if (Number.isFinite(unlock.valueOf())) {
        if (localDate(new Date()) < date) {
          const now = new Date();
          const daysUntil = Math.round((Date.parse(date + "T00:00:00Z") -
            Date.parse(localDate(now) + "T00:00:00Z")) / 86400000);
          envelope.append(make("p", `Конверт запечатан · откроется через ${daysUntil} дн. · ${dateFormat.format(unlock)}`));
        } else {
          envelope.append(control("Открыть конверт", () => {
            const then = make("p", letter, "winter-letter");
            const now = firstAnswer(notes, days.at(-1));
            envelope.replaceChildren(make("h4", "Тогда и сейчас"), make("h5", "Тогда"), then,
              make("h5", "Сейчас"), make("p", now || "Запишите, что хочется продолжить."),
              control("Открыть итоговый день", () => goto(days.at(-1)?.id), "secondary"));
          }));
        }
        return;
      }
    }
    const form = make("form");
    const question = make("label", "Через две недели я хочу заметить, что…");
    const input = make("textarea");
    input.required = true;
    input.maxLength = 1000;
    input.rows = 2;
    question.append(input);
    const dateLabel = make("label", "Дата открытия");
    const picker = make("input");
    picker.type = "date";
    picker.min = localDate(tomorrow);
    picker.value = localDate(end);
    picker.required = true;
    dateLabel.append(picker);
    form.append(question, dateLabel, make("button", "Запечатать конверт"));
    form.addEventListener("submit", event => {
      event.preventDefault();
      if (!input.value.trim() || !picker.value || picker.value <= localDate(new Date())) return;
      notes[letterKey] = input.value.trim();
      notes[dateKey] = picker.value;
      persist();
      showEnvelope();
    });
    envelope.append(form, make("p", "Письмо хранится на этом устройстве и открывается здесь в выбранную дату."));
  }
  panel.append(make("h3", "Зимний маршрут"), make("p", "Отметьте попытку, чтобы зажечь фонарь. После пропуска можно продолжить с короткой версии."),
    count, track, scene, make("p", "Сколько времени есть на первый шаг?"), durations, next, envelope);
  showEnvelope();
  return { panel, update() {
    let completed = 0;
    days.forEach((section, index) => {
      const done = notes[section.id + ":done"] === true;
      if (done) completed++;
      lanterns[index].classList.toggle("is-lit", done);
      lanterns[index].setAttribute("aria-label", `День ${index + 1}${done ? " · фонарь горит" : ""}`);
    });
    count.textContent = `Отмечено ${completed} из ${days.length} попыток`;
    track.value = completed;
    track.setAttribute("aria-label", count.textContent);
  } };
}

export function createJourney({ book, notes, goto, persist, allowed, download, status }) {
  if (book.sku === "wish-map" && book.sections.some(section => /^area-[0-5]$/.test(section.id))) {
    return room(book, notes, goto, download, status);
  }
  if (book.sku === "january-reset" && book.sections.some(section => section.track)) {
    return route(book, notes, goto, persist, allowed);
  }
  return null;
}

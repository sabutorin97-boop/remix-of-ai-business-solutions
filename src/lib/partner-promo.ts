export const partnerToolsUrl = "https://vk.cc/d45h42";
const trainingPromoUrl = "https://vk.cc/d4wU3O";
export const partnerPromoTitle = "Еще я зарабатываю здесь:";
const toolHeadline = "120+ нейросетей";
const toolDescription = " — генерация изображений, видео, контента. Всё в одном месте, понятный интерфейс, доступно каждому.";
const trainingHeadline = "Хочешь научиться зарабатывать на нейросетях?";
const trainingDescription = "На платформе обучения — полный курс по работе с ИИ-инструментами.";
export const partnerPromoText = [
  partnerPromoTitle,
  "📸 " + toolHeadline + toolDescription,
  "🔥 Попробуй сам — " + partnerToolsUrl,
  "📚 " + trainingHeadline + "\n" + trainingDescription,
  "🚀 Записаться на обучение — " + trainingPromoUrl,
].join("\n\n");

export function withPartnerPromo(text: string): string {
  return text + "\n\n" + partnerPromoText;
}

export const partnerPromoHtml = [
  `📸 <strong>${toolHeadline}</strong>${toolDescription}`,
  `🔥 <a href="${partnerToolsUrl}">Попробуй сам</a>`,
  `📚 <strong>${trainingHeadline}</strong><br>${trainingDescription}`,
  `🚀 <a href="${trainingPromoUrl}">Записаться на обучение</a>`,
];

export const partnerPromoTelegram = [
  `<b>${partnerPromoTitle}</b>`,
  ...partnerPromoHtml.map(line => line.replaceAll("<strong>", "<b>").replaceAll("</strong>", "</b>").replace("<br>", "\n")),
].join("\n\n");

export const januaryProducts = {
  "january-reset": {
    name: "Январь с любого дня",
    price: 1990,
    label: "14 дней · дневник действий",
    promise: "Выберите одно изменение и начните с десяти минут.",
    includes: ["14 коротких заданий", "Трекер прогресса и план после пропуска", "Версия для телефона и печати"],
  },
  "wish-map": {
    name: "Карта желаний",
    price: 1499,
    label: "6 сфер · заполняемая карта",
    promise: "Соберите то, чего хочется вам, и выберите своё главное желание.",
    includes: ["Шесть сфер жизни с вопросами", "Три приоритета и первый шаг", "Карта для печати и подарочная открытка"],
  },
} as const;

export type JanuarySku = keyof typeof januaryProducts;
export function isJanuarySku(value: string): value is JanuarySku {
  return Object.hasOwn(januaryProducts, value);
}

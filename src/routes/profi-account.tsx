import "./january-fonts.css";
import "./profi-account-winter.css";
import { isJanuarySku } from "@/lib/january-products";
import { ReactiveBriefPreview } from "@/components/site/ReactiveBriefPreview";
import { RadarPreview } from "@/components/site/RadarObservationPreview";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState, type FormEvent } from "react";

const accountEnabled = createServerFn({ method: "GET" }).handler(async () => {
  const { isProfiAccountEnabled } = await import("@/lib/profi-account-runtime.server");
  return isProfiAccountEnabled();
});

export const Route = createFileRoute("/profi-account")({
  validateSearch: (search: Record<string, unknown>) => ({
    product: typeof search.product === "string" && isJanuarySku(search.product) ? search.product : undefined,
  }),
  beforeLoad: async () => {
    if (!await accountEnabled()) throw notFound();
  },
  head: () => ({ meta: [
    { title: "Кабинет покупателя — Profi Market" },
    { name: "robots", content: "noindex, nofollow" },
  ] }),
  component: AccountPage,
});

type Account = {
  orders: { id: string; status: keyof typeof statuses; created_at: string; amount_minor: string; materials_ready: boolean; items: string[] | null }[];
  products: { sku: string; name: string; amount_minor: string }[];
};

const statuses = { pending: "Ожидает оплаты", paid: "Оплачен", cancelled: "Отменён", refunded: "Возвращён" };
const formatMoney = new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB" });
const money = (minor: string) => formatMoney.format(Number(minor) / 100);
const formatDate = new Intl.DateTimeFormat("ru-RU", { dateStyle: "medium", timeZone: "Europe/Moscow" });

async function readAccount(signal?: AbortSignal): Promise<Account | null> {
  const response = await fetch("/api/profi-account", { cache: "no-store", signal });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Кабинет временно недоступен.");
  return response.json();
}

function AccountPage() {
  const [account, setAccount] = useState<Account | null>();
  const { product } = Route.useSearch();
  const [sku, setSku] = useState(product ?? "");
  const selectedSku = account?.products.some((entry) => entry.sku === sku) ? sku : "";
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [failed, setFailed] = useState(false);
  const lock = useRef(false);
  const requestKeys = useRef(new Map<string, string>());

  useEffect(() => {
    const abort = new AbortController();
    readAccount(abort.signal).then(setAccount).catch(() => {
      if (!abort.signal.aborted) {
        setFailed(true);
        setNotice("Кабинет временно недоступен. Обнови страницу через минуту.");
      }
    });
    return () => abort.abort();
  }, []);

  async function perform(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setNotice("");
    try {
      await action();
    } catch {
      setNotice("Сервис временно недоступен. Повтори попытку.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function order(input?: object) {
    if (!selectedSku) return;
    void perform(async () => {
      const requestBody = { skus: [sku], ...(input || isJanuarySku(sku) ? { inputs: { [sku]: input ?? {} } } : {}) };
      const fingerprint = JSON.stringify(requestBody);
      const requestKey = requestKeys.current.get(fingerprint) ?? crypto.randomUUID();
      requestKeys.current.set(fingerprint, requestKey);
      const response = await fetch("/api/profi-checkout", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestKey, ...requestBody }),
      });
      if (response.status === 401) {
        setAccount(null);
        return;
      }
      if (response.status === 400 || response.status === 413) {
        setNotice("Проверь длину и заполнение анкеты.");
        return;
      }
      if (response.status === 422) {
        setNotice("Заказ отклонён. Проверь доступность товара.");
        return;
      }
      if (!response.ok) throw new Error("Не удалось оформить заказ");
      setAccount(await readAccount());
      requestKeys.current.delete(fingerprint);
      setSku("");
      setNotice("Тестовый заказ создан.");
    });
  }

  function logout() {
    void perform(async () => {
      const response = await fetch("/api/profi-account", { method: "POST" });
      if (!response.ok) throw new Error("Не удалось выйти");
      requestKeys.current.clear();
      setSku("");
      setAccount(null);
    });
  }

  const needsBrief = sku === "reactive-ai" || sku === "ai-radar";

  return (
    <div className="profi-winter"><section className="profi-winter-inner mx-auto max-w-4xl space-y-7 px-5 py-12">
      <header className="profi-winter-hero flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="profi-winter-kicker">Profi Market · тестовый кабинет</p>
          <h1 className="mt-1 text-3xl font-bold">Кабинет покупателя</h1>
        </div>
        {account && <button type="button" onClick={logout} disabled={busy}
          className="rounded-lg border px-4 py-2 disabled:opacity-50">Выйти</button>}
      </header>
      {account === undefined && !failed && <p role="status">Загружаем кабинет…</p>}
      {account === null && (
        <div className="flex flex-wrap gap-3">
          <a className="inline-block rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground"
            href="/api/profi-login/telegram/">Войти через Telegram</a>
          <a className="inline-block rounded-lg border px-4 py-2 font-semibold"
            href="/january-app/index.html">Вход по логину или почте</a>
        </div>
      )}
      {account && <>
        <a className="inline-block rounded-lg border px-4 py-2 font-semibold" href="/january-app/index.html">
          Открыть мои наборы →
        </a>
        {account.products.length > 0 && <form onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); if (!needsBrief) order(); }} className="grid gap-3 rounded-2xl border bg-card p-5">
          <h2 className="text-xl font-semibold">Новый заказ</h2>
            <label htmlFor="profi-account-sku">Товар</label>
            <select id="profi-account-sku" value={selectedSku} onChange={(event) => setSku(event.target.value)}
              required disabled={busy} className="rounded-lg border bg-background px-3 py-2">
              <option value="">Выбери товар</option>
              {account.products.map((product) => <option key={product.sku} value={product.sku}>
                {product.name} · {money(product.amount_minor)}
              </option>)}
            </select>
            {!needsBrief && <button type="submit" disabled={busy || !selectedSku}
              className="justify-self-start rounded-lg bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50">
              Создать тестовый заказ
            </button>}
        </form>}
        {selectedSku === "reactive-ai" && <ReactiveBriefPreview onOrder={order} busy={busy} />}
        {selectedSku === "ai-radar" && <RadarPreview onOrder={order} busy={busy} />}
        <section aria-labelledby="profi-orders-title">
          <h2 id="profi-orders-title" className="text-xl font-semibold">Мои заказы</h2>
          {account.orders.length === 0 ? <p className="mt-2">У тебя пока нет заказов.</p> :
            <ul className="mt-3 grid gap-3">
              {account.orders.map((entry) => <li key={entry.id}
                className="flex flex-wrap justify-between gap-3 rounded-xl border bg-card p-4">
                <div>
                  <p className="font-medium">{entry.items?.join(", ") || "Заказ"}</p>
                  <p className="text-sm text-muted-foreground">{formatDate.format(new Date(entry.created_at))}</p>
                </div>
                <div>
                  <p className="font-medium">{money(entry.amount_minor)}</p>
                  <p className="text-sm text-muted-foreground">{statuses[entry.status]}</p>
                  {entry.materials_ready && (
                    <a className="mt-2 inline-block text-sm font-medium text-primary underline"
                      href={`/api/profi-account?results=${entry.id}`} download>Скачать материалы</a>
                  )}
                </div>
              </li>)}
            </ul>}
        </section>
      </>}
      {notice && <p role="status">{notice}</p>}
    </section></div>
  );
}

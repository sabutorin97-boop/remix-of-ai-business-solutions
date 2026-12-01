import { createHmac, timingSafeEqual } from "node:crypto";

export function verifiedMiniAppUser(initData: string, token: string, now = Date.now()): string | null {
  if (!token || initData.length > 4096) return null;
  const data = new URLSearchParams(initData);
  const keys = [...data.keys()];
  if (new Set(keys).size !== keys.length) return null;
  const hash = data.get("hash");
  const authDate = data.get("auth_date");
  if (!hash || !/^[0-9a-f]{64}$/.test(hash) || !authDate || !/^\d{10}$/.test(authDate)) return null;
  const age = Math.floor(now / 1000) - Number(authDate);
  if (age < -30 || age > 300) return null;
  data.delete("hash");
  data.sort();
  const canonical = [...data].map(([key, value]) => `${key}=${value}`).join("\n");
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  const expected = createHmac("sha256", secret).update(canonical).digest();
  if (!timingSafeEqual(expected, Buffer.from(hash, "hex"))) return null;
  try {
    const user = JSON.parse(data.get("user") ?? "null");
    return Number.isSafeInteger(user?.id) && user.id > 0 ? String(user.id) : null;
  } catch {
    return null;
  }
}

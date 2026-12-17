import { useSyncExternalStore } from "react";
import { z } from "zod";

/**
 * Demo account, created at checkout in the new flow. Offline: it lives in this browser's
 * localStorage. The password is checked for strength and then dropped, never stored.
 */
export const accountSchema = z.object({
  firstName: z.string(),
  lastName: z.string(),
  email: z.string(),
  phone: z.string(),
  dob: z.string(),
  createdAt: z.number(),
  bookings: z.array(
    z.object({ test: z.string().nullable(), company: z.string().nullable(), where: z.string().nullable(), amount: z.number(), paidAt: z.number() }),
  ),
});
export type Account = z.infer<typeof accountSchema>;
export type NewAccount = Omit<Account, "createdAt" | "bookings">;

const KEY = "shapeshift:account:v1";
const listeners = new Set<() => void>();
let cache: { raw: string | null; value: Account | null } = { raw: null, value: null };

function read(): Account | null {
  const raw = localStorage.getItem(KEY);
  if (raw === cache.raw) return cache.value;
  let value: Account | null = null;
  try {
    const parsed = accountSchema.safeParse(JSON.parse(raw ?? "null"));
    value = parsed.success ? parsed.data : null;
  } catch {
    value = null;
  }
  cache = { raw, value };
  return value;
}

function write(a: Account | null) {
  if (a) localStorage.setItem(KEY, JSON.stringify(a));
  else localStorage.removeItem(KEY);
  listeners.forEach((l) => l());
}

export const accountStore = {
  get: read,
  signOut: () => write(null),
  /** Creates the account (or reuses the signed-in one) and records the paid booking, in one step. */
  createAndBook(details: NewAccount | null, item: Account["bookings"][number]): Account {
    const current = read();
    const base: Account = current ?? { ...(details as NewAccount), createdAt: Date.now(), bookings: [] };
    const next = { ...base, bookings: [item, ...base.bookings] };
    write(next);
    return next;
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

export function useAccount(): Account | null {
  return useSyncExternalStore(accountStore.subscribe, accountStore.get, () => null);
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** At least 8 characters with a letter and a number. */
export function passwordOk(p: string) {
  return p.length >= 8 && /[a-z]/i.test(p) && /\d/.test(p);
}

/** "2125550123" → "(212) 555-0123" */
export function formatPhone(raw: string) {
  const d = raw.replace(/\D/g, "").replace(/^1/, "").slice(0, 10);
  if (d.length < 4) return d;
  if (d.length < 7) return `(${d.slice(0, 3)}) ${d.slice(3)}`;
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

/** An adult date of birth as YYYY-MM-DD (the date input's value). */
export function dobOk(iso: string, now = new Date()) {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return false;
  const age = (now.getTime() - d.getTime()) / (365.25 * 24 * 3600 * 1000);
  return age >= 18 && age < 120;
}

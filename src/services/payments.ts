import { z } from "zod";
import type { Category } from "@/types/expense";
import { MONTHS } from "@/types/expense";

const endpoint = import.meta.env.VITE_APPS_SCRIPT_URL;
export const paymentStorageKey = `budget:payments:${import.meta.env.VITE_GOOGLE_SPREADSHEET_ID}:${endpoint}`;

const paymentSchema = z.object({
  id: z.string().min(1),
  merchant: z.string(),
  amountCents: z.number().int().positive(),
  paidAt: z.iso.datetime(),
  month: z.enum(MONTHS),
  day: z.number().int().min(1).max(31),
  duplicate: z.boolean(),
  suggestion: z.string().nullable(),
  posting: z.string().nullable(),
});
export type Payment = z.infer<typeof paymentSchema>;
export type PaymentDecision =
  | { action: "approvePayment"; category: string; confirmDuplicate: boolean }
  | { action: "skipPayment" };

const suggestions: [RegExp, string[]][] = [
  [
    /\b(lidl|biedronka|aldi|kaufland|auchan|carrefour)\b/i,
    ["Spożywcze", "Zakupy spożywcze", "Artykuły spożywcze", "Żywność"],
  ],
  [/\b(orlen|shell|bp)\b/i, ["Paliwo", "Benzyna"]],
  [
    /\b(kawiarnia|starbucks|costa coffee)\b/i,
    ["Restauracje", "Kawiarnie", "Jedzenie na mieście"],
  ],
  [/\b(uber|bolt)\b(?!\s*(eats|food))/i, ["Taksówki", "Taxi"]],
];

export function suggestCategory(payment: Payment, categories: Category[]) {
  if (payment.posting) return payment.posting;
  const labels = categories.flatMap((group) => Object.values(group).flat());
  if (payment.suggestion) {
    return labels.includes(payment.suggestion) ? payment.suggestion : "";
  }
  const names =
    suggestions.find(([pattern]) => pattern.test(payment.merchant))?.[1] ?? [];
  for (const name of names) {
    const label = labels.find(
      (item) => item.toLowerCase() === name.toLowerCase()
    );
    if (label) return label;
  }
  return "";
}

async function request(key: string, payload: object, signal?: AbortSignal) {
  if (!endpoint) throw Error("Brak adresu Apps Script w konfiguracji Budżetu.");
  if (import.meta.env.PROD && !endpoint.startsWith("https://")) {
    throw Error("Płatności wymagają adresu HTTPS.");
  }
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const timeout = setTimeout(cancel, 25_000);
  signal?.addEventListener("abort", cancel);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      credentials: "omit",
      cache: "no-store",
      body: JSON.stringify({
        ...payload,
        key,
        spreadsheetId: import.meta.env.VITE_GOOGLE_SPREADSHEET_ID,
      }),
      signal: controller.signal,
    });
    if (!response.ok) throw Error();
    const result = await response.json();
    if (result?.success === false && typeof result.error === "string") {
      return { error: result.error || "Skrypt odrzucił operację." };
    }
    if (result?.success !== true) throw Error();
    return { payments: result.payments as unknown };
  } catch {
    throw Error(
      "Brak potwierdzenia z Apps Script. Sprawdź połączenie i odśwież listę."
    );
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", cancel);
  }
}

export async function listPayments(key: string, signal?: AbortSignal) {
  const result = await request(key, { action: "listPayments" }, signal);
  if (result.error) throw Error(result.error);
  const parsed = paymentSchema.array().safeParse(result.payments);
  if (!parsed.success) throw Error("Sprawdź wersję wdrożenia Apps Script.");
  return parsed.data;
}

export async function decidePayment(
  key: string,
  payment: Payment,
  decision: PaymentDecision
) {
  const result = await request(key, { ...decision, id: payment.id });
  if (result.error) throw Error(result.error);
}

import { useEffect, useState } from "react";
import { useMutation, useQuery, type QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  decidePayment,
  listPayments,
  paymentStorageKey,
  type Payment,
  type PaymentDecision,
} from "./payments";
import {
  getDayAmounts,
  removeDayAmountsCache,
  removeMonthlyDashboardCache,
} from "./googleSheets";
import { readBudgetEntryDraft } from "@/lib/expenseDraft";
import { getMonthlyBudgetQueueRecords } from "./budgetQueue";

const queryKey = ["payments"];

export function usePayments(authenticated: boolean, client: QueryClient) {
  const [key, setKey] = useState(
    () => localStorage.getItem(paymentStorageKey) ?? ""
  );
  const query = useQuery(
    {
      queryKey,
      queryFn: ({ signal }) => listPayments(key, signal),
      enabled: authenticated && Boolean(key),
      staleTime: 0,
      retry: false,
      refetchInterval: 60_000,
      refetchOnWindowFocus: "always",
      refetchOnReconnect: "always",
    },
    client
  );

  useEffect(() => {
    function syncKey(event: StorageEvent) {
      if (event.key !== paymentStorageKey && event.key !== null) return;
      client.removeQueries({ queryKey });
      setKey(localStorage.getItem(paymentStorageKey) ?? "");
    }
    window.addEventListener("storage", syncKey);
    return () => window.removeEventListener("storage", syncKey);
  }, [client]);

  const mutation = useMutation(
    {
      networkMode: "always",
      gcTime: 0,
      retry: false,
      mutationFn: async ({
        payment,
        decision,
      }: {
        payment: Payment;
        decision: PaymentDecision;
      }) => {
        if (!navigator.onLine) throw Error("Połącz się z internetem.");
        if (decision.action === "approvePayment") {
          const draft = readBudgetEntryDraft("expense");
          if (
            draft?.price &&
            draft.month === payment.month &&
            Number(draft.day) === payment.day &&
            draft.category === decision.category
          ) {
            throw Error(
              "W zakładce „Dodaj” masz szkic dla tej samej kategorii i dnia. Zapisz go lub wyczyść kwotę."
            );
          }
          const records = await getMonthlyBudgetQueueRecords(payment.month);
          if (
            records.some(
              (r) =>
                r.entryType === "expense" &&
                r.day === payment.day &&
                r.category === decision.category
            )
          ) {
            throw Error(
              "Najpierw zsynchronizuj ręczny wpis w tej kategorii i dniu."
            );
          }
        }
        try {
          await decidePayment(key, payment, decision);
        } finally {
          // Utrata odpowiedzi nie oznacza, że arkusz nie został zmieniony.
          if (decision.action === "approvePayment") {
            const { month, day } = payment;
            removeMonthlyDashboardCache(month);
            removeDayAmountsCache(month, day, "expense");
            void client.invalidateQueries({
              queryKey: ["monthly-dashboard", month],
            });
            void client.invalidateQueries({
              queryKey: ["category-budget-status", month],
            });
            void getDayAmounts(month, day, { forceRefresh: true }).catch(
              () => undefined
            );
          }
        }
      },
      onSuccess: (_, { payment, decision }) => {
        client.setQueryData<Payment[]>(queryKey, (old) =>
          old
            ?.filter((p) => p.id !== payment.id)
            .map((p) =>
              decision.action === "approvePayment" &&
              payment.merchant &&
              p.merchant.toLowerCase() === payment.merchant.toLowerCase()
                ? { ...p, suggestion: decision.category }
                : p
            )
        );
        toast.success(
          decision.action === "skipPayment"
            ? "Pominięto płatność"
            : "Dodano wydatek do budżetu"
        );
      },
      onSettled: () => {
        void client.invalidateQueries({ queryKey });
      },
    },
    client
  );

  async function connect(token: string) {
    const data = await listPayments(token);
    localStorage.setItem(paymentStorageKey, token);
    client.setQueryData(queryKey, data);
    setKey(token);
  }

  function disconnect() {
    localStorage.removeItem(paymentStorageKey);
    client.removeQueries({ queryKey });
    setKey("");
    mutation.reset();
  }

  return { connected: Boolean(key), connect, disconnect, query, mutation };
}

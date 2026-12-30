import { useState, type RefObject } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  Car,
  Check,
  ChevronRight,
  CircleCheck,
  Coffee,
  CreditCard,
  Fuel,
  RefreshCw,
  Settings2,
  ShoppingCart,
  TriangleAlert,
} from "lucide-react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { ThemeToggle } from "./ThemeToggle";
import { CategoryCombobox } from "./CategoryCombobox";
import type { AppTheme } from "@/lib/theme";
import { usePullToRefresh } from "@/lib/usePullToRefresh";
import { getCategories } from "@/services/googleSheets";
import { suggestCategory, type Payment } from "@/services/payments";
import type { usePayments } from "@/services/usePayments";
import type { Category } from "@/types/expense";

type Inbox = ReturnType<typeof usePayments>;
const money = new Intl.NumberFormat("pl-PL", {
  style: "currency",
  currency: "PLN",
});
const date = new Intl.DateTimeFormat("pl-PL", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Europe/Warsaw",
});
const time = new Intl.DateTimeFormat("pl-PL", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Warsaw",
});

function MerchantIcon({ category }: { category: string }) {
  const [Icon, color] = /spożyw|zakupy|żywność/i.test(category)
    ? [
        ShoppingCart,
        "bg-green-100 text-green-800 dark:bg-green-400/15 dark:text-green-300",
      ]
    : /paliwo|benzyna/i.test(category)
      ? [
          Fuel,
          "bg-orange-100 text-orange-800 dark:bg-orange-400/15 dark:text-orange-300",
        ]
      : /kawiarn|restaurac/i.test(category)
        ? [
            Coffee,
            "bg-rose-100 text-rose-800 dark:bg-rose-400/15 dark:text-rose-300",
          ]
        : /taxi|taksów/i.test(category)
          ? [
              Car,
              "bg-violet-100 text-violet-800 dark:bg-violet-400/15 dark:text-violet-300",
            ]
          : [
              CreditCard,
              "bg-blue-100 text-blue-800 dark:bg-blue-400/15 dark:text-blue-300",
            ];
  return (
    <span
      className={`grid size-10 shrink-0 place-items-center rounded-xl ${color}`}
    >
      <Icon className="size-5" />
    </span>
  );
}

function ConnectPhone({
  connect,
  offline,
}: {
  connect: Inbox["connect"];
  offline: boolean;
}) {
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="sheet space-y-4 p-5"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setError("");
        try {
          await connect(token.trim());
        } catch (reason) {
          setError(
            reason instanceof Error ? reason.message : "Nie udało się połączyć."
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2 className="text-lg font-semibold">Połącz ten telefon</h2>
      <p className="text-sm text-muted-foreground">
        Tu pojawią się Twoje płatności Apple Pay przesłane przez Skróty. Do
        wspólnego budżetu trafią po zatwierdzeniu.
      </p>
      <label className="block text-sm font-medium">
        Klucz aplikacji
        <Input
          className="mt-2"
          type="password"
          autoComplete="off"
          placeholder="Wklej swój klucz"
          value={token}
          onChange={(event) => setToken(event.target.value)}
        />
      </label>
      <p className="text-sm text-muted-foreground">
        Użyj klucza „app” ze swojego profilu w Apps Script. Zapiszemy go w tej
        przeglądarce. Klucz „shortcut” wklej tylko w Skrótach.
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button className="w-full" disabled={busy || offline || !token.trim()}>
        {busy ? "Łączenie…" : "Połącz telefon"}
      </Button>
    </form>
  );
}

function PaymentDetails({
  payment,
  categories,
  mutation,
  offline,
  back,
}: {
  payment: Payment;
  categories: Category[];
  mutation: Inbox["mutation"];
  offline: boolean;
  back: () => void;
}) {
  const [choice, setChoice] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const category =
    payment.posting || choice || suggestCategory(payment, categories);
  const amount = money.format(payment.amountCents / 100);
  const paidAt = new Date(payment.paidAt);
  const busy = mutation.isPending;
  const disabled = busy || offline;
  const needsConfirmation = payment.duplicate && !payment.posting;
  return (
    <div className="space-y-4 [@media(max-height:700px)]:space-y-2">
      <Button
        size="sm"
        variant="ghost"
        className="-ml-3 text-tint"
        onClick={back}
      >
        <ArrowLeft className="size-4" />
        Wszystkie płatności
      </Button>
      <div className="sheet flex flex-col items-center gap-1 px-3 py-5 text-center [@media(max-height:700px)]:py-2">
        <MerchantIcon category={category} />
        <h2 className="mt-1 max-w-full text-lg font-semibold wrap-anywhere">
          {payment.merchant || "Nieznany sprzedawca"}
        </h2>
        <p className="text-[clamp(1.75rem,9.7vw,2.375rem)] leading-tight font-bold tracking-tight tabular-nums">
          {amount}
        </p>
        <p className="text-sm text-muted-foreground">
          {date.format(paidAt)}, godz. {time.format(paidAt)}
        </p>
      </div>
      {needsConfirmation && (
        <label className="flex min-h-11 gap-3 rounded-xl bg-amber-100 p-3 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100 [@media(max-height:700px)]:p-2">
          <input
            type="checkbox"
            className="mt-1 size-5 shrink-0 accent-action"
            checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)}
            disabled={busy}
          />
          <span>
            <strong>Możliwy duplikat.</strong> To osobny zakup.
          </span>
        </label>
      )}
      <div className="space-y-2 px-0.5">
        <p className="text-sm font-medium">
          {category && !choice && !payment.posting
            ? "Sugerowana kategoria"
            : "Kategoria wydatku"}
        </p>
        <CategoryCombobox
          categories={categories}
          value={category}
          onChange={setChoice}
          disabled={busy || Boolean(payment.posting) || !categories.length}
        />
        {payment.posting && (
          <p className="text-sm">
            Zapis wymaga potwierdzenia. Dokończ go w tej samej kategorii.
          </p>
        )}
      </div>
      {mutation.error && mutation.variables?.payment.id === payment.id && (
        <p role="alert" className="text-sm text-destructive">
          {mutation.error.message}
        </p>
      )}
      <Button
        className="w-full"
        disabled={disabled || !category || (needsConfirmation && !confirmed)}
        onClick={() =>
          mutation.mutate({
            payment,
            decision: {
              action: "approvePayment",
              category,
              confirmDuplicate: confirmed || Boolean(payment.posting),
            },
          })
        }
      >
        <Check className="size-5" />
        {busy
          ? "Rozliczanie…"
          : payment.posting
            ? "Dokończ zapis"
            : `Dodaj ${amount}`}
      </Button>
      {!payment.posting && (
        <Button
          className="w-full text-tint"
          variant="ghost"
          disabled={disabled}
          onClick={() =>
            mutation.mutate({ payment, decision: { action: "skipPayment" } })
          }
        >
          Pomiń płatność
        </Button>
      )}
    </div>
  );
}

export function Payments({
  inbox,
  theme,
  onThemeToggle,
  offline,
  scrollContainerRef,
}: {
  inbox: Inbox;
  theme: AppTheme;
  onThemeToggle: () => void;
  offline: boolean;
  scrollContainerRef: RefObject<HTMLElement | null>;
}) {
  const { connected, connect, disconnect, query, mutation } = inbox;
  const [selected, setSelected] = useState("");
  const [settings, setSettings] = useState(false);
  const categories = useQuery({
    queryKey: ["categories"],
    queryFn: getCategories,
    staleTime: Infinity,
    retry: 1,
  });
  const payments = query.data ?? [];
  const current = payments.find((p) => p.id === selected);
  const refresh = async () => {
    await Promise.all([
      query.refetch(),
      categories.isError && categories.refetch(),
    ]);
  };
  usePullToRefresh(
    refresh,
    connected && !offline && !mutation.isPending,
    scrollContainerRef
  );
  function open(id: string) {
    setSelected(id);
    if (!mutation.isPending) mutation.reset();
    scrollContainerRef.current?.scrollTo(0, 0);
  }
  return (
    <section aria-label="Płatności">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-1 px-1 [@media(max-height:700px)]:mb-1">
        <h1 className="screen-title">Płatności</h1>
        <div className="flex gap-1">
          {connected && (
            <>
              <Button
                variant="glass"
                size="icon-sm"
                aria-label="Odśwież płatności"
                disabled={offline || query.isFetching || mutation.isPending}
                onClick={refresh}
              >
                <RefreshCw
                  className={`size-5 ${query.isFetching ? "animate-spin" : ""}`}
                />
              </Button>
              <Button
                variant="glass"
                size="icon-sm"
                aria-label="Ustawienia płatności"
                aria-expanded={settings}
                onClick={() => setSettings(!settings)}
              >
                <Settings2 className="size-5" />
              </Button>
            </>
          )}
          <ThemeToggle theme={theme} onToggle={onThemeToggle} />
        </div>
      </header>
      {offline && (
        <p role="status" className="sheet mb-4 p-3 text-sm">
          Płatności Apple Pay wymagają połączenia z internetem.
        </p>
      )}
      {!connected ? (
        <ConnectPhone connect={connect} offline={offline} />
      ) : settings ? (
        <div className="sheet space-y-4 p-5">
          <p className="text-sm">
            Odłączenie usunie klucz z tej przeglądarki. Płatności zostaną w
            kolejce, a automatyzacja w Skrótach pozostanie aktywna.
          </p>
          <Button
            className="w-full"
            variant="outline"
            disabled={mutation.isPending}
            onClick={() => {
              disconnect();
              open("");
              setSettings(false);
            }}
          >
            Odłącz telefon
          </Button>
          <Button
            className="w-full"
            variant="ghost"
            onClick={() => setSettings(false)}
          >
            Wróć
          </Button>
        </div>
      ) : (
        <>
          {query.error && (
            <p role="alert" className="mb-4 text-sm text-destructive">
              {query.error.message}
            </p>
          )}
          {categories.isError && (
            <p role="alert" className="mb-4 text-sm text-destructive">
              Nie udało się pobrać kategorii. Odśwież płatności.
            </p>
          )}
          {current ? (
            <PaymentDetails
              key={current.id}
              payment={current}
              categories={categories.data ?? []}
              mutation={mutation}
              offline={offline}
              back={() => open("")}
            />
          ) : !query.data ? (
            query.isFetching && <p role="status">Pobieranie płatności…</p>
          ) : !payments.length ? (
            <div className="sheet px-4 py-8 text-center">
              <CircleCheck className="mx-auto mb-3 size-10 text-green-600" />
              <h2 className="font-semibold">Wszystko rozliczone</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Tu pojawią się kolejne płatności ze Skrótów.
              </p>
            </div>
          ) : (
            <>
              <h2 className="mb-3 px-1 text-base font-medium text-muted-foreground">
                Do rozliczenia ({payments.length})
              </h2>
              <ul className="sheet divide-y divide-border px-4">
                {payments.map((p) => {
                  const label = suggestCategory(p, categories.data ?? []);
                  return (
                    <li key={p.id}>
                      <button
                        data-slot="payment"
                        className="flex w-full items-center gap-2 rounded-lg py-[18px] text-left hover:bg-muted/60"
                        onClick={() => open(p.id)}
                      >
                        <MerchantIcon category={label} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">
                            {p.merchant || "Nieznany sprzedawca"}
                          </span>
                          <span className="block text-sm text-muted-foreground">
                            {label || "Wybierz kategorię"}
                          </span>
                          {p.duplicate && (
                            <span className="flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400">
                              <TriangleAlert className="size-3" />
                              Możliwy duplikat
                            </span>
                          )}
                        </span>
                        <span className="max-w-[42%] text-right font-semibold tabular-nums">
                          {money.format(p.amountCents / 100)}
                        </span>
                        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  );
}

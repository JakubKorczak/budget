import {
  getCategoryBudgetProgress,
  type CategoryBudgetAmounts,
  type CategoryBudgetProgress,
} from "@/lib/categoryBudget";
import { cn } from "@/lib/utils";

const currencyFormatter = new Intl.NumberFormat("pl-PL", {
  style: "currency",
  currency: "PLN",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const percentageFormatter = new Intl.NumberFormat("pl-PL", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
});

function describeProgress(progress: CategoryBudgetProgress, isSalary: boolean) {
  const difference = currencyFormatter.format(Math.abs(progress.difference));
  if (isSalary) {
    if (progress.percentage === null) {
      return progress.state === "unplanned"
        ? "Nie zaplanowano tego wynagrodzenia"
        : "Wpływ poza planem";
    }
    if (progress.state === "over") return `Powyżej planu o ${difference}`;
    if (progress.state === "under") return `Do planu brakuje ${difference}`;
    return "Plan zrealizowany w całości";
  }

  if (progress.state === "over") return `Przekroczono o ${difference}`;
  if (progress.state === "under") return `Pozostało ${difference}`;
  if (progress.state === "met") return "Plan wykorzystany w całości";
  return "Nie zaplanowano wydatków w tej kategorii";
}

function PendingValue({ width }: { width: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-block h-[0.8em] max-w-full rounded-full bg-track align-middle motion-safe:animate-pulse",
        width
      )}
    />
  );
}

export function EntryBudgetProgress({
  amounts,
  isSalary,
}: {
  amounts: CategoryBudgetAmounts | undefined;
  isSalary: boolean;
}) {
  const progress = amounts && getCategoryBudgetProgress(amounts);
  const { percentage, state } = progress ?? {};
  const overBudget = !isSalary && state === "over";
  const positive = isSalary
    ? state === "over" || state === "met"
    : state === "under";

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="text-sm font-semibold text-foreground">
          Realizacja planu
        </p>
        <p className="shrink-0 text-sm font-semibold tabular-nums text-tint">
          {percentage === undefined ? (
            <PendingValue width="w-10" />
          ) : percentage === null ? (
            "Brak planu"
          ) : (
            `${percentageFormatter.format(percentage)}%`
          )}
        </p>
      </div>
      <div className="mt-3 [@media(max-height:600px)]:mt-1 grid grid-cols-2 gap-3 [&>div:last-child]:text-right">
        <div>
          <p className="text-xs text-muted-foreground">Plan</p>
          <p className="font-medium tabular-nums">
            {progress ? (
              currencyFormatter.format(progress.planned)
            ) : (
              <PendingValue width="w-20" />
            )}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">
            {isSalary ? "Otrzymano" : "Wydano"}
          </p>
          <p className="font-medium tabular-nums">
            {progress ? (
              currencyFormatter.format(progress.actual)
            ) : (
              <PendingValue width="w-16" />
            )}
          </p>
        </div>
      </div>
      {percentage !== null && (
        <div
          className="mt-3 [@media(max-height:600px)]:mt-1 h-2 overflow-hidden rounded-full bg-track"
          aria-hidden="true"
        >
          {percentage !== undefined && (
            <div
              className={cn(
                "h-full rounded-full transition-[width]",
                overBudget
                  ? "bg-red-500"
                  : state === "met" || state === "over"
                    ? "bg-emerald-500"
                    : "bg-linear-to-r from-blue-600 to-sky-400"
              )}
              style={{ width: `${Math.min(100, Math.max(0, percentage))}%` }}
            />
          )}
        </div>
      )}
      <p
        className={cn(
          "mt-2 text-sm font-medium",
          overBudget
            ? "text-red-700 dark:text-red-300"
            : positive
              ? "text-emerald-700 dark:text-emerald-300"
              : "text-foreground"
        )}
      >
        {progress ? (
          describeProgress(progress, isSalary)
        ) : (
          <>
            <span className="sr-only">Pobieranie realizacji planu</span>
            <PendingValue width="w-36" />
          </>
        )}
      </p>
    </>
  );
}

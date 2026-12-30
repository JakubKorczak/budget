import { useLayoutEffect, useRef } from "react";
import { CreditCard, PlusCircle, WalletCards } from "lucide-react";

const tabs = [
  ["entry", "Dodaj", PlusCircle],
  ["payments", "Płatności", CreditCard],
  ["month", "Ten miesiąc", WalletCards],
] as const;

export type BudgetView = (typeof tabs)[number][0];

interface BottomNavProps {
  activeView: BudgetView;
  onChange: (view: BudgetView) => void;
  pendingPayments: number;
}

export function BottomNav({
  activeView,
  onChange,
  pendingPayments,
}: BottomNavProps) {
  const ref = useRef<HTMLElement>(null);

  // The labels may wrap with larger fonts. Reserve space for the actual bar.
  useLayoutEffect(() => {
    const nav = ref.current!;
    const root = document.documentElement;
    const iosPwa = "standalone" in navigator && navigator.standalone === true;
    const measure = () => {
      root.style.setProperty("--nav-height", nav.offsetHeight + "px");
      if (iosPwa) {
        // iOS may already reserve space below the standalone viewport.
        // The labels also sit 14px above the bottom of the glass.
        const reserved = Math.max(0, window.screen.height - root.clientHeight);
        root.style.setProperty(
          "--nav-bottom",
          `max(8px, calc(var(--sab) - 14px - ${reserved}px))`
        );
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    if (iosPwa) observer.observe(root);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--nav-height");
      if (iosPwa) root.style.removeProperty("--nav-bottom");
    };
  }, []);

  const index = tabs.findIndex(([view]) => view === activeView);
  return (
    <nav
      ref={ref}
      aria-label="Główna nawigacja"
      className="budget-bottom-nav glass"
    >
      <div className="relative grid grid-cols-3">
        <span
          aria-hidden="true"
          className="nav-indicator"
          style={{ transform: `translateX(${index * 100}%)` }}
        />
        {tabs.map(([view, label, Icon]) => {
          const badge = view === "payments" && pendingPayments > 0;
          return (
            <button
              key={view}
              type="button"
              data-slot="navigation"
              aria-label={
                badge ? `Płatności, do rozliczenia ${pendingPayments}` : label
              }
              aria-current={activeView === view ? "page" : undefined}
              onClick={() => onChange(view)}
              className="relative flex min-h-[56px] flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1 text-[min(.75rem,4.7vw)] leading-tight font-medium transition-colors aria-[current=page]:font-bold aria-[current=page]:text-tint"
            >
              <span className="relative" aria-hidden="true">
                <Icon className="size-[24px]" />
                {badge && (
                  <span className="absolute -top-[4px] left-[16px] min-w-[18px] rounded-full bg-rose-700 px-[4px] text-[11px] leading-[18px] font-semibold text-white">
                    {pendingPayments > 99 ? "99+" : pendingPayments}
                  </span>
                )}
              </span>
              <span className="max-w-full wrap-anywhere">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

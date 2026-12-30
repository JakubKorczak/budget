import { useEffect, useRef, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster, toast } from "sonner";
import { BottomNav, type BudgetView } from "./components/BottomNav";
import "./App.css";

import { ExpenseForm } from "./components/ExpenseForm";
import { Payments } from "./components/Payments";
import { usePayments } from "./services/usePayments";
import { Login } from "./components/Login";
import { MonthDashboard } from "./components/MonthDashboard";
import { ThemeToggle } from "./components/ThemeToggle";
import type { BudgetEntryType } from "./services/googleSheets";
import {
  startBudgetQueueSync,
  subscribeBudgetQueue,
  type BudgetQueueSnapshot,
} from "./services/budgetQueue";
import {
  applyTheme,
  getPreferredTheme,
  getStoredTheme,
  THEME_STORAGE_KEY,
  type AppTheme,
} from "./lib/theme";

// Hasło można zmienić w pliku .env
const CORRECT_PASSWORD = import.meta.env.VITE_APP_PASSWORD || "budżet2025";
const SESSION_KEY = "budget_app_session";
const EMPTY_QUEUE_SNAPSHOT: BudgetQueueSnapshot = {
  pending: 0,
  syncing: 0,
  problems: [],
  offline: typeof navigator !== "undefined" && !navigator.onLine,
};

// Konfiguracja React Query
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5, // 5 minut
      retry: 3,
    },
  },
});

function App() {
  const [theme, setTheme] = useState<AppTheme>(getPreferredTheme);
  const [entryType, setEntryType] = useState<BudgetEntryType>("expense");
  const [activeView, setActiveView] = useState<BudgetView>("entry");
  const [queueSnapshot, setQueueSnapshot] =
    useState<BudgetQueueSnapshot>(EMPTY_QUEUE_SNAPSHOT);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Inicjalizuj state na podstawie localStorage
  const [isAuthenticated, setIsAuthenticated] = useState(() => {
    const session = localStorage.getItem(SESSION_KEY);
    return session === CORRECT_PASSWORD;
  });

  const inbox = usePayments(isAuthenticated, queryClient);
  const pendingPayments = inbox.query.data?.length ?? 0;

  useEffect(() => {
    scrollContainerRef.current?.scrollTo(0, 0);
  }, [activeView]);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    if (!isAuthenticated) {
      return;
    }
    return startBudgetQueueSync();
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) return;
    return subscribeBudgetQueue(setQueueSnapshot);
  }, [isAuthenticated]);

  useEffect(() => {
    if (getStoredTheme()) {
      return;
    }

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const handleSystemThemeChange = (event: MediaQueryListEvent) => {
      if (getStoredTheme()) {
        return;
      }
      setTheme(event.matches ? "dark" : "light");
    };

    mediaQuery.addEventListener("change", handleSystemThemeChange);
    return () => {
      mediaQuery.removeEventListener("change", handleSystemThemeChange);
    };
  }, []);

  const handleThemeToggle = () => {
    setTheme((currentTheme) => {
      const nextTheme = currentTheme === "dark" ? "light" : "dark";
      localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
      return nextTheme;
    });
  };

  const handleLogin = (password: string) => {
    if (password === CORRECT_PASSWORD) {
      setIsAuthenticated(true);
      // Zapisz sesję permanentnie w localStorage
      localStorage.setItem(SESSION_KEY, password);
      toast.success("Zalogowano pomyślnie!");
    } else {
      toast.error("Nieprawidłowe hasło! Spróbuj ponownie.");
    }
  };

  // Ekran logowania
  if (!isAuthenticated) {
    return (
      <QueryClientProvider client={queryClient}>
        <Toaster position="bottom-center" richColors theme={theme} />
        <div className="relative h-full">
          <ThemeToggle
            theme={theme}
            onToggle={handleThemeToggle}
            className="fixed top-[calc(env(safe-area-inset-top)+1rem)] right-[calc(env(safe-area-inset-right)+1rem)] z-20"
          />
          <Login onLogin={handleLogin} />
        </div>
      </QueryClientProvider>
    );
  }

  // Główna aplikacja
  return (
    <QueryClientProvider client={queryClient}>
      <Toaster
        position="bottom-center"
        richColors
        theme={theme}
        offset={{ bottom: "var(--nav-clearance)" }}
        mobileOffset={{ bottom: "var(--nav-clearance)" }}
      />
      <div
        ref={scrollContainerRef}
        className="budget-app-shell h-full overflow-y-auto text-foreground"
      >
        <div className="budget-app-viewport mx-auto w-full max-w-[440px]">
          <main className="w-full">
            {activeView === "entry" ? (
              <ExpenseForm
                key={entryType}
                entryType={entryType}
                onEntryTypeChange={setEntryType}
                theme={theme}
                onThemeToggle={handleThemeToggle}
                queueSnapshot={queueSnapshot}
                scrollContainerRef={scrollContainerRef}
              />
            ) : activeView === "payments" ? (
              <Payments
                inbox={inbox}
                offline={queueSnapshot.offline}
                theme={theme}
                onThemeToggle={handleThemeToggle}
                scrollContainerRef={scrollContainerRef}
              />
            ) : (
              <MonthDashboard
                theme={theme}
                onThemeToggle={handleThemeToggle}
                queueSnapshot={queueSnapshot}
                onOpenEntries={() => setActiveView("entry")}
                scrollContainerRef={scrollContainerRef}
              />
            )}
          </main>
        </div>
      </div>
      <BottomNav
        activeView={activeView}
        pendingPayments={pendingPayments}
        onChange={setActiveView}
      />
    </QueryClientProvider>
  );
}

export default App;

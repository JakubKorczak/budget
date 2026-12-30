export type AppTheme = "light" | "dark";

export const THEME_STORAGE_KEY = "budget_app_theme";

export function getStoredTheme(): AppTheme | null {
  const storedTheme = localStorage.getItem(THEME_STORAGE_KEY);
  return storedTheme === "light" || storedTheme === "dark"
    ? storedTheme
    : null;
}

export function getPreferredTheme(): AppTheme {
  const storedTheme = getStoredTheme();
  if (storedTheme) {
    return storedTheme;
  }

  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

export function applyTheme(theme: AppTheme) {
  const isDark = theme === "dark";
  const themeColor = isDark ? "#13243e" : "#daedff";
  document.documentElement.classList.toggle("dark", isDark);
  document.documentElement.style.colorScheme = theme;
  document.documentElement.style.setProperty("--theme-color", themeColor);

  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", themeColor);
}

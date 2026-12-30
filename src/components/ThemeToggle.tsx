import { Moon, Sun } from "lucide-react";

import type { AppTheme } from "@/lib/theme";
import { Button } from "@/components/ui/button";

interface ThemeToggleProps {
  theme: AppTheme;
  onToggle: () => void;
  className?: string;
}

export function ThemeToggle({ theme, onToggle, className }: ThemeToggleProps) {
  const isDark = theme === "dark";
  const label = isDark ? "Włącz jasny motyw" : "Włącz ciemny motyw";

  return (
    <Button
      type="button"
      variant="glass"
      size="icon-sm"
      className={className}
      onClick={onToggle}
      aria-label={label}
      title={label}
    >
      {isDark ? <Sun className="size-5" /> : <Moon className="size-5" />}
    </Button>
  );
}

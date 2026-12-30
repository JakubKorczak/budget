import { useMemo, useState, useCallback } from "react";
import { ChevronsUpDown, Check, Search } from "lucide-react";

import type { Category } from "@/types/expense";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
import { cn } from "@/lib/utils";

interface CategoryComboboxProps {
  categories: Category[];
  value?: string;
  onChange: (newValue: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
  id?: string;
  inline?: boolean;
  onOpenChange?: (open: boolean) => void;
}

interface CategorySection {
  groupName: string;
  items: string[];
}

function buildSections(
  categories: Category[],
  query: string
): CategorySection[] {
  const normalizedQuery = query.trim().toLowerCase();

  return categories
    .map((categoryGroup) => {
      const groupName = Object.keys(categoryGroup)[0];
      const items = categoryGroup[groupName] ?? [];

      const filteredItems = items.filter((item) => {
        if (!normalizedQuery) return true;
        return item.toLowerCase().includes(normalizedQuery);
      });

      return { groupName, items: filteredItems } as CategorySection;
    })
    .filter((section) => section.items.length > 0);
}

export function CategoryCombobox({
  categories,
  value,
  onChange,
  placeholder = "Wybierz kategorię...",
  searchPlaceholder = "Szukaj kategorii...",
  emptyMessage = "Brak kategorii dla tego filtra",
  disabled,
  id,
  inline = false,
  onOpenChange,
}: CategoryComboboxProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const sections = useMemo(
    () => buildSections(categories, search),
    [categories, search]
  );
  const selectedLabel = value?.trim().length ? value : placeholder;
  const hasResults = sections.length > 0;

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      setOpen(nextOpen);
      onOpenChange?.(nextOpen);
      if (!nextOpen) {
        setSearch("");
      }
    },
    [onOpenChange]
  );

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          aria-label={selectedLabel}
          type="button"
          variant={inline ? "ghost" : "outline"}
          className={
            inline
              ? "min-h-11 flex-auto justify-end rounded-lg p-0 text-right font-normal text-muted-foreground hover:bg-transparent"
              : "w-full justify-between px-4 text-left font-normal"
          }
          disabled={disabled}
        >
          <span
            className={cn(
              "min-w-0 wrap-anywhere",
              !value && "text-muted-foreground"
            )}
          >
            {selectedLabel}
          </span>
          <ChevronsUpDown className="size-4 opacity-60" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        aria-label={placeholder}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          if (event.currentTarget instanceof HTMLElement) {
            event.currentTarget.focus({ preventScroll: true });
          }
        }}
        className="overflow-hidden rounded-2xl p-0"
        align={inline ? "center" : "start"}
        side="bottom"
        avoidCollisions
        collisionPadding={12}
        style={{
          width: inline
            ? "min(25rem, 100vw - 32px)"
            : "var(--radix-popover-trigger-width)",
          maxWidth: "calc(100vw - 32px)",
        }}
      >
        <label className="p-3 border-b border-border flex items-center gap-2">
          <Search className="size-4 text-muted-foreground" />
          <Input
            aria-label={searchPlaceholder}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={searchPlaceholder}
            className="border-0 shadow-none focus-visible:ring-0 h-10 p-0"
          />
        </label>
        <div
          className="overflow-y-auto overscroll-contain"
          style={{
            maxHeight:
              "clamp(6rem, var(--radix-popover-content-available-height) - 5rem - var(--picker-inset, 0px), 24rem)",
          }}
        >
          {hasResults ? (
            sections.map((section) => (
              <div key={section.groupName}>
                <div className="px-3 py-2 text-xs font-bold text-muted-foreground bg-muted uppercase tracking-wide">
                  {section.groupName}
                </div>
                {section.items.map((item) => (
                  <button
                    key={`${section.groupName}-${item}`}
                    type="button"
                    className={cn(
                      "w-full flex items-center justify-between px-3 py-3 text-left text-base",
                      "hover:bg-accent focus-visible:bg-accent wrap-anywhere",
                      value === item
                        ? "text-blue-600 font-semibold dark:text-blue-400"
                        : "text-popover-foreground"
                    )}
                    onClick={() => {
                      onChange(item);
                      handleOpenChange(false);
                      setSearch("");
                    }}
                  >
                    <span>{item}</span>
                    {value === item && <Check className="size-4" />}
                  </button>
                ))}
              </div>
            ))
          ) : (
            <div className="px-4 py-6 text-center text-sm text-muted-foreground">
              {emptyMessage}
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

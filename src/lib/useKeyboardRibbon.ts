import { useLayoutEffect, useRef, type RefObject } from "react";

// Ignore small changes caused by browser controls or safe area insets.
const MIN_KEYBOARD_HEIGHT = 90;

export function useKeyboardRibbon(
  active: boolean,
  inputRef: RefObject<HTMLInputElement | null>,
  shellRef: RefObject<HTMLElement | null>
) {
  const ribbonRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const input = inputRef.current;
    const shell = shellRef.current;
    const ribbon = ribbonRef.current;
    if (!active || !shell || !input || !ribbon) return;

    const root = document.documentElement;
    const viewport = window.visualViewport;
    const save = input.form?.querySelector('button[type="submit"]');
    // Capture the layout before the keyboard can shrink both viewports.
    const initialHeight = root.clientHeight;
    const initialWidth = root.clientWidth;
    let lastEdge = 0;
    let lastHeight = 0;
    let frame: number;

    const hide = () => {
      root.removeAttribute("data-keyboard-open");
      root.style.removeProperty("--calculator-clearance");
      ribbon.style.removeProperty("--keyboard-edge");
      lastEdge = 0;
      lastHeight = 0;
    };

    // Move only the inner form, never the document or the keyboard accessory.
    const revealAmount = () => {
      if (!lastEdge) return;
      const field = input.getBoundingClientRect();
      const bottom = ribbon.getBoundingClientRect().top - 12;
      const target = save?.getBoundingClientRect().bottom ?? field.bottom;
      const room = field.top - (viewport?.offsetTop ?? 0) - 8;
      const delta = Math.min(Math.max(0, target - bottom), room);
      if (Math.abs(delta) >= 1) shell.scrollTop += delta;
    };

    const update = () => {
      const layoutHeight = root.clientHeight;
      const fullHeight =
        root.clientWidth === initialWidth
          ? Math.max(initialHeight, layoutHeight)
          : layoutHeight;
      const height = Math.min(
        window.innerHeight,
        viewport?.height ?? layoutHeight
      );
      const inset =
        fullHeight -
        Math.min(window.innerHeight, height * (viewport?.scale ?? 1));
      if (inset < MIN_KEYBOARD_HEIGHT || document.activeElement !== input) {
        if (lastEdge) hide();
        return;
      }

      const edge = height + (viewport?.offsetTop ?? 0);
      if (edge === lastEdge && height === lastHeight) return;
      const resized = height !== lastHeight;
      lastEdge = edge;
      lastHeight = height;
      ribbon.style.setProperty("--keyboard-edge", edge + "px");
      root.setAttribute("data-keyboard-open", "");
      const clearance =
        Math.max(0, shell.clientHeight - edge) + ribbon.offsetHeight + 20;
      root.style.setProperty("--calculator-clearance", clearance + "px");
      if (resized) revealAmount();
    };

    // Standalone WebKit may update the measurements without dispatching
    // resize/scroll until the first gesture. Sample only while editing.
    const followKeyboard = () => {
      update();
      frame = requestAnimationFrame(followKeyboard);
    };
    followKeyboard();
    const observer = new ResizeObserver(revealAmount);
    const row = input.closest(".entry-row");
    if (row) observer.observe(row);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      hide();
    };
  }, [active, inputRef, shellRef]);

  return ribbonRef;
}

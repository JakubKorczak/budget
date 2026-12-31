import { expect, test, type BrowserContext, type Route } from "@playwright/test";

const MONTHS = [
  "Styczeń",
  "Luty",
  "Marzec",
  "Kwiecień",
  "Maj",
  "Czerwiec",
  "Lipiec",
  "Sierpień",
  "Wrzesień",
  "Październik",
  "Listopad",
  "Grudzień",
];

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => {
    window.localStorage.setItem("budget_app_session", "budżet2025");
  });
  await mockSheets(context);
});

test("pole kwoty zachowuje położenie podczas pobierania danych", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Wybierz kategorię..." }).click();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("https://sheets.googleapis.com/**", async (route) => {
    await gate;
    await route.fallback();
  });
  await page.getByRole("button", { name: "Zakupy" }).click();
  const amount = page.getByRole("textbox", { name: "Kwota" });
  await expect(amount).toBeDisabled();
  await expect(amount).toHaveAttribute("aria-busy", "true");
  await expect(amount).toHaveAccessibleDescription("Pobieranie kwoty");
  const loadingBox = await amount.boundingBox();
  release();
  await expect(amount).toBeEnabled();
  await expect(amount).toHaveAttribute("aria-busy", "false");
  await expect(
    page.getByRole("region", { name: "Realizacja planu kategorii" })
  ).toContainText("25%");
  expect(await amount.boundingBox()).toEqual(loadingBox);
});

test("dolna nawigacja pozostaje w całości widoczna nad dolnym obszarem iPhone", async ({
  page,
}) => {
  await page.goto("/");
  await selectEntry(page, "Wybierz kategorię...", "Zakupy");
  await expect(
    page.getByRole("region", { name: "Realizacja planu kategorii" })
  ).toContainText("25%");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 393, height: 852 },
    { width: 430, height: 932 },
  ]) {
    await page.setViewportSize(viewport);
    const navigation = page.getByRole("navigation", {
      name: "Główna nawigacja",
    });
    const buttons = navigation.getByRole("button");
    await expect(buttons).toHaveText(["Dodaj", "Płatności", "Ten miesiąc"]);
    await expect(navigation.locator('[aria-current="page"]')).toHaveText(
      "Dodaj"
    );

    for (const inset of [0, 34]) {
      await page.evaluate((bottom) => {
        document.documentElement.style.setProperty("--sab", bottom + "px");
        const shell = document.querySelector(".budget-app-shell")!;
        shell.scrollTop = shell.scrollHeight;
      }, inset);
      const box = (await navigation.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(16);
      expect(box.x * 2 + box.width).toBeCloseTo(viewport.width, 0);
      expect(Math.round(box.y + box.height)).toBe(viewport.height - inset - 8);
      for (const button of await buttons.all()) {
        const rect = (await button.boundingBox())!;
        expect(rect.width).toBeGreaterThanOrEqual(44);
        expect(rect.height).toBeGreaterThanOrEqual(44);
        expect(rect.y + rect.height).toBeLessThanOrEqual(box.y + box.height);
      }
      const save = (await page
        .getByRole("button", { name: "Zapisz wydatek" })
        .boundingBox())!;
      expect(save.y + save.height).toBeLessThan(box.y);
    }
  }
});

test("pasek statusu w PWA używa domyślnego trybu i koloru motywu", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.locator('meta[name="apple-mobile-web-app-status-bar-style"]')
  ).toHaveAttribute("content", "default");
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
    "content",
    /viewport-fit=cover/
  );
  const theme = page.locator('meta[name="theme-color"]');
  await expect(theme).toHaveAttribute("content", "#daedff");
  await page.getByRole("button", { name: "Włącz ciemny motyw" }).click();
  await expect(theme).toHaveAttribute("content", "#13243e");
});

test("menu w PWA na iPhonie uwzględnia miejsce już zarezerwowane przez system", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "standalone", { value: true });
    Object.defineProperty(screen, "height", { value: 874 });
  });
  await page.setViewportSize({ width: 402, height: 812 });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Główna nawigacja" });
  for (const [height, topInset, gap] of [
    [812, 62, 8], // Older installation with a gap below the viewport.
    [874, 62, 20],
    [812, 62, 8],
    [812, 0, 20], // The status bar occupies the missing 62px at the top.
  ]) {
    await page.setViewportSize({ width: 402, height });
    await page.evaluate((top) => {
      document.documentElement.style.setProperty("--sab", "34px");
      document.documentElement.style.setProperty("--sat", top + "px");
    }, topInset);
    await expect(nav).toHaveCSS("bottom", gap + "px");
    await expect(page.locator(".budget-app-viewport")).toHaveCSS(
      "padding-top",
      topInset + 18 + "px"
    );
    const box = (await nav.boundingBox())!;
    expect(Math.round(box.y + box.height)).toBe(height - gap);
    const padding = await page
      .locator(".budget-app-viewport")
      .evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom));
    expect(padding).toBe(box.height + gap + 16);
  }
  for (const name of ["Płatności", "Ten miesiąc", "Dodaj"]) {
    await nav.getByRole("button", { name, exact: true }).click();
    await expect(nav.locator('[aria-current="page"]')).toHaveText(name);
    await expect(nav).toHaveCSS("bottom", "20px");
  }
  for (const fontSize of [16, 24]) {
    await page.evaluate((size) => {
      document.documentElement.style.fontSize = size + "px";
    }, fontSize);
    for (const name of ["Dodaj", "Płatności", "Ten miesiąc"]) {
      const label = (await nav.getByText(name, { exact: true }).boundingBox())!;
      expect(label.y + label.height).toBeLessThanOrEqual(812 - 34);
    }
  }
});

test("tło PWA wypełnia obie krawędzie, nagłówek pozostaje ostry", async ({
  page,
}) => {
  await page.goto("/");
  const manifest = await page.evaluate(async () =>
    (await fetch("/manifest.json")).json()
  );
  expect(manifest.background_color).toBe("#f1f5fc");
  expect(manifest.theme_color).toBe("#daedff");
  await page.evaluate(() => {
    document.documentElement.style.setProperty("--sat", "62px");
    document.documentElement.style.setProperty("--sab", "34px");
  });
  for (const [mode, color] of [
    ["jasny", "rgb(241, 245, 252)"],
    ["ciemny", "rgb(11, 17, 28)"],
  ]) {
    if (mode === "ciemny")
      await page.getByRole("button", { name: "Włącz ciemny motyw" }).click();
    for (const selector of ["html", "body", "#root"]) {
      await expect(page.locator(selector)).toHaveCSS("background-color", color);
    }
    await expect(page.locator("#root")).not.toHaveCSS(
      "background-image",
      "none"
    );
    await expect(page.locator(".budget-app-shell")).toHaveCSS(
      "mask-image",
      "none"
    );
    for (const name of ["Dodaj", "Płatności", "Ten miesiąc"]) {
      await page
        .getByRole("navigation")
        .getByRole("button", { name, exact: true })
        .click();
      const heading = page.getByRole("heading", { level: 1 });
      await expect(heading).toBeVisible();
      expect((await heading.boundingBox())!.y).toBeGreaterThanOrEqual(78);
      await expect(
        page.getByRole("button", { name: /Włącz .* motyw/ })
      ).toHaveCSS("backdrop-filter", "none");
    }
  }
});

test("odświeżanie gestem pobiera dane bez komunikatu o sukcesie", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Wybierz kategorię..." })
  ).toBeEnabled();
  await selectEntry(page, "Wybierz kategorię...", "Zakupy");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const price = page.getByRole("textbox", { name: "Kwota" });
  await price.fill("120+10");
  await price.blur();
  let requests = 0;
  await context.route("https://sheets.googleapis.com/**", async (route) => {
    if (
      decodeURIComponent(route.request().url()).includes(
        "/values/Wzorzec kategorii!"
      )
    )
      requests++;
    await route.fallback();
  });
  expect(await dispatchPullGesture(page, 0, 100, 220)).toBe(true);
  await expect.poll(() => requests).toBeGreaterThan(0);
  await expect(page.locator("main > header")).toHaveAttribute(
    "aria-busy",
    "false"
  );
  await expect(price).toHaveValue("120+10");
  await expect(page.getByText("Odświeżanie danych...")).toBeHidden();
  await expect(page.getByText("Dane zostały odświeżone")).toHaveCount(0, {
    timeout: 500,
  });
});

test("zmiana typu zachowuje szkic, motyw i aktywną zakładkę", async ({
  page,
}) => {
  await page.goto("/");
  const expense = page.getByRole("button", { name: "Wydatek", exact: true });
  const price = page.getByRole("textbox", { name: "Kwota" });
  await expect(expense).toHaveAttribute("aria-pressed", "true");
  await price.fill("120+10");
  await expense.click();
  await expect(price).toHaveValue("120+10");
  await page
    .getByRole("button", { name: "Wynagrodzenie", exact: true })
    .click();
  await expect(price).toHaveValue("");
  await expense.click();
  await expect(price).toHaveValue("120+10");
  await page.getByRole("button", { name: "Włącz ciemny motyw" }).click();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Włącz jasny motyw" })
  ).toBeVisible();
  for (const name of ["Płatności", "Ten miesiąc", "Dodaj"]) {
    const nav = page.getByRole("navigation");
    await nav.getByRole("button", { name, exact: true }).click();
    await expect(nav.locator('[aria-current="page"]')).toHaveText(name);
  }
  await expect(price).toHaveValue("120+10");
});

test.describe("edycja na iPhonie", () => {
  test.use({
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1",
    viewport: { width: 393, height: 852 },
    isMobile: true,
    hasTouch: true,
  });

  test("lista kategorii przewija się bez aktywowania wyszukiwarki", async ({
    page,
  }) => {
    await page.route("https://sheets.googleapis.com/**", async (route) => {
      const url = decodeURIComponent(route.request().url());
      if (!url.includes("/values/Wzorzec kategorii!")) {
        return route.fallback();
      }
      await route.fulfill({
        json: {
          values: [
            ["nazwa kategorii"],
            ["Dom"],
            ...Array.from({ length: 25 }, (_, i) => [`Pozycja ${i + 1}`]),
            ["Zakupy"],
          ],
        },
      });
    });
    await page.goto("/");
    await page.getByRole("button", { name: "Wybierz kategorię..." }).tap();
    const picker = page.getByRole("dialog");
    const search = picker.getByRole("textbox", { name: "Szukaj kategorii..." });
    const last = picker.getByRole("button", { name: "Zakupy" });
    await expect(search).toBeVisible();
    await expect(picker).toBeFocused();
    await expect(last).not.toBeInViewport();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
    await expect(search).not.toBeFocused();

    await search.tap();
    await expect(search).toBeFocused();
    await page.keyboard.type("zak");
    await expect(picker.getByRole("button")).toHaveText(["Zakupy"]);
    await last.tap();
    await expect(picker).toHaveCount(0);
    await page.getByRole("button", { name: "Zakupy" }).tap();
    await expect(picker).toBeFocused();
    await expect(search).toHaveValue("");
  });

  test("kalkulator nie zasłania kwoty i ustępuje miejsca nawigacji po edycji", async ({
    page,
  }) => {
    await page.goto("/");
    await selectEntry(page, "Wybierz kategorię...", "Zakupy");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const price = page.getByRole("textbox", { name: "Kwota" });
    await price.fill("120");
    const plus = page.getByRole("button", { name: "Wstaw znak +" });
    // Simulate the visual viewport above the keyboard, including Safari's pan.
    await page.evaluate(() => {
      const viewport = window.visualViewport!;
      // A standalone window can shrink innerHeight without resizing the layout.
      Object.defineProperty(window, "innerHeight", {
        value: 456,
        configurable: true,
      });
      Object.defineProperties(viewport, {
        height: { value: 456, configurable: true },
        offsetTop: { value: 24, configurable: true },
      });
      viewport.dispatchEvent(new Event("resize"));
    });
    const ribbon = page.getByRole("group", { name: "Działania na kwocie" });
    await expect(ribbon).toHaveCSS("position", "fixed");
    await expect(page.getByRole("navigation")).toBeHidden();
    await expect(ribbon.getByRole("button")).toHaveCount(2);
    await expect
      .poll(async () => {
        const box = (await ribbon.boundingBox())!;
        return Math.round(box.y + box.height);
      })
      .toBe(472);
    await price.evaluate((input) => {
      input.addEventListener("blur", () =>
        input.setAttribute("data-blurred", "true")
      );
    });
    await plus.tap();
    await expect(price).toHaveValue("120+");
    await page.keyboard.type("10");
    await page.getByRole("button", { name: "Wstaw znak -" }).tap();
    await page.keyboard.type("5");
    await expect(price).toHaveValue("120+10-5");
    await expect(price).toBeFocused();
    expect(await price.getAttribute("data-blurred")).toBeNull();
    const input = (await price.boundingBox())!;
    expect(input.y).toBeGreaterThanOrEqual(24);
    expect(input.y + input.height).toBeLessThan(
      (await ribbon.boundingBox())!.y
    );
    const save = page.getByRole("button", { name: "Zapisz wydatek" });
    await expect
      .poll(async () => {
        const box = (await save.boundingBox())!;
        return box.y + box.height;
      })
      .toBeLessThan((await ribbon.boundingBox())!.y);
    await price.blur();
    await expect(page.getByRole("navigation")).toBeVisible();
    await expect(plus).toBeHidden();
  });

  test("pasek reaguje na klawiaturę bez przewijania i znika mimo aktywnego pola", async ({
    page,
  }) => {
    await page.goto("/");
    await page
      .getByRole("button", { name: "Wynagrodzenie", exact: true })
      .click();
    const price = page.getByRole("textbox", { name: "Kwota" });
    const ribbon = page.getByRole("group", { name: "Działania na kwocie" });
    await price.fill("123");
    await expect(ribbon).toBeHidden();
    await expect(page.getByRole("navigation")).toBeVisible();

    // Change the visible area without any resize or scroll event.
    const setHeight = (height: number) =>
      page.evaluate((value) => {
        Object.defineProperty(window.visualViewport!, "height", {
          value,
          configurable: true,
        });
      }, height);
    await setHeight(480);
    await expect(ribbon).toBeVisible({ timeout: 300 });
    const bottom = async () => {
      const box = (await ribbon.boundingBox())!;
      return Math.round(box.y + box.height);
    };
    expect(await bottom()).toBe(472);
    await page.getByRole("button", { name: "Wstaw znak -" }).tap();
    await expect(price).toHaveValue("123-");
    await expect(price).toBeFocused();
    // A small residual inset is possible even with the keyboard dismissed.
    await setHeight(818);
    await expect(ribbon).toBeHidden({ timeout: 300 });
    await expect(price).toBeFocused();
    await expect(page.getByRole("navigation")).toBeVisible();
    // Only innerHeight changes on this opening.
    await setHeight(852);
    await page.evaluate(() => {
      Object.defineProperty(window, "innerHeight", {
        value: 440,
        configurable: true,
      });
    });
    await expect(ribbon).toBeVisible({ timeout: 300 });
    expect(await bottom()).toBe(432);
    await price.blur();
    await expect(ribbon).toBeHidden();
  });

  test("pasek jest nieruchomy przy przewijaniu i zmianie wysokości całego okna PWA", async ({
    page,
  }) => {
    await page.goto("/");
    await selectEntry(page, "Wybierz kategorię...", "Zakupy");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const price = page.getByRole("textbox", { name: "Kwota" });
    await price.fill("120");
    await page.setViewportSize({ width: 393, height: 456 });
    const ribbon = page.getByRole("group", { name: "Działania na kwocie" });
    await expect(ribbon).toBeVisible();
    const initial = (await ribbon.boundingBox())!;
    expect(Math.round(initial.y + initial.height)).toBe(448);
    const shell = page.locator(".budget-app-shell");
    await expect
      .poll(() => shell.evaluate((el) => el.scrollTop))
      .toBeGreaterThan(0);
    await shell.evaluate((el) => {
      el.scrollTop = 0;
    });
    await expect.poll(() => shell.evaluate((el) => el.scrollTop)).toBe(0);
    expect(await ribbon.boundingBox()).toEqual(initial);
    await expect(price).toBeFocused();
    await page.setViewportSize({ width: 393, height: 852 });
    await expect(ribbon).toBeHidden();
    await expect(price).toBeFocused();
  });
});

test("lista dni mieści się nad menu i pozwala wybrać koniec miesiąca", async ({
  page,
}) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await page.goto("/");
  await page.evaluate(() =>
    document.documentElement.style.setProperty("--sab", "34px")
  );
  await page.getByRole("combobox", { name: "Zmień miesiąc" }).click();
  await page.getByRole("option", { name: "Grudzień" }).click();
  const day = page.getByRole("combobox", { name: "Dzień" });
  const nav = await page.getByRole("navigation").boundingBox();
  await day.click();
  const list = page.getByRole("listbox");
  await expect(list).toBeVisible();
  await page.keyboard.press("End");
  const last = page.getByRole("option", { name: "31. Gru" });
  await expect(last).toBeFocused();
  const box = (await list.boundingBox())!;
  expect(box.y + box.height).toBeLessThan(nav!.y);
  await last.click();
  await expect(day).toHaveText("31. Gru");
});

test("przy powiększonym tekście pozostaje miejsce na kwotę i trzy zakładki", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/");
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  const price = page.getByRole("textbox", { name: "Kwota" });
  await price.fill("120");
  await price.blur();
  expect((await price.boundingBox())!.width).toBeGreaterThan(160);
  const shell = page.locator(".budget-app-shell");
  expect(await shell.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  const nav = page.getByRole("navigation");
  await expect(nav.getByRole("button")).toHaveCount(3);
  for (const button of await nav.getByRole("button").all()) {
    expect(await button.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(
      0
    );
  }
});

test("zbyt długa formuła pozostaje do poprawienia w polu kwoty", async ({
  page,
}) => {
  await page.goto("/");
  await selectEntry(page, "Wybierz kategorię...", "Zakupy");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const price = page.getByPlaceholder("0.00");
  const expression = "1+".repeat(50) + "1";
  await price.fill(expression);
  await page.getByRole("button", { name: "Zapisz wydatek" }).click();
  await expect(page.getByText(/Skróć działanie/)).toBeVisible();
  await expect(price).toHaveValue(expression);
  await expect(page.getByRole("button", { name: "Zakupy" })).toBeVisible();
});

test("formularz jest gotowy na kolejny wydatek przed odpowiedzią Apps Script", async ({
  context,
  page,
}) => {
  let submitted: unknown;
  let snapshotRequests = 0;
  await context.route("https://sheets.googleapis.com/**", async (route) => {
    const url = decodeURIComponent(route.request().url());
    if (!url.includes("/values/") && url.includes("!B58:")) {
      snapshotRequests += 1;
    }
    await route.fallback();
  });
  let releaseResponse: (() => void) | undefined;
  const responseGate = new Promise<void>((resolve) => {
    releaseResponse = resolve;
  });
  await context.route("**/test-apps-script*", async (route) => {
    const request = route.request();
    const payload = JSON.parse(request.postData() || "{}") as {
      commands: Array<{ commandId: string; desired: unknown }>;
    };
    submitted = payload.commands[0].desired;
    await responseGate;
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        results: payload.commands.map((command) => ({
          commandId: command.commandId,
          status: "applied",
          current: command.desired,
        })),
      }),
    });
  });

  await page.goto("/");
  await selectEntry(page, "Wybierz kategorię...", "Zakupy");
  await page.getByPlaceholder("0.00").fill("100+20,50-5");
  await page.getByRole("button", { name: "Zapisz wydatek" }).click();

  await expect(page.getByRole("button", { name: "Wybierz kategorię..." })).toBeEnabled();
  await expect(page.getByPlaceholder("0.00")).toHaveValue("");
  expect(snapshotRequests).toBe(1);
  releaseResponse?.();
  await expect.poll(() => submitted).toEqual({
    mode: "formula",
    formula: "=100+20,50-5",
    amount: 115.5,
  });
});

test("po wyborze kategorii pokazuje realizację jej planu", async ({ page }) => {
  await page.goto("/");
  await selectEntry(page, "Wybierz kategorię...", "Zakupy");

  const summary = page.getByRole("region", {
    name: "Realizacja planu kategorii",
  });
  await expect(summary).toContainText("25%");
  await expect(summary).toContainText("Plan1000,00 zł");
  await expect(summary).toContainText("Wydano250,00 zł");
  await expect(summary).toContainText("Pozostało 750,00 zł");
});

test("wynagrodzenie pokazuje miesięczny plan wybranej pozycji i odświeża wpływy", async ({
  page,
}) => {
  let planned = 6000;
  let received = 4500;
  await page.route("https://sheets.googleapis.com/**", async (route) => {
    const url = decodeURIComponent(route.request().url());
    if (!url.includes("!C60:E60")) return route.fallback();
    await route.fulfill({
      json: { values: [[planned, received, received - planned]] },
    });
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Wynagrodzenie", exact: true })
    .click();
  const summary = page.getByRole("region", {
    name: "Realizacja planu wynagrodzenia",
  });
  await expect(summary).toHaveCount(0);
  await selectEntry(page, "Wybierz wynagrodzenie...", "Pensja");
  await expect(summary).toContainText("75%");
  await expect(summary).toContainText("Plan6000,00 zł");
  await expect(summary).toContainText("Otrzymano4500,00 zł");
  await expect(summary).toContainText("Do planu brakuje 1500,00 zł");

  received = 6000;
  await expect(summary).toContainText("Plan zrealizowany w całości");
  received = 6300;
  await expect(summary).toContainText("105%");
  await expect(summary).toContainText("Powyżej planu o 300,00 zł");

  planned = 0;
  await expect(summary).toContainText("Brak planu");
  await expect(summary).toContainText("Wpływ poza planem");
  await expect(summary).not.toContainText("%");
  received = 0;
  await expect(summary).toContainText("Nie zaplanowano tego wynagrodzenia");

  const otherMonth = MONTHS[(new Date().getMonth() + 1) % 12];
  await page.getByRole("combobox", { name: "Zmień miesiąc" }).click();
  await page.getByRole("option", { name: otherMonth }).click();
  await expect(
    page.getByRole("button", { name: "Wybierz wynagrodzenie..." })
  ).toBeVisible();
  await expect(summary).toHaveCount(0);
});

test("ekran miesiąca pokazuje podsumowanie i zachowuje szkic formularza", async ({
  context,
  page,
}) => {
  let dashboardRequests = 0;
  await context.route("https://sheets.googleapis.com/**", async (route) => {
    if (decodeURIComponent(route.request().url()).includes("/values:batchGet")) {
      dashboardRequests += 1;
    }
    await route.fallback();
  });

  await page.goto("/");
  await expect(page.getByRole("button", { name: "Dodaj", exact: true })).toHaveAttribute(
    "aria-current",
    "page"
  );
  await selectEntry(page, "Wybierz kategorię...", "Zakupy");
  await page.getByPlaceholder("0.00").fill("120");

  await page.getByRole("button", { name: "Ten miesiąc", exact: true }).click();
  const dashboard = page.getByRole("region", {
    name: "Podsumowanie bieżącego miesiąca",
  });
  await expect(dashboard).toContainText("Zostało do wydania");
  await expect(dashboard).toContainText(/5\s?000,00\s*zł/);
  await expect(dashboard).toContainText("Nieplanowane wydatki");
  expect(dashboardRequests).toBeGreaterThanOrEqual(1);
  expect(dashboardRequests).toBeLessThanOrEqual(2);

  await page.getByRole("button", { name: "Dodaj", exact: true }).click();
  await expect(page.getByPlaceholder("0.00")).toHaveValue("120");
});

test("dashboard czeka na czysty snapshot, aż aktywny zapis opuści kolejkę", async ({
  context,
  page,
}) => {
  let dashboardRequests = 0;
  let releaseResponse: (() => void) | undefined;
  const responseGate = new Promise<void>((resolve) => {
    releaseResponse = resolve;
  });

  await context.route("https://sheets.googleapis.com/**", async (route) => {
    if (decodeURIComponent(route.request().url()).includes("/values:batchGet")) {
      dashboardRequests += 1;
    }
    await route.fallback();
  });
  await context.route("**/test-apps-script*", async (route) => {
    const payload = JSON.parse(route.request().postData() || "{}") as {
      commands: Array<{ commandId: string; desired: unknown }>;
    };
    await responseGate;
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        results: payload.commands.map((command) => ({
          commandId: command.commandId,
          status: "applied",
          current: command.desired,
        })),
      }),
    });
  });

  await page.goto("/");
  await selectEntry(page, "Wybierz kategorię...", "Zakupy");
  await page.getByPlaceholder("0.00").fill("120");
  await page.getByRole("button", { name: "Zapisz wydatek" }).click();
  await page.getByRole("button", { name: "Ten miesiąc", exact: true }).click();

  await expect(page.getByText("Oczekiwanie na synchronizację wpisów...")).toBeVisible();
  await page.waitForTimeout(250);
  expect(dashboardRequests).toBe(0);

  releaseResponse?.();
  await expect(
    page.getByRole("region", { name: "Podsumowanie bieżącego miesiąca" })
  ).toBeVisible();
  await expect.poll(() => dashboardRequests).toBeGreaterThanOrEqual(1);
});

test("pull-to-refresh nie przechwytuje gestu poniżej góry ekranu", async ({
  context,
  page,
}) => {
  let dashboardRequests = 0;
  await context.route("https://sheets.googleapis.com/**", async (route) => {
    if (decodeURIComponent(route.request().url()).includes("/values:batchGet")) {
      dashboardRequests += 1;
    }
    await route.fallback();
  });

  await page.setViewportSize({ width: 390, height: 600 });
  await page.goto("/");
  await page.getByRole("button", { name: "Ten miesiąc", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "Podsumowanie bieżącego miesiąca" })
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Odśwież podsumowanie" })).toBeEnabled();

  const requestsBeforeGesture = dashboardRequests;
  const movePreventedBelowTop = await dispatchPullGesture(page, 200, 100, 210);
  expect(movePreventedBelowTop).toBe(false);
  await page.waitForTimeout(250);
  expect(dashboardRequests).toBe(requestsBeforeGesture);

  const movePreventedAtTop = await dispatchPullGesture(page, 0, 100, 210);
  expect(movePreventedAtTop).toBe(true);
  await expect.poll(() => dashboardRequests).toBe(requestsBeforeGesture + 1);
});

test("niezatwierdzony wydatek pozostaje w formularzu po odtworzeniu aplikacji", async ({
  page,
}) => {
  await page.goto("/");
  await selectEntry(page, "Wybierz kategorię...", "Zakupy");
  await page.getByPlaceholder("0.00").fill("100+20");

  await expect
    .poll(() =>
      page.evaluate(() =>
        window.localStorage.getItem("budget:entry-draft:v1:expense")
      )
    )
    .toContain('"price":"100+20"');

  await page.reload();

  await expect(page.getByRole("button", { name: "Zakupy" })).toBeVisible();
  await expect(page.getByPlaceholder("0.00")).toHaveValue("100+20");
});

test("wybrana kwota odświeża się po zmianie wykonanej przez drugą osobę", async ({
  context,
  page,
}) => {
  let remoteAmount = 100;
  await mockChangingDayAmount(context, () => remoteAmount);

  await page.goto("/");
  await selectEntry(page, "Wybierz kategorię...", "Zakupy");
  await expect(page.getByPlaceholder("0.00")).toHaveValue("100");

  remoteAmount = 140;

  await expect(page.getByPlaceholder("0.00")).toHaveValue("140", {
    timeout: 3_000,
  });
});

test("odświeżenie w tle nie nadpisuje rozpoczętej edycji", async ({
  context,
  page,
}) => {
  let remoteAmount = 100;
  let snapshotReads = 0;
  await mockChangingDayAmount(context, () => {
    snapshotReads += 1;
    return remoteAmount;
  });

  await page.goto("/");
  await selectEntry(page, "Wybierz kategorię...", "Zakupy");
  await expect(page.getByPlaceholder("0.00")).toHaveValue("100");
  await page.getByPlaceholder("0.00").fill("100+20");

  remoteAmount = 140;
  await expect.poll(() => snapshotReads, { timeout: 3_000 }).toBeGreaterThan(1);

  await expect(page.getByPlaceholder("0.00")).toHaveValue("100+20");
});

test("wpis offline przeżywa zamknięcie strony i synchronizuje się po powrocie", async ({
  context,
  page,
}) => {
  const appliedCommands: string[] = [];
  await context.route("**/test-apps-script*", async (route) => {
    const payload = JSON.parse(route.request().postData() || "{}") as {
      commands: Array<{ commandId: string; desired: unknown }>;
    };
    appliedCommands.push(...payload.commands.map((command) => command.commandId));
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        results: payload.commands.map((command) => ({
          commandId: command.commandId,
          status: "applied",
          current: command.desired,
        })),
      }),
    });
  });

  await page.goto("/");
  await context.setOffline(true);
  await selectEntry(page, "Wybierz kategorię...", "Zakupy");
  await page.getByPlaceholder("0.00").fill("49,99");
  await page.getByRole("button", { name: "Zapisz wydatek" }).click();
  await expect(page.getByText(/wpis oczekuje na internet/i)).toBeVisible();

  await page.close();
  await context.setOffline(false);
  const restoredPage = await context.newPage();
  await restoredPage.goto("/");
  await expect.poll(() => appliedCommands.length).toBe(1);
  await expect(restoredPage.getByText(/wpis oczekuje na internet/i)).toHaveCount(0);
});

test("wynagrodzenie korzysta z tej samej nieblokującej kolejki", async ({
  context,
  page,
}) => {
  const syncedTypes: string[] = [];
  await context.route("**/test-apps-script*", async (route) => {
    const payload = JSON.parse(route.request().postData() || "{}") as {
      commands: Array<{
        commandId: string;
        entryType: string;
        desired: unknown;
      }>;
    };
    syncedTypes.push(...payload.commands.map((command) => command.entryType));
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        results: payload.commands.map((command) => ({
          commandId: command.commandId,
          status: "applied",
          current: command.desired,
        })),
      }),
    });
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Wynagrodzenie", exact: true }).click();
  await selectEntry(page, "Wybierz wynagrodzenie...", "Pensja");
  await page.getByPlaceholder("0.00").fill("5000");
  await page.getByRole("button", { name: "Zapisz wynagrodzenie" }).click();

  await expect(page.getByPlaceholder("0.00")).toHaveValue("");
  await expect.poll(() => syncedTypes).toContain("salary");
});

async function selectEntry(
  page: import("@playwright/test").Page,
  triggerName: string,
  entryName: string
) {
  await page.getByRole("button", { name: triggerName }).click();
  await page.getByRole("button", { name: entryName }).click();
}

async function dispatchPullGesture(
  page: import("@playwright/test").Page,
  scrollTop: number,
  startY: number,
  endY: number
): Promise<boolean> {
  return page.evaluate(
    ({ scrollTop, startY, endY }) => {
      const shell = document.querySelector<HTMLElement>(".budget-app-shell");
      if (!shell) throw new Error("Brak kontenera przewijania aplikacji");
      shell.scrollTop = scrollTop;

      const start = new Event("touchstart", { bubbles: true, cancelable: true });
      Object.defineProperty(start, "touches", { value: [{ clientY: startY }] });
      window.dispatchEvent(start);

      const move = new Event("touchmove", { bubbles: true, cancelable: true });
      Object.defineProperty(move, "touches", { value: [{ clientY: endY }] });
      window.dispatchEvent(move);
      window.dispatchEvent(
        new Event("touchend", { bubbles: true, cancelable: true })
      );
      return move.defaultPrevented;
    },
    { scrollTop, startY, endY }
  );
}

async function mockSheets(context: BrowserContext) {
  await context.route("https://sheets.googleapis.com/**", async (route: Route) => {
    const url = decodeURIComponent(route.request().url());
    if (url.includes("/values:batchGet")) {
      const month = MONTHS[new Date().getMonth()];
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          valueRanges: [
            { range: `${month}!D2`, values: [[`${month} 2026`]] },
            {
              range: `${month}!B54:E70`,
              values: [["SUMA:", 10_000, 8_000, -2_000]],
            },
            {
              range: `${month}!B76:E257`,
              values: [
                ["Kategoria", "Planowane", "Rzeczywiste", "Różnica"],
                ["SUMA:", 6_000, 3_000, 3_000],
                ["Dom", 4_000, 4_100, -100],
                ["Zakupy", 0, 500, -500],
              ],
            },
            {
              range: "Wzorzec kategorii!B34:B213",
              values: [["nazwa kategorii"], ["Dom"], ["Zakupy"]],
            },
          ],
        }),
      });
      return;
    }
    if (url.includes("/values/Wzorzec kategorii!")) {
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          values: [["nazwa kategorii"], ["Dom"], ["Zakupy"]],
        }),
      });
      return;
    }
    if (url.includes("/values/") && url.includes("!B58:B70")) {
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ values: [["Premia"], [], ["Pensja"]] }),
      });
      return;
    }
    if (/\/values\/[^?]+!C\d+:E\d+/.test(url)) {
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ values: [[1_000, 250, 750]] }),
      });
      return;
    }

    const today = new Date();
    const month = MONTHS[today.getMonth()];
    const valueOffset = today.getDate() + 6;
    const salaryGrid = {
      startRow: 57,
      rowData: [
        { values: [{ formattedValue: "Premia" }] },
        {},
        { values: [{ formattedValue: "Pensja" }] },
      ],
    };
    if (url.includes("ranges=") && url.includes("!B58:B70")) {
      await route.fulfill({
        json: { sheets: [{ properties: { title: month }, data: [salaryGrid] }] },
      });
      return;
    }
    const isExpenseCategoryGrid =
      url.includes("ranges=") &&
      url.includes("!B79:B257") &&
      !url.includes("!B58:");
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        sheets: [
          {
            properties: { title: month },
            data: isExpenseCategoryGrid
              ? [buildGrid(78, "Zakupy", 0)]
              : [salaryGrid, buildGrid(78, "Zakupy", valueOffset)],
          },
        ],
      }),
    });
  });
}

async function mockChangingDayAmount(
  context: BrowserContext,
  getAmount: () => number
) {
  await context.route("https://sheets.googleapis.com/**", async (route: Route) => {
    const url = decodeURIComponent(route.request().url());
    if (url.includes("/values/")) {
      await route.fallback();
      return;
    }

    const today = new Date();
    const month = MONTHS[today.getMonth()];
    const valueOffset = today.getDate() + 6;
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        sheets: [
          {
            properties: { title: month },
            data: [
              buildGrid(57, "Pensja", valueOffset),
              buildGrid(78, "Zakupy", valueOffset, getAmount()),
            ],
          },
        ],
      }),
    });
  });
}

function buildGrid(
  startRow: number,
  label: string,
  valueOffset: number,
  amount?: number
) {
  const values = Array.from({ length: valueOffset + 1 }, () => ({}));
  values[0] = { formattedValue: label };
  if (amount !== undefined) {
    values[valueOffset] = {
      formattedValue: amount.toString(),
      userEnteredValue: { numberValue: amount },
      effectiveValue: { numberValue: amount },
    };
  }
  return { startRow, rowData: [{ values }] };
}

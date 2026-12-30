import { test, expect } from "@playwright/test";
import { first, second, scriptFixture } from "../google-apps-script/fixture";

const event = {
  action: "receivePayment",
  key: first.shortcut,
  currency: "PLN",
  merchant: "Lidl",
  amount: "127,49",
  paidAt: "2027-09-15T17:42:00+02:00",
};

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() =>
    localStorage.setItem("budget_app_session", "budżet2025")
  );
  await context.route("https://sheets.googleapis.com/**", (route) =>
    route.fulfill({
      json: {
        values: [
          ["nazwa kategorii"],
          ["Dom"],
          ["Spożywcze"],
          ["Chemia domowa"],
          ["Paliwo"],
          ["Restauracje"],
          ["Taksówki"],
        ],
      },
    })
  );
});

test("dwa telefony, licznik, szczegóły, zmiana kategorii, pominięcie i rozliczenie", async ({
  page,
}, info) => {
  const script = scriptFixture();
  const receive = (merchant: string, amount: string, hour: number) => {
    expect(
      script.post({
        ...event,
        merchant,
        amount,
        paidAt: `2027-09-15T${hour}:42:00+02:00`,
      }).success
    ).toBe(true);
  };
  receive("Lidl", "127,49", 17);
  receive("Orlen", "245,20", 16);
  receive("Kawiarnia", "32,00", 15);
  receive("Uber", "45,50", 14);
  script.post({ ...event, key: second.shortcut, merchant: "Rossmann" });
  await page.route("**/test-apps-script*", async (route) => {
    const req = route.request();
    expect(req.method()).toBe("POST");
    expect(req.url()).not.toContain(first.app);
    await route.fulfill({ json: script.post(JSON.parse(req.postData()!)) });
  });
  const button = (name: string | RegExp) => page.getByRole("button", { name });
  const connect = async (token: string) => {
    await page.getByLabel("Klucz aplikacji").fill(token);
    await button("Połącz telefon").click();
  };
  await page.goto("/");
  await button("Płatności").click();
  await connect(first.shortcut);
  await expect(page.getByRole("alert")).toContainText("Nieprawidłowy klucz");
  await connect(first.app);
  await expect(button(/Lidl.*Spożywcze/)).toBeVisible();
  await expect(page.getByText("Rossmann")).toHaveCount(0);
  await page.reload();
  await expect(button(/Płatności.*4/)).toBeVisible();
  await button(/Płatności/).click();
  await expect(button(/Orlen.*Paliwo/)).toBeVisible();
  await page.mouse.move(0, 0);
  await page.screenshot({
    path: info.outputPath("list.png"),
    animations: "disabled",
  });
  await button(/Lidl.*Spożywcze/).click();
  await expect(page.getByText("15 września 2027, godz. 17:42")).toBeVisible();
  await page.screenshot({ path: info.outputPath("detail.png") });
  await button(/Dodaj 127,49/).click();
  await expect(page.getByText("Do rozliczenia (3)")).toBeVisible();
  expect(script.cell.value).toBe(137.49);
  await button(/Kawiarnia/).click();
  await button("Pomiń płatność").click();
  await expect(page.getByText("Do rozliczenia (2)")).toBeVisible();
  await button("Ustawienia płatności").click();
  await button("Odłącz telefon").click();
  await connect(second.app);
  await expect(button(/Rossmann/)).toBeVisible();
  await expect(button(/Orlen/)).toHaveCount(0);
  await button(/Rossmann/).click();
  await expect(button(/Dodaj 127,49/)).toBeDisabled();
  await button("Wybierz kategorię").click();
  await button("Chemia domowa").click();
  await button(/Dodaj 127,49/).click();
  await expect(page.getByText("Wszystko rozliczone")).toBeVisible();
  expect(script.writes).toHaveLength(2);
  script.post({
    ...event,
    key: second.shortcut,
    merchant: "ROSSMANN",
    amount: 10,
  });
  await button("Odśwież płatności").click();
  await expect(button(/ROSSMANN.*Chemia domowa/)).toBeVisible();
});

test("duplikat, tryb offline, ponowienie po przerwanym zapisie i mały ekran", async ({
  page,
  context,
}, info) => {
  const script = scriptFixture();
  script.post(event);
  script.post({ ...event, paidAt: "2027-09-15T17:43:00+02:00" });
  script.faults.afterWrite = true;
  await page.route("**/test-apps-script*", async (route) => {
    await route.fulfill({
      json: script.post(JSON.parse(route.request().postData()!)),
    });
  });
  await page.setViewportSize({ width: 320, height: 640 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await page.getByRole("button", { name: "Płatności" }).click();
  await page.getByLabel("Klucz aplikacji").fill(first.app);
  await page.getByRole("button", { name: "Połącz telefon" }).click();
  await page.getByRole("button", { name: /Możliwy duplikat/ }).click();
  const add = page.getByRole("button", { name: /Dodaj 127,49/ });
  await expect(add).toBeDisabled();
  await page.getByRole("checkbox").check();
  await expect(add).toBeEnabled();
  const action = await add.boundingBox();
  const nav = await page.getByRole("navigation").boundingBox();
  expect(action!.y + action!.height).toBeLessThan(nav!.y);
  await page.screenshot({
    path: info.outputPath("duplicate.png"),
    animations: "disabled",
  });
  await context.setOffline(true);
  await expect(add).toBeDisabled();
  await context.setOffline(false);
  await add.click();
  const retry = page.getByRole("button", { name: "Dokończ zapis" });
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(page.getByText("Do rozliczenia (1)")).toBeVisible();
  expect(script.writes).toHaveLength(1);
});

test("nie nadpisuje ręcznego szkicu w tej samej komórce", async ({ page }) => {
  const script = scriptFixture();
  script.post(event);
  await page.addInitScript(() => {
    localStorage.setItem(
      "budget:entry-draft:v1:expense",
      JSON.stringify({
        category: "Spożywcze",
        day: "15",
        price: "50+30",
        month: "Wrzesień",
      })
    );
  });
  await page.route("**/test-apps-script*", async (route) => {
    await route.fulfill({
      json: script.post(JSON.parse(route.request().postData()!)),
    });
  });
  const button = (name: string | RegExp) => page.getByRole("button", { name });
  await page.goto("/");
  await button("Płatności").click();
  await page.getByLabel("Klucz aplikacji").fill(first.app);
  await button("Połącz telefon").click();
  await button(/Lidl/).click();
  expect(
    await page.evaluate(() =>
      JSON.parse(
        localStorage.getItem("budget:entry-draft:v1:expense") ?? "null"
      )
    )
  ).toEqual({
    category: "Spożywcze",
    day: "15",
    price: "50+30",
    month: "Wrzesień",
  });
  await button(/Dodaj 127,49/).click();
  await expect(page.getByRole("alert")).toContainText("masz szkic");
  expect(script.writes).toHaveLength(0);
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Dodaj" })
    .click();
  await expect(page.getByPlaceholder("0.00")).toHaveValue("50+30");
});

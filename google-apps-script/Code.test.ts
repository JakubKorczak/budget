import { expect, test } from "vitest";
import { first, second, scriptFixture } from "./fixture";

const payment = {
  action: "receivePayment",
  key: first.shortcut,
  merchant: "Lidl",
  amount: "127,49 zł",
  currency: "PLN",
  paidAt: "2027-09-14T22:05:00Z",
  eventId: "test-001",
};

test("odbiór i rozliczanie wymagają różnych kluczy i izolują właścicieli", () => {
  const { post, list } = scriptFixture();
  expect(post(payment).success).toBe(true);
  expect(post({ ...payment, key: first.app }).success).toBe(false);
  expect(list(first.shortcut)).toBeUndefined();
  expect(list(second.app)).toEqual([]);
  const [{ id }] = list();
  for (const action of ["approvePayment", "skipPayment"]) {
    expect(
      post({
        action,
        spreadsheetId: "test-spreadsheet",
        key: second.app,
        id,
        category: "Spożywcze",
      }).success
    ).toBe(false);
  }
  expect(list()).toHaveLength(1);
});

test("powtórka zdarzenia, podobna płatność oraz pominięcie", () => {
  const { post, list, writes } = scriptFixture();
  post(payment);
  post(payment);
  expect(list()).toHaveLength(1);
  post({
    ...payment,
    merchant: " LIDL ",
    eventId: "test-002",
    paidAt: "2027-09-14T22:09:00Z",
  });
  expect(list()).toHaveLength(2);
  const duplicate = list()[0];
  expect(duplicate.duplicate).toBe(true);
  expect(
    post({
      action: "approvePayment",
      spreadsheetId: "test-spreadsheet",
      key: first.app,
      id: duplicate.id,
      category: "Spożywcze",
    }).success
  ).toBe(false);
  const skip = {
    action: "skipPayment",
    spreadsheetId: "test-spreadsheet",
    key: first.app,
    id: duplicate.id,
  };
  expect(post(skip).success).toBe(true);
  expect(post(skip).success).toBe(true);
  expect(list()).toHaveLength(1);
  expect(list()[0].suggestion).toBeNull();
  expect(writes).toHaveLength(0);
});

test("Warszawa, właściwy dzień, grosze, utracona odpowiedź i prywatna nauka", () => {
  const { post, list, cell, writes, faults } = scriptFixture();
  post(payment);
  expect(list()[0]).toMatchObject({
    amountCents: 12749,
    day: 15,
    month: "Wrzesień",
  });
  const approve = {
    action: "approvePayment",
    spreadsheetId: "test-spreadsheet",
    key: first.app,
    id: list()[0].id,
    category: "Chemia domowa",
    amount: 1,
  };
  faults.afterWrite = true;
  expect(post(approve).success).toBe(false);
  expect(cell.value).toBe(137.49);
  faults.afterWrite = false;
  expect(post(approve).success).toBe(true);
  expect(post(approve).success).toBe(true);
  expect(writes).toEqual([{ sheetId: 99, rowIndex: 79, columnIndex: 22 }]);
  expect(list()).toEqual([]);
  post({ ...payment, eventId: "test-003", amount: 50 });
  post({ ...payment, key: second.shortcut });
  expect(list()[0].suggestion).toBe("Chemia domowa");
  expect(list(second.app)[0].suggestion).toBeNull();
});

test("chroni nieobsługiwane formuły i dopisuje do istniejącego działania", () => {
  const { post, list, cell, writes } = scriptFixture();
  post(payment);
  const approve = {
    action: "approvePayment",
    spreadsheetId: "test-spreadsheet",
    key: first.app,
    id: list()[0].id,
    category: "Spożywcze",
  };
  cell.formula = "=SUM(A1:A3)";
  expect(post(approve).success).toBe(false);
  cell.formula = "=4+6";
  expect(post({ ...approve, category: "Grupa" }).success).toBe(false);
  expect(writes).toHaveLength(0);
  expect(post(approve).success).toBe(true);
  expect(cell.formula).toBe("=4+6+127,49");
});

test("odrzuca błędne kwoty, waluty i daty oraz zapis w innym roku", () => {
  const { post, list, writes } = scriptFixture();
  for (const invalid of [
    { amount: -5 },
    { amount: 0 },
    { amount: "1.123" },
    { amount: "20 USD" },
    { currency: "EUR" },
    { paidAt: "2027-02-31T12:00:00Z" },
    { paidAt: "2027-10-12" },
  ]) {
    expect(post({ ...payment, ...invalid }).success).toBe(false);
  }
  expect(list()).toEqual([]);
  post({ ...payment, paidAt: "2026-09-01T10:00:00Z" });
  const approve = {
    action: "approvePayment",
    spreadsheetId: "test-spreadsheet",
    key: first.app,
    id: list()[0].id,
    category: "Spożywcze",
  };
  expect(post(approve).success).toBe(false);
  expect(writes).toHaveLength(0);
});

test("dwie osoby sumują wydatki w tej samej komórce pomimo błędu po zapisie", () => {
  const { post, list, writes, cell, faults } = scriptFixture();
  const decision = {
    action: "approvePayment",
    category: "Spożywcze",
    spreadsheetId: "test-spreadsheet",
  };
  cell.value = "";
  post(payment);
  post({ ...payment, key: second.shortcut, amount: 0.01 });
  const a = { ...decision, key: first.app, id: list()[0].id };
  const b = { ...decision, key: second.app, id: list(second.app)[0].id };
  expect(post({ ...a, spreadsheetId: "wrong" }).success).toBe(false);
  faults.afterWrite = true;
  expect(post(a).success).toBe(false);
  faults.afterWrite = false;
  expect(post(b).success).toBe(true);
  expect(post({ ...a, action: "skipPayment" }).success).toBe(false);
  expect(post(a).success).toBe(true);
  expect(cell.value).toBe(127.5);
  expect(writes).toHaveLength(2);
});

test("brak sprzedawcy i daty nie blokuje odbioru ani nie uczy wspólnej kategorii", () => {
  const { post, list } = scriptFixture();
  expect(
    post({
      ...payment,
      merchant: undefined,
      paidAt: undefined,
      amount: "1 234,56 PLN",
    }).success
  ).toBe(true);
  expect(list()[0]).toMatchObject({
    merchant: "",
    amountCents: 123456,
    suggestion: null,
  });
});

test("powtórzenie eventId z inną kwotą oraz nieunikalne klucze są odrzucane", () => {
  const { post, values, list } = scriptFixture();
  post(payment);
  expect(post({ ...payment, amount: 90 }).success).toBe(false);
  expect(list()).toHaveLength(1);
  values.PAYMENT_PROFILES = JSON.stringify([
    first,
    { ...second, shortcut: first.app },
  ]);
  expect(post(payment).success).toBe(false);
  expect(list()).toBeUndefined();
});

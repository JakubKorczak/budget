import { expect, test } from "vitest";
import { suggestCategory, type Payment } from "./payments";

const payment: Payment = {
  merchant: "LIDL 123",
  id: "1",
  amountCents: 500,
  duplicate: false,
  month: "Wrzesień",
  day: 15,
  paidAt: "2027-09-15T12:00:00Z",
  suggestion: null,
  posting: null,
};
const categories = [{ Dom: ["Spożywcze", "Paliwo", "Taxi", "Chemia domowa"] }];

test("podpowiada tylko dostępne podkategorie i respektuje osobiste przypisanie", () => {
  expect(suggestCategory(payment, categories)).toBe("Spożywcze");
  expect(
    suggestCategory({ ...payment, suggestion: "Chemia domowa" }, categories)
  ).toBe("Chemia domowa");
  expect(
    suggestCategory({ ...payment, suggestion: "Usunięta" }, categories)
  ).toBe("");
  expect(suggestCategory({ ...payment, merchant: "Orlen" }, categories)).toBe(
    "Paliwo"
  );
  expect(
    suggestCategory({ ...payment, merchant: "Uber Eats" }, categories)
  ).toBe("");
  expect(suggestCategory({ ...payment, merchant: "Uber" }, categories)).toBe(
    "Taxi"
  );
  expect(suggestCategory(payment, [])).toBe("");
});

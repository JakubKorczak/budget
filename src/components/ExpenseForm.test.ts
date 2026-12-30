import { describe, expect, it } from "vitest";

import {
  evaluateLinearExpression,
  parsePriceInput,
  tokenizeLinearExpression,
} from "../lib/budgetExpression";

describe("budget expression parser", () => {
  it("calculates addition and subtraction without eval", () => {
    expect(evaluateLinearExpression("12,50+3-1,25")).toBe(14.25);
  });

  it("rejects repeated and unsupported operators", () => {
    expect(tokenizeLinearExpression("12++3")).toBeNull();
    expect(parsePriceInput("2*3")).toBeNull();
  });

  it("keeps a leading equals sign as a spreadsheet formula", () => {
    expect(parsePriceInput("=10,50+2")).toEqual({
      mode: "formula",
      formula: "=10.50+2",
    });
  });

  it.each([
    ["100+20", "=100+20"],
    [" 12,50 + 3 - 1.25 ", "=12.50+3-1.25"],
    ["-5-2", "=-5-2"],
    ["=12-2", "=12-2"],
  ])("keeps the calculation %s in the spreadsheet", (input, formula) => {
    expect(parsePriceInput(input)).toEqual({ mode: "formula", formula });
  });

  it.each(["12,50", "-12,50", "0", "+5"])(
    "saves a single amount %s as a number",
    (input) => {
      expect(parsePriceInput(input)).toEqual({
        mode: "value",
        amount: Number(input.replace(",", ".")),
      });
    }
  );

  it.each(["12+", "1--2", "==2+3", "=2+", "12,345+1"])(
    "rejects incomplete or invalid calculations %s",
    (input) => {
      expect(parsePriceInput(input)).toBeNull();
    }
  );
});

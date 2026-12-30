import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { randomUUID } from "node:crypto";

const code = readFileSync("google-apps-script/Code.gs", "utf8");
export const first = {
  id: "one",
  shortcut: "a".repeat(32),
  app: "b".repeat(32),
};
export const second = {
  id: "two",
  shortcut: "c".repeat(32),
  app: "d".repeat(32),
};
export function scriptFixture() {
  const values: Record<string, string> = {
    PAYMENT_PROFILES: JSON.stringify([first, second]),
    BUDGET_YEAR: "2027",
    BUDGET_SPREADSHEET_ID: "test-spreadsheet",
  };
  const cell = { value: 10 as string | number, formula: "" };
  const writes: unknown[] = [];
  const markers = new Set<string>();
  type Filter = { developerMetadataLookup: { metadataValue: string } };
  let locked = false;
  const faults = { afterWrite: false };
  const sheet = {
    getSheetId: () => 99,
    getRange: (_row: number, col: number) => ({
      getDisplayValues: () =>
        col === 2
          ? [
              ["Spożywcze"],
              ["Chemia domowa"],
              ["Paliwo"],
              ["Taksówki"],
              ["Restauracje"],
            ]
          : [],
      getFormula: () => cell.formula,
      getValue: () => cell.value,
    }),
  };
  const api = {
    DeveloperMetadata: {
      search: ({ dataFilters }: { dataFilters: Filter[] }) => {
        const id = dataFilters[0].developerMetadataLookup.metadataValue;
        return {
          matchedDeveloperMetadata: markers.has(id)
            ? [{ developerMetadata: { metadataValue: id } }]
            : [],
        };
      },
    },
    batchUpdate: ({
      requests,
    }: {
      requests: Array<Record<string, unknown>>;
    }) => {
      if (!locked) throw Error("missing lock");
      if (requests[0].deleteDeveloperMetadata) {
        const { dataFilter } = requests[0].deleteDeveloperMetadata as {
          dataFilter: Filter;
        };
        markers.delete(dataFilter.developerMetadataLookup.metadataValue);
        return;
      }
      const update = requests[0].updateCells as {
        start: unknown;
        rows: [
          {
            values: [
              {
                userEnteredValue: {
                  formulaValue?: string;
                  numberValue?: number;
                };
              },
            ];
          },
        ];
      };
      const meta = requests[1].createDeveloperMetadata as {
        developerMetadata: { metadataValue: string };
      };
      markers.add(meta.developerMetadata.metadataValue);
      writes.push(update.start);
      const next = update.rows[0].values[0].userEnteredValue;
      cell.formula = next.formulaValue ?? "";
      cell.value = next.numberValue ?? cell.value;
      if (faults.afterWrite) throw Error("lost response");
    },
  };
  const run = runInNewContext(code + "\ndoPost", {
    ContentService: {
      MimeType: {},
      createTextOutput: (s: string) => ({ setMimeType: () => JSON.parse(s) }),
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperties: () => ({ ...values }),
        getProperty: (k: string) => values[k],
        setProperty: (k: string, v: string) => {
          values[k] = v;
        },
        deleteProperty: (k: string) => {
          delete values[k];
        },
      }),
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => (locked = true),
        releaseLock: () => {
          locked = false;
        },
      }),
    },
    Utilities: {
      getUuid: randomUUID,
      formatDate: (date: Date, zone: string) =>
        new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(date),
    },
    SpreadsheetApp: {
      openById: () => ({
        getSheetByName: (name: string) =>
          name === "Wzorzec kategorii"
            ? {
                getRange: () => ({
                  getDisplayValues: () => [
                    ["nazwa kategorii"],
                    ["Grupa"],
                    ["Spożywcze"],
                    ["Chemia domowa"],
                    ["Paliwo"],
                    ["Taksówki"],
                    ["Restauracje"],
                  ],
                }),
              }
            : name === "Wrzesień"
              ? sheet
              : null,
      }),
    },
    Sheets: { Spreadsheets: api },
  });
  const post = (body: object) =>
    run({ postData: { contents: JSON.stringify(body) } });
  const list = (key = first.app) =>
    post({ action: "listPayments", key, spreadsheetId: "test-spreadsheet" })
      .payments;
  return { post, list, writes, cell, faults, values };
}

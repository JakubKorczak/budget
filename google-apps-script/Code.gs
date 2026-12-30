/**
 * Google Apps Script - Endpoint do zapisu wydatków
 *
 * INSTRUKCJA WDROŻENIA:
 * 1. Otwórz swój arkusz Google Sheets
 * 2. Przejdź do Extensions > Apps Script
 * 3. Wklej ten kod
 * 4. Kliknij Deploy > New deployment
 * 5. Wybierz typ: Web app
 * 6. Ustaw:
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 7. Skopiuj URL Web App i wklej go do .env jako VITE_APPS_SCRIPT_URL
 *
 * Konfiguracja płatności i aktualizacja wdrożenia: PLATNOSCI.md
 */

/**
 * Obsługa żądań GET
 * Używane przez aplikację React do dodawania wydatków (obejście CORS)
 */
function doGet(e) {
  try {
    // Sprawdź czy parametry istnieją (gdy testujesz w edytorze, e może być undefined)
    const params = e && e.parameter ? e.parameter : {};
    const action = params.action;

    if (action === "capabilities") {
      return jsonOutput({
        success: true,
        protocolVersion: 2,
        capabilities: ["batch", "compareAndSet", "validateOnly"],
      });
    }

    if (action === "addExpense" || action === "addSalary") {
      const category = params.category;
      const day = parseInt(params.day);
      const amount = params.amount ? parseFloat(params.amount) : null;
      const month = params.month;
      const formula = params.formula;
      const mode = params.mode;

      const entryType = action === "addSalary" ? "salary" : "expense";

      return handleLegacyEntryWithLock(
        category,
        day,
        amount,
        month,
        formula,
        mode,
        entryType
      );
    }

    // Endpoint testowy
    return ContentService.createTextOutput(
      JSON.stringify({
        status: "OK",
        message: "Apps Script endpoint is working",
        timestamp: new Date().toISOString(),
        receivedParams: params,
      })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (error) {
    return ContentService.createTextOutput(
      JSON.stringify({
        success: false,
        error: error.toString(),
        stack: error.stack || "No stack trace",
      })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * Operacje na prywatnych płatnościach są dostępne wyłącznie przez POST.
 */
function doPost(e) {
  try {
    let data;
    try {
      data = JSON.parse(e.postData.contents);
    } catch (error) {
      return jsonOutput({ success: false, error: "Nieprawidłowy JSON" });
    }
    if (["receivePayment", "listPayments", "approvePayment", "skipPayment"].includes(data.action)) {
      return handlePayment_(data);
    }
    if (data.action === "applyBudgetEntries") {
      return handleApplyBudgetEntries(data);
    }
    const { action, category, day, amount, month, formula, mode } = data;

    if (action === "addExpense" || action === "addSalary") {
      const entryType = action === "addSalary" ? "salary" : "expense";
      return handleLegacyEntryWithLock(
        category,
        day,
        amount,
        month,
        formula,
        mode,
        entryType
      );
    }

    return ContentService.createTextOutput(
      JSON.stringify({
        success: false,
        error: "Unknown action",
      })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (error) {
    return ContentService.createTextOutput(
      JSON.stringify({
        success: false,
        error: error.toString(),
      })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}

var BUDGET_MONTHS = [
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

function jsonOutput(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function handleApplyBudgetEntries(request) {
  var commands = Array.isArray(request.commands) ? request.commands : [];
  if (request.protocolVersion !== 2) {
    return jsonOutput({ success: false, error: "Unsupported protocol version" });
  }
  if (!commands.length || commands.length > 10) {
    return jsonOutput({
      success: false,
      error: "Batch musi zawierać od 1 do 10 operacji",
    });
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) {
    return jsonOutput({
      success: true,
      results: commands.map(function (command) {
        return {
          commandId: command.commandId || "unknown",
          status: "retryable",
          current: command.expected || { mode: "empty" },
          message: "busy",
        };
      }),
    });
  }

  try {
    var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    var results = commands.map(function (command) {
      return applyBudgetEntryCommand(
        spreadsheet,
        command,
        request.validateOnly === true
      );
    });
    if (request.validateOnly !== true) {
      SpreadsheetApp.flush();
    }
    return jsonOutput({ success: true, protocolVersion: 2, results: results });
  } catch (error) {
    return jsonOutput({ success: false, error: error.toString() });
  } finally {
    lock.releaseLock();
  }
}

function applyBudgetEntryCommand(spreadsheet, command, validateOnly) {
  var validationError = validateBudgetEntryCommand(command);
  if (validationError) {
    return {
      commandId: command && command.commandId ? command.commandId : "unknown",
      status: "invalid",
      current: command && command.expected ? command.expected : { mode: "empty" },
      message: validationError,
    };
  }

  var sheet = spreadsheet.getSheetByName(command.month);
  if (!sheet) {
    return invalidCommandResult(command, "Nie znaleziono arkusza miesiąca");
  }
  var row = resolveCategoryRow(sheet, command.month, command.entryType, command.category);
  if (row === -1) {
    return invalidCommandResult(command, "Nie znaleziono kategorii w arkuszu");
  }

  var column = 8 + Number(command.day);
  var cell = sheet.getRange(row, column);
  var current = readCanonicalCell(cell);
  var desired = normalizeCanonicalCell(command.desired);
  var expected = normalizeCanonicalCell(command.expected);

  if (canonicalCellsEqual(current, desired)) {
    return {
      commandId: command.commandId,
      status: "alreadyApplied",
      current: current,
    };
  }
  if (!canonicalCellsEqual(current, expected)) {
    return {
      commandId: command.commandId,
      status: "conflict",
      current: current,
      message: "Wartość w arkuszu różni się od wartości bazowej",
    };
  }
  if (validateOnly) {
    return {
      commandId: command.commandId,
      status: "applied",
      current: current,
      message: "validateOnly",
    };
  }

  if (desired.mode === "formula") {
    cell.setFormula(desired.formula);
  } else {
    cell.setValue(desired.amount);
  }
  return {
    commandId: command.commandId,
    status: "applied",
    current: desired,
  };
}

function validateBudgetEntryCommand(command) {
  if (!command || typeof command !== "object") return "Brak operacji";
  if (!command.commandId || typeof command.commandId !== "string") return "Brak commandId";
  if (command.entryType !== "expense" && command.entryType !== "salary") return "Nieprawidłowy typ wpisu";
  if (BUDGET_MONTHS.indexOf(command.month) === -1) return "Nieprawidłowy miesiąc";
  if (!Number.isInteger(Number(command.day)) || Number(command.day) < 1 || Number(command.day) > 31) return "Nieprawidłowy dzień";
  if (!command.category || typeof command.category !== "string" || command.category.length > 200) return "Nieprawidłowa kategoria";
  if (!command.expected || !command.desired) return "Brak wartości bazowej lub docelowej";
  if (!isValidCanonicalCell(command.expected, true)) return "Nieprawidłowa wartość bazowa";
  if (!isValidCanonicalCell(command.desired, false)) return "Nieprawidłowa wartość docelowa";
  return null;
}

function isValidCanonicalCell(value, allowEmpty) {
  if (!value || typeof value !== "object") return false;
  if (value.mode === "empty") return allowEmpty;
  if (value.mode === "value") return Number.isFinite(Number(value.amount));
  if (value.mode !== "formula") return false;
  return (
    typeof value.formula === "string" &&
    value.formula.length <= 100 &&
    /^=[0-9.,+\-\s]+$/.test(value.formula) &&
    Number.isFinite(Number(value.amount))
  );
}

function invalidCommandResult(command, message) {
  return {
    commandId: command.commandId,
    status: "invalid",
    current: command.expected || { mode: "empty" },
    message: message,
  };
}

function normalizeCanonicalCell(value) {
  if (!value || value.mode === "empty") return { mode: "empty" };
  if (value.mode === "formula") {
    return {
      mode: "formula",
      formula: String(value.formula).trim(),
      amount: roundBudgetAmount(value.amount),
    };
  }
  return { mode: "value", amount: roundBudgetAmount(value.amount) };
}

function readCanonicalCell(cell) {
  var formula = cell.getFormula();
  var value = cell.getValue();
  if (formula) {
    return {
      mode: "formula",
      formula: formula.trim(),
      amount: roundBudgetAmount(value),
    };
  }
  if (value === "" || value === null) return { mode: "empty" };
  return { mode: "value", amount: roundBudgetAmount(value) };
}

function roundBudgetAmount(value) {
  var numeric = Number(value);
  return Number.isFinite(numeric) ? Math.round(numeric * 100) / 100 : 0;
}

function canonicalCellsEqual(left, right) {
  var a = normalizeCanonicalCell(left);
  var b = normalizeCanonicalCell(right);
  if (a.mode !== b.mode) return false;
  if (a.mode === "empty") return true;
  if (a.mode === "formula") {
    return a.formula === b.formula && a.amount === b.amount;
  }
  return a.amount === b.amount;
}

function resolveCategoryRow(sheet, month, entryType, category) {
  var cache = CacheService.getScriptCache();
  var cacheKey = "budget-rows-v2:" + entryType + ":" + month;
  var cached = cache.get(cacheKey);
  var rows = cached ? JSON.parse(cached) : buildCategoryRowMap(sheet, entryType);
  if (!cached) {
    cache.put(cacheKey, JSON.stringify(rows), 21600);
  }
  var normalized = String(category).trim().toLowerCase();
  var row = rows[normalized];

  if (row && sheet.getRange(row, 2).getDisplayValue().trim().toLowerCase() === normalized) {
    return row;
  }
  rows = buildCategoryRowMap(sheet, entryType);
  cache.put(cacheKey, JSON.stringify(rows), 21600);
  return rows[normalized] || -1;
}

function buildCategoryRowMap(sheet, entryType) {
  var firstRow = entryType === "salary" ? 58 : 79;
  var lastRow = entryType === "salary" ? 70 : 257;
  var values = sheet.getRange(firstRow, 2, lastRow - firstRow + 1, 1).getDisplayValues();
  var result = {};
  values.forEach(function (row, index) {
    var label = row[0] ? row[0].trim().toLowerCase() : "";
    if (label && label !== "." && result[label] === undefined) {
      result[label] = firstRow + index;
    }
  });
  return result;
}

function handleLegacyEntryWithLock(
  category,
  day,
  amount,
  month,
  formula,
  mode,
  entryType
) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) {
    return jsonOutput({ success: false, retryable: true, error: "busy" });
  }
  try {
    const result = handleAddExpense(
      category,
      day,
      amount,
      month,
      formula,
      mode,
      entryType
    );
    SpreadsheetApp.flush();
    return result;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Główna funkcja dodająca wydatek do arkusza
 */
function handleAddExpense(category, day, amount, month, formula, mode, entryType) {
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(month);

    if (!sheet) {
      return ContentService.createTextOutput(
        JSON.stringify({
          success: false,
          error: "Nie znaleziono arkusza dla miesiąca: " + month,
        })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    // Zakres zależy od rodzaju wpisu: wynagrodzenia B58:B70, wydatki B79:B257.
    const isSalary = entryType === "salary";
    const categoryRowIndex = resolveCategoryRow(
      sheet,
      month,
      isSalary ? "salary" : "expense",
      category
    );

    if (categoryRowIndex === -1) {
      return ContentService.createTextOutput(
        JSON.stringify({
          success: false,
          error: 'Kategoria nie znaleziona: "' + category + '"',
        })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    // Oblicz kolumnę na podstawie dnia (kolumna I = dzień 1, indeks 9)
    const dayColumnIndex = 8 + parseInt(day);

    // Zapisz wartość lub formułę
    const cell = sheet.getRange(categoryRowIndex, dayColumnIndex);
    const hasFormula =
      (mode === "formula" && formula) ||
      (typeof formula === "string" && formula.trim().startsWith("="));

    if (hasFormula) {
      cell.setFormula(formula);
    } else {
      if (typeof amount !== "number" || isNaN(amount)) {
        throw new Error("Brak prawidłowej kwoty do zapisania");
      }
      cell.setValue(amount);
    }

    return ContentService.createTextOutput(
      JSON.stringify({
        success: true,
        message: hasFormula
          ? "Formuła dodana pomyślnie"
          : isSalary
            ? "Wynagrodzenie dodane pomyślnie"
            : "Wydatek dodany pomyślnie",
        data: {
          category: category,
          day: day,
          amount: amount,
          formula: hasFormula ? formula : null,
          mode: hasFormula ? "formula" : "value",
          month: month,
          row: categoryRowIndex,
          column: dayColumnIndex,
        },
      })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (error) {
    return ContentService.createTextOutput(
      JSON.stringify({
        success: false,
        error: error.toString(),
        stack: error.stack,
      })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}

// Uruchom raz w edytorze powiązanego arkusza. Nie loguj wygenerowanych kluczy.
function setupPaymentProfiles() {
  const store = PropertiesService.getScriptProperties();
  if (store.getProperty("PAYMENT_PROFILES")) throw Error("Profile już istnieją");
  const book = SpreadsheetApp.getActiveSpreadsheet();
  Sheets.Spreadsheets.get(book.getId(), { fields: "spreadsheetId" });
  store.setProperties({
    BUDGET_SPREADSHEET_ID: book.getId(),
    BUDGET_YEAR: Utilities.formatDate(new Date(), "Europe/Warsaw", "yyyy"),
    PAYMENT_PROFILES: JSON.stringify(["one", "two"].map(id => ({
      id, shortcut: Utilities.getUuid(), app: Utilities.getUuid(),
    }))),
  });
}

function paymentError_(error) {
  return jsonOutput({ success: false, error });
}

function handlePayment_(data) {
  const lock = LockService.getScriptLock();
  const store = PropertiesService.getScriptProperties();
  const receiving = data.action === "receivePayment";
  try {
    const profiles = JSON.parse(store.getProperty("PAYMENT_PROFILES") || "[]");
    const keys = profiles.flatMap(p => [p.app, p.shortcut]);
    if (!profiles.length || keys.some(k => typeof k !== "string" || k.length < 32) ||
        new Set(keys).size !== keys.length ||
        new Set(profiles.map(p => p.id)).size !== profiles.length ||
        profiles.some(p => !/^[a-z0-9_-]{1,32}$/i.test(p.id))) {
      return paymentError_("Sprawdź konfigurację profili w Apps Script.");
    }
    const owner = profiles.find(p => data.key === (receiving ? p.shortcut : p.app));
    if (!owner) return paymentError_("Nieprawidłowy klucz płatności.");
    if (!lock.tryLock(5000)) return paymentError_("Budżet jest zajęty. Spróbuj ponownie.");
    try {
      const prefix = "pay:" + owner.id + ":";
      const all = store.getProperties();
      if (!receiving && data.spreadsheetId !== all.BUDGET_SPREADSHEET_ID) {
        return paymentError_("PWA i Apps Script muszą wskazywać ten sam arkusz.");
      }
      const items = Object.keys(all).filter(k => k.startsWith(prefix)).map(k => JSON.parse(all[k]));
      if (receiving) return receivePayment_(store, prefix, items, data);
      if (data.action === "listPayments") {
        const payments = items.filter(p => !p.closedAt).sort((a, b) => b.time - a.time).map(p => ({
          id: p.id, merchant: p.merchant, amountCents: p.amountCents,
          paidAt: new Date(p.time).toISOString(), month: p.month, day: p.day,
          duplicate: p.duplicate, posting: p.posting || null,
          suggestion: p.merchant ? all[merchantKey_(prefix, p.merchant)] || null : null,
        }));
        return jsonOutput({ success: true, payments });
      }
      const item = items.find(p => p.id === data.id);
      if (!item) return paymentError_("Nie znaleziono płatności. Odśwież listę.");
      if (item.closedAt) {
        const same = data.action === "skipPayment" ? !item.category : item.category === data.category && !!item.category;
        return same ? jsonOutput({ success: true }) : paymentError_("Płatność już rozliczono. Odśwież listę.");
      }
      if (data.action === "skipPayment") {
        if (item.posting) return paymentError_("Najpierw dokończ zapis płatności.");
        item.closedAt = Date.now();
        store.setProperty(prefix + item.id, JSON.stringify(item));
        return jsonOutput({ success: true });
      }
      return approvePayment_(store, prefix, item, data, all);
    } finally {
      lock.releaseLock();
    }
  } catch (error) {
    return paymentError_("Nie udało się potwierdzić operacji. Odśwież listę i spróbuj ponownie.");
  }
}

function merchantKey_(prefix, merchant) {
  return "merchant:" + prefix + merchant.toLowerCase();
}

function paymentTime_(input) {
  if (input == null || input === "") return Date.now();
  if (typeof input !== "string" ||
      !/^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d{1,3})?(Z|[+-]\d\d:\d\d)$/.test(input)) return NaN;
  const date = input.slice(0, 10);
  const day = new Date(date);
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== date) return NaN;
  return Date.parse(input);
}

function receivePayment_(store, prefix, items, data) {
  const text = typeof data.amount === "number" || typeof data.amount === "string"
    ? String(data.amount).trim() : "";
  const parts = /^(\d{1,8}|\d{1,3}(?:[ \u00a0\u202f]\d{3}){1,2})(?:[.,](\d{1,2}))?(?:\s*(?:zł|PLN))?$/i.exec(text);
  const amountCents = parts ? Number(parts[1].replace(/\s/g, "")) * 100 + Number((parts[2] || "").padEnd(2, "0")) : 0;
  if (data.currency !== "PLN" || !amountCents) return paymentError_("Wymagana dodatnia kwota w PLN.");
  const time = paymentTime_(data.paidAt);
  if (!Number.isFinite(time)) return paymentError_("Wymagana data ISO 8601 ze strefą czasu.");
  const merchant = data.merchant == null ? "" : data.merchant;
  const eventId = data.eventId == null ? "" : data.eventId;
  if (typeof merchant !== "string" || merchant.length > 100 ||
      typeof eventId !== "string" || !/^[\w.:-]{0,100}$/.test(eventId)) {
    return paymentError_("Sprawdź nazwę sprzedawcy i identyfikator.");
  }
  const name = merchant.trim().replace(/\s+/g, " ");
  const recent = items.filter(p => {
    if (!p.closedAt || Date.now() - p.closedAt < 14 * 86400000) return true;
    store.deleteProperty(prefix + p.id);
    return false;
  });
  const previous = eventId && recent.find(p => p.eventId === eventId);
  if (previous) {
    if (previous.amountCents !== amountCents || previous.merchant !== name ||
        (data.paidAt && previous.time !== time)) return paymentError_("Identyfikator jest już używany.");
    return jsonOutput({ success: true });
  }
  if (recent.filter(p => !p.closedAt).length >= 150) return paymentError_("Rozlicz zaległe płatności.");
  const duplicate = recent.some(p => p.amountCents === amountCents &&
    p.merchant.toLowerCase() === name.toLowerCase() && Math.abs(p.time - time) <= 300000);
  const [year, month, day] = Utilities.formatDate(new Date(time), "Europe/Warsaw", "yyyy-MM-dd").split("-");
  const item = {
    id: Utilities.getUuid(), eventId, merchant: name, amountCents, time, duplicate,
    year, month: BUDGET_MONTHS[Number(month) - 1], day: Number(day),
  };
  store.setProperty(prefix + item.id, JSON.stringify(item));
  return jsonOutput({ success: true });
}

// Wzorzec zawiera także nagłówki. Tylko podkategorie są celami wydatków.
function paymentCategoryRow_(book, sheet, category) {
  const template = book.getSheetByName("Wzorzec kategorii");
  if (!template || !sheet) return -1;
  let group = false;
  let header = false;
  let allowed = false;
  for (const [value] of template.getRange(34, 2, 180, 1).getDisplayValues()) {
    const label = value.trim();
    if (!label || label === ".") continue;
    if (label === "nazwa kategorii") { header = true; continue; }
    if (header) { header = false; group = true; continue; }
    if (group && label === category) allowed = true;
  }
  if (!allowed) return -1;
  const matches = [];
  sheet.getRange(79, 2, 179, 1).getDisplayValues().forEach(([label], index) => {
    if (label.trim() === category) matches.push(79 + index);
  });
  return matches.length === 1 ? matches[0] : -1;
}

function paymentCellValue_(cell, cents) {
  const value = cell.getValue();
  const formula = cell.getFormula();
  if (value !== "" && !Number.isFinite(value)) return null;
  if (!formula) {
    const total = Math.round(Number(value) * 100) + cents;
    if (!Number.isSafeInteger(total) || Math.abs(Number(value) * 100 - Math.round(Number(value) * 100)) > 0.00001) return null;
    return { numberValue: total / 100 };
  }
  if (!/^=[+-]?\d+(?:[.,]\d{1,2})?(?:[+-]\d+(?:[.,]\d{1,2})?)*$/.test(formula)) return null;
  const amount = (cents / 100).toFixed(2).replace(".", formula.includes(".") ? "." : ",");
  const next = formula + "+" + amount;
  return next.length <= 100 ? { formulaValue: next } : null;
}

function approvePayment_(store, prefix, item, data, config) {
  const category = data.category;
  if (!category || typeof category !== "string" || category.length > 200 ||
      (item.posting && category !== item.posting)) return paymentError_("Sprawdź kategorię płatności.");
  if (item.duplicate && data.confirmDuplicate !== true) return paymentError_("Potwierdź, że to osobny zakup.");
  const bookId = config.BUDGET_SPREADSHEET_ID;
  if (!bookId || item.year !== config.BUDGET_YEAR || (item.bookId && item.bookId !== bookId)) {
    return paymentError_("Sprawdź arkusz i rok budżetu w Apps Script.");
  }
  // Anonimowy znacznik istnieje tylko pomiędzy zapisem a zamknięciem wpisu.
  const lookup = {metadataKey: "budgetPayment", metadataValue: item.id, visibility: "PROJECT"};
  const filter = {developerMetadataLookup: lookup};
  const api = Sheets.Spreadsheets;
  const alreadyWritten = item.posting &&
    (api.DeveloperMetadata.search({dataFilters: [filter]}, bookId).matchedDeveloperMetadata || []).length;
  if (!alreadyWritten) {
    const book = SpreadsheetApp.openById(bookId);
    const sheet = book.getSheetByName(item.month);
    const row = paymentCategoryRow_(book, sheet, category);
    if (row < 0) return paymentError_("Nie znaleziono jednoznacznej kategorii w arkuszu miesiąca.");
    const cell = sheet.getRange(row, 8 + item.day);
    const next = paymentCellValue_(cell, item.amountCents);
    if (!next) return paymentError_("Sprawdź zawartość komórki w arkuszu. Nie można bezpiecznie dodać kwoty.");
    item.posting = category;
    item.bookId = bookId;
    store.setProperty(prefix + item.id, JSON.stringify(item));
    api.batchUpdate({requests: [
      {updateCells: {
        start: {sheetId: sheet.getSheetId(), rowIndex: row - 1, columnIndex: 7 + item.day},
        rows: [{values: [{userEnteredValue: next}]}], fields: "userEnteredValue",
      }},
      {createDeveloperMetadata: {developerMetadata: {...lookup, location: {spreadsheet: true}}}},
    ]}, bookId);
  }
  if (item.merchant) store.setProperty(merchantKey_(prefix, item.merchant), category);
  item.category = category;
  item.closedAt = Date.now();
  delete item.posting;
  delete item.bookId;
  store.setProperty(prefix + item.id, JSON.stringify(item));
  try {
    api.batchUpdate({requests: [{deleteDeveloperMetadata: {dataFilter: filter}}]}, bookId);
  } catch (error) {
    // Zamknięty wpis już chroni przed ponowieniem. Znacznik nie zawiera danych płatności.
  }
  return jsonOutput({ success: true });
}

import type ExcelJS from "exceljs";
import { Transaction } from "./api";
import { formatTransactionType, formatSourceType, formatDate } from "./utils";

export interface LedgerExportOptions {
  month: number;
  year: number;
  snapshotStatus?: string;
  transactions: Transaction[];
}

function neutralizeSpreadsheetCell(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

function autoFitSheetColumns(ws: ExcelJS.Worksheet, minWidth = 10, maxWidth = 44) {
  ws.columns.forEach((col) => {
    let maxLen = minWidth;
    col.eachCell?.({ includeEmpty: true }, (cell) => {
      const raw = cell.value === null || cell.value === undefined ? "" : String(cell.value);
      if (raw.length + 3 > maxLen) {
        maxLen = Math.min(maxWidth, raw.length + 3);
      }
    });
    col.width = maxLen;
  });
}

export async function exportLedgerToExcel({
  month,
  year,
  snapshotStatus = "DRAFT",
  transactions,
}: LedgerExportOptions) {
  const ExcelJSImport = await import("exceljs");
  const ExcelJSRuntime =
    (ExcelJSImport as unknown as { default?: typeof ExcelJS }).default ?? ExcelJSImport;
  const wb = new ExcelJSRuntime.Workbook();
  wb.creator = "Sunday Funday ERP";
  wb.created = new Date();

  const wsTransactions = wb.addWorksheet("Transactions", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  wsTransactions.addRow(["ID", "Date", "Description", "Type", "Source", "Amount (IDR)"]);
  const headerRow = wsTransactions.getRow(1);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF16202A" },
  };

  for (const t of transactions) {
    const row = wsTransactions.addRow([
      t.id,
      neutralizeSpreadsheetCell(formatDate(t.date)),
      neutralizeSpreadsheetCell(t.label),
      neutralizeSpreadsheetCell(formatTransactionType(t.type)),
      neutralizeSpreadsheetCell(formatSourceType(t.sourceType) || "Manual"),
      Math.round(Number(t.amount) || 0),
    ]);
    row.getCell(6).numFmt = "#,##0";
  }
  autoFitSheetColumns(wsTransactions, 8, 42);

  const totalInflow = transactions
    .filter((t) => t.type === "INCOME")
    .reduce((sum, t) => sum + t.amount, 0);
  const totalOutflow = transactions
    .filter((t) => t.type === "DEDUCTION" || t.type === "CREDIT_BILL")
    .reduce((sum, t) => sum + t.amount, 0);
  const totalSavingsTransfers = transactions
    .filter((t) => t.type === "SAVINGS_TRANSFER" || t.sourceType === "SAVINGS_TRANSFER")
    .reduce((sum, t) => sum + t.amount, 0);
  const netCashflow = totalInflow - totalOutflow;

  const wsSummary = wb.addWorksheet("Summary", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  wsSummary.addRow(["Metric", "Value"]);
  const sumHeader = wsSummary.getRow(1);
  sumHeader.font = { bold: true, color: { argb: "FFFFFFFF" } };
  sumHeader.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF16202A" },
  };

  const summaryRows: Array<[string, string | number]> = [
    ["Period", `${month.toString().padStart(2, "0")}/${year}`],
    ["Snapshot Status", neutralizeSpreadsheetCell(snapshotStatus)],
    ["Total Transactions", transactions.length],
    ["Total Inflow (Income)", Math.round(totalInflow)],
    ["Total Outflow (Deductions & Debt)", Math.round(totalOutflow)],
    ...(totalSavingsTransfers > 0
      ? ([["Internal Savings Transfers (Excluded from Spend)", Math.round(totalSavingsTransfers)]] as Array<[string, number]>)
      : []),
    ["Net Cashflow", Math.round(netCashflow)],
    ["Exported At", new Date().toISOString().replace("T", " ").substring(0, 19)],
  ];
  for (const [metric, val] of summaryRows) {
    const r = wsSummary.addRow([metric, typeof val === "string" ? neutralizeSpreadsheetCell(val) : val]);
    if (typeof val === "number") {
      r.getCell(2).numFmt = "#,##0";
    }
  }
  autoFitSheetColumns(wsSummary, 16, 36);

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Ledger_${year}_${month.toString().padStart(2, "0")}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

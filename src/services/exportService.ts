import jsPDF from "jspdf";
import { blobToDataUrl, exportBackup } from "../storage/db";
import type {
  BankDeposit,
  CashCount,
  Claim,
  Expense,
  FundraisingEvent,
  ReceiptAttachment,
  Sale
} from "../types/models";
import {
  calculateBankDepositTotal,
  calculateCashCountTotal,
  calculateNetEventSurplus,
  calculateReconciliationSummary,
  calculateSaleItemTotal,
  calculateSalesTotals
} from "../utils/calculations";
import { formatDate, formatRm } from "../utils/format";
import { getReceiptAttachment } from "./receiptService";

export interface EventExportBundle {
  event: FundraisingEvent;
  sales: Sale[];
  expenses: Expense[];
  cashCount?: CashCount;
  claims: Claim[];
  bankDeposits: BankDeposit[];
}

export function exportEventCsv(bundle: EventExportBundle): string {
  const rows = [
    ["Section", "Date", "Name", "Description", "Amount", "Receipt Attachment ID", "Receipt File Name"],
    ...bundle.sales.map((sale) => [
      "Sales and donations",
      bundle.event.eventDate,
      sale.source,
      sale.remarks,
      calculateSaleItemTotal(sale).toFixed(2),
      "",
      ""
    ]),
    ...bundle.expenses.map((expense) => [
      "Expenses",
      expense.date,
      expense.payee,
      expense.description,
      expense.amount.toFixed(2),
      expense.receiptAttachmentId || "",
      ""
    ]),
    ...bundle.claims.map((claim) => [
      "Claims",
      claim.dateSubmitted,
      claim.claimant,
      claim.description,
      claim.amount.toFixed(2),
      claim.receiptAttachmentId || "",
      ""
    ]),
    ...bundle.bankDeposits.map((deposit) => [
      "Bank deposits",
      deposit.date,
      deposit.bankOrAccount,
      deposit.bankInSlipReference,
      calculateBankDepositTotal(deposit).toFixed(2),
      "",
      ""
    ])
  ];

  return rows.map((row) => row.map(csvCell).join(",")).join("\n");
}

export async function exportAppBackupJson(): Promise<string> {
  return JSON.stringify(await exportBackup(), null, 2);
}

export async function createEventPdf(bundle: EventExportBundle): Promise<Blob> {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const sales = calculateSalesTotals(bundle.sales);
  const reconciliation = calculateReconciliationSummary(bundle);
  const surplus = calculateNetEventSurplus(bundle);
  let y = 16;

  const write = (text: string, size = 10) => {
    if (y > 280) {
      doc.addPage();
      y = 16;
    }
    doc.setFontSize(size);
    doc.text(text, 14, y);
    y += size > 12 ? 8 : 6;
  };

  const addReceiptImage = async (record: Expense | Claim, attachment?: ReceiptAttachment) => {
    if (!attachment?.imageBlob) return;
    if (y > 218) {
      doc.addPage();
      y = 16;
    }
    write(`Receipt reference: ${attachment.id} | Original file: ${attachment.originalFileName}`);
    write(`Receipt for ${"payee" in record ? record.payee : record.claimant}: ${formatRm(record.amount)}`);
    const imageData = await blobToDataUrl(attachment.imageBlob);
    const format = attachment.mimeType === "image/png" ? "PNG" : "JPEG";
    doc.addImage(imageData, format, 14, y, 86, 54, undefined, "FAST");
    y += 60;
  };

  write("Church Fundraising Reconciliation by Rayner Abang Yanna", 15);
  write(`${bundle.event.activity} - ${bundle.event.venue}`);
  write(`Event date: ${formatDate(bundle.event.eventDate)} | Prepared by: ${bundle.event.preparedBy} | Checked by: ${bundle.event.checkedBy}`);
  y += 3;

  write("Sales Summary", 12);
  write(`Cash: ${formatRm(sales.cashSales)} | QR: ${formatRm(sales.qrSales)} | Other: ${formatRm(sales.otherPayments)} | Donations: ${formatRm(sales.donations)}`);
  write(`Gross collections: ${formatRm(sales.grossCollections)}`);

  write("Physical Cash Count", 12);
  write(`Total physical cash counted: ${formatRm(calculateCashCountTotal(bundle.cashCount))}`);
  write("Count all physical cash currently held. Do not deduct the opening petty-cash float in this section.");

  write("Reconciliation Summary", 12);
  for (const [label, column] of Object.entries(reconciliation)) {
    write(`${label.toUpperCase()}: Expected ${formatRm(column.expectedClosingBalance)}, Actual ${formatRm(column.actualClosingBalance)}, Difference ${formatRm(column.difference)} (${column.status})`);
  }
  write(`Net fundraising surplus: ${formatRm(surplus)}`);

  write("Expenses", 12);
  for (const expense of bundle.expenses) {
    write(`${formatDate(expense.date)} | ${expense.payee} | ${expense.description} | ${formatRm(expense.amount)} | ${expense.status}`);
    await addReceiptImage(expense, await getReceiptAttachment(expense.receiptAttachmentId));
  }

  write("Claims", 12);
  for (const claim of bundle.claims) {
    write(`${formatDate(claim.dateSubmitted)} | ${claim.claimant} | ${claim.description} | ${formatRm(claim.amount)} | ${claim.status}`);
    await addReceiptImage(claim, await getReceiptAttachment(claim.receiptAttachmentId));
  }

  write("Bank Deposits", 12);
  for (const deposit of bundle.bankDeposits) {
    write(`${formatDate(deposit.date)} | ${deposit.bankOrAccount} | Ref ${deposit.bankInSlipReference} | ${formatRm(calculateBankDepositTotal(deposit))}`);
  }

  y += 12;
  write("Prepared by: ___________________________        Checked by: ___________________________");

  return doc.output("blob");
}

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

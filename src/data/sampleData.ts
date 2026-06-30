import type {
  AuditLog,
  BankDeposit,
  CashCount,
  Claim,
  Expense,
  FundraisingEvent,
  Sale
} from "../types/models";
import { cashDenominations } from "../utils/calculations";

const createdAt = "2026-06-07T10:00:00.000Z";
const updatedAt = createdAt;
const eventId = "event_sample_st_catherine";

export const sampleEvent: FundraisingEvent = {
  id: eventId,
  createdAt,
  updatedAt,
  eventDate: "2026-06-07",
  venue: "St. Catherine Hall, Inanam",
  activity: "Parish fundraising food and donation drive",
  preparedBy: "Rayner Abang Yanna",
  checkedBy: "Church Treasurer",
  openingPettyCash: 200,
  openingQrBalance: 0,
  openingBankBalance: 0,
  notes:
    "Sample event demonstrates that opening petty cash is counted in physical cash but excluded from fundraising income.",
  cashRemovedBeforeCount: 0,
  qrTransferredToBank: 0,
  bankTransfersOut: 0
};

export const sampleSales: Sale[] = [
  {
    id: "sale_sample_cash_food",
    eventId,
    createdAt,
    updatedAt,
    source: "Food stall sales",
    quantity: 1,
    unitPrice: 1775,
    manualItemTotal: 1775,
    cashAmount: 1775,
    qrAmount: 0,
    otherAmount: 0,
    donationAmount: 0,
    remarks: "Cash sales collected by volunteers"
  },
  {
    id: "sale_sample_cash_donation",
    eventId,
    createdAt,
    updatedAt,
    source: "Cash donations",
    quantity: 1,
    unitPrice: 200,
    manualItemTotal: 200,
    cashAmount: 0,
    qrAmount: 0,
    otherAmount: 0,
    donationAmount: 200,
    remarks: "Cash donations received during event"
  },
  {
    id: "sale_sample_qr",
    eventId,
    createdAt,
    updatedAt,
    source: "QR receipts",
    quantity: 1,
    unitPrice: 229,
    manualItemTotal: 229,
    cashAmount: 0,
    qrAmount: 229,
    otherAmount: 0,
    donationAmount: 0,
    remarks: "E-wallet receipts"
  }
];

export const sampleExpenses: Expense[] = [
  {
    id: "expense_sample_cash_supplies",
    eventId,
    createdAt,
    updatedAt,
    date: "2026-06-07",
    payee: "Local supplier",
    description: "Food packaging and ice",
    paymentMethod: "Petty cash",
    receiptNumber: "RCPT-001",
    amount: 128.4,
    approvedBy: "Church Treasurer",
    status: "Paid",
    receiptAttached: false
  },
  {
    id: "expense_sample_personal_claim",
    eventId,
    createdAt,
    updatedAt,
    date: "2026-06-07",
    payee: "Volunteer purchase",
    description: "RM150 purchase paid personally; recorded as outstanding claim",
    paymentMethod: "Personal funds",
    receiptNumber: "PENDING",
    amount: 150,
    approvedBy: "Church Treasurer",
    status: "Approved",
    receiptAttached: false
  }
];

export const sampleCashCount: CashCount = {
  id: "cashcount_sample",
  eventId,
  createdAt,
  updatedAt,
  lines: cashDenominations.map((denomination) => ({
    denomination: denomination.value,
    label: denomination.label,
    quantity: denomination.value === 100 ? 21 : denomination.value === 10 ? 1 : 0,
    manualAmount: denomination.value === "manual" ? 5 : undefined
  }))
};

export const sampleClaims: Claim[] = [
  {
    id: "claim_sample_personal",
    claimNumber: "CLM-2026-001",
    eventId,
    createdAt,
    updatedAt,
    dateSubmitted: "2026-06-07",
    claimant: "Volunteer",
    description: "Personal funds used for extra supplies",
    amount: 150,
    receiptAttached: false,
    approvedBy: "Church Treasurer",
    status: "Approved",
    paymentMethod: "Personal funds"
  }
];

export const sampleBankDeposits: BankDeposit[] = [];

export const sampleAuditLog: AuditLog = {
  id: "audit_sample_seed",
  eventId,
  createdAt,
  updatedAt,
  action: "create",
  entityType: "event",
  entityId: eventId,
  message: "Sample event created"
};

export const sampleEventBundle = {
  event: sampleEvent,
  sales: sampleSales,
  expenses: sampleExpenses,
  cashCount: sampleCashCount,
  claims: sampleClaims,
  bankDeposits: sampleBankDeposits,
  auditLog: sampleAuditLog
};

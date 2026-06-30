import { describe, expect, it } from "vitest";
import type { BankDeposit, CashCount, Claim, Expense, FundraisingEvent, Sale } from "../types/models";
import {
  calculateCashCountTotal,
  calculateNetEventSurplus,
  calculateReconciliationSummary
} from "./calculations";

const event: FundraisingEvent = {
  id: "event_test",
  createdAt: "2026-06-07T00:00:00.000Z",
  updatedAt: "2026-06-07T00:00:00.000Z",
  eventDate: "2026-06-07",
  venue: "St. Catherine Hall, Inanam",
  activity: "Fundraising",
  preparedBy: "Rayner",
  checkedBy: "Treasurer",
  openingPettyCash: 200,
  openingQrBalance: 0,
  openingBankBalance: 0,
  notes: "",
  cashRemovedBeforeCount: 0,
  qrTransferredToBank: 0,
  bankTransfersOut: 0
};

const sales: Sale[] = [
  sale({ id: "cash", cashAmount: 1775 }),
  sale({ id: "donation", donationAmount: 200 }),
  sale({ id: "qr", qrAmount: 229 })
];

const expenses: Expense[] = [
  {
    id: "expense_cash",
    eventId: event.id,
    createdAt: event.createdAt,
    updatedAt: event.updatedAt,
    date: event.eventDate,
    payee: "Supplier",
    description: "Supplies",
    paymentMethod: "Petty cash",
    receiptNumber: "R1",
    amount: 128.4,
    approvedBy: "Treasurer",
    status: "Paid",
    receiptAttached: false
  }
];

const cashCount: CashCount = {
  id: "cash_count",
  eventId: event.id,
  createdAt: event.createdAt,
  updatedAt: event.updatedAt,
  lines: [
    { denomination: 100, label: "RM100", quantity: 21 },
    { denomination: 10, label: "RM10", quantity: 1 },
    { denomination: "manual", label: "Coins or other manual amount", quantity: 0, manualAmount: 5 }
  ]
};

describe("fundraising reconciliation formulas", () => {
  it("calculates expected cash from opening cash, receipts, and cash expenses", () => {
    const result = calculateReconciliationSummary({ event, sales, expenses, claims: [], bankDeposits: [], cashCount });

    expect(result.cash.expectedClosingBalance).toBe(2046.6);
  });

  it("shows a positive RM68.40 difference as Overage", () => {
    const result = calculateReconciliationSummary({ event, sales, expenses, claims: [], bankDeposits: [], cashCount });

    expect(result.cash.actualClosingBalance).toBe(2115);
    expect(result.cash.difference).toBe(68.4);
    expect(result.cash.status).toBe("Overage");
  });

  it("does not deduct opening petty cash from the physical cash count", () => {
    expect(calculateCashCountTotal(cashCount)).toBe(2115);
  });

  it("cash bank deposits reduce cash and increase bank without changing gross income", () => {
    const bankDeposit: BankDeposit = {
      id: "deposit",
      eventId: event.id,
      createdAt: event.createdAt,
      updatedAt: event.updatedAt,
      date: event.eventDate,
      depositMethod: "Cash bank-in",
      cashDeposited: 500,
      qrSettled: 0,
      bankOrAccount: "Parish account",
      bankInSlipReference: "DEP-1",
      depositedBy: "Rayner",
      verifiedBy: "Treasurer"
    };

    const result = calculateReconciliationSummary({
      event,
      sales,
      expenses,
      claims: [],
      bankDeposits: [bankDeposit],
      cashCount
    });

    expect(result.cash.expectedClosingBalance).toBe(1546.6);
    expect(result.bank.expectedClosingBalance).toBe(500);
    expect(calculateNetEventSurplus({ sales, expenses, claims: [] })).toBe(2075.6);
  });

  it("personal-fund purchases become outstanding claims and do not reduce cash", () => {
    const personalExpense: Expense = {
      ...expenses[0],
      id: "expense_personal",
      paymentMethod: "Personal funds",
      amount: 150,
      status: "Approved"
    };
    const claim: Claim = claimRecord({ status: "Approved" });

    const result = calculateReconciliationSummary({
      event,
      sales,
      expenses: [personalExpense],
      claims: [claim],
      bankDeposits: [],
      cashCount
    });

    expect(result.cash.expectedClosingBalance).toBe(2175);
    expect(result.cash.unpaidApprovedClaims).toBe(150);
  });

  it("paid claims using bank reduce bank and remove the unpaid liability", () => {
    const paidClaim = claimRecord({
      status: "Paid",
      datePaid: "2026-06-08",
      paymentMethod: "Bank",
      paymentReference: "IBG-150"
    });

    const result = calculateReconciliationSummary({
      event: { ...event, openingBankBalance: 500 },
      sales: [],
      expenses: [],
      claims: [paidClaim],
      bankDeposits: [],
      cashCount
    });

    expect(result.bank.expectedClosingBalance).toBe(350);
    expect(result.bank.unpaidApprovedClaims).toBe(0);
  });
});

function sale(patch: Partial<Sale>): Sale {
  return {
    id: patch.id || "sale",
    eventId: event.id,
    createdAt: event.createdAt,
    updatedAt: event.updatedAt,
    source: "Source",
    quantity: 1,
    unitPrice: 0,
    cashAmount: 0,
    qrAmount: 0,
    otherAmount: 0,
    donationAmount: 0,
    remarks: "",
    ...patch
  };
}

function claimRecord(patch: Partial<Claim>): Claim {
  return {
    id: "claim",
    claimNumber: "CLM-1",
    eventId: event.id,
    createdAt: event.createdAt,
    updatedAt: event.updatedAt,
    dateSubmitted: event.eventDate,
    claimant: "Volunteer",
    description: "Personal purchase",
    amount: 150,
    receiptAttached: false,
    approvedBy: "Treasurer",
    status: "Outstanding",
    ...patch
  };
}

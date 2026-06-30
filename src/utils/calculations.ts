import type {
  BankDeposit,
  CashCount,
  Claim,
  Expense,
  FundraisingEvent,
  ReconciliationStatus,
  Sale
} from "../types/models";

export interface SalesTotals {
  itemTotal: number;
  cashSales: number;
  qrSales: number;
  otherPayments: number;
  donations: number;
  grossCollections: number;
}

export interface ExpenseTotals {
  totalExpenses: number;
  cashExpenses: number;
  qrExpenses: number;
  bankExpenses: number;
  reimbursedClaimExpenses: number;
  personalFundExpenses: number;
  approvedExpenses: number;
}

export interface ClaimsTotals {
  totalOutstanding: number;
  totalApproved: number;
  totalPaid: number;
  unpaidApprovedClaims: number;
}

export interface ReconciliationColumn {
  openingBalance: number;
  received: number;
  expensesPaid: number;
  expectedClosingBalance: number;
  actualClosingBalance: number;
  difference: number;
  bankedOrTransferred: number;
  closingBalanceCarriedForward: number;
  unpaidApprovedClaims: number;
  netAvailableFunds: number;
  status: ReconciliationStatus;
  explanation: string;
}

export interface ReconciliationSummary {
  cash: ReconciliationColumn;
  qr: ReconciliationColumn;
  bank: ReconciliationColumn;
  total: ReconciliationColumn;
}

export const cashDenominations = [
  { label: "RM100", value: 100 },
  { label: "RM50", value: 50 },
  { label: "RM20", value: 20 },
  { label: "RM10", value: 10 },
  { label: "RM5", value: 5 },
  { label: "RM1", value: 1 },
  { label: "RM0.50", value: 0.5 },
  { label: "RM0.20", value: 0.2 },
  { label: "RM0.10", value: 0.1 },
  { label: "RM0.05", value: 0.05 },
  { label: "Coins or other manual amount", value: "manual" as const }
];

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calculateSaleItemTotal(sale: Sale): number {
  if (typeof sale.manualItemTotal === "number" && sale.manualItemTotal >= 0) {
    return roundMoney(sale.manualItemTotal);
  }
  const sign = sale.isRefund ? -1 : 1;
  return roundMoney(sign * sale.quantity * sale.unitPrice);
}

export function calculateSalesTotals(sales: Sale[]): SalesTotals {
  const totals = sales.reduce(
    (sum, sale) => {
      sum.itemTotal += calculateSaleItemTotal(sale);
      sum.cashSales += sale.cashAmount;
      sum.qrSales += sale.qrAmount;
      sum.otherPayments += sale.otherAmount;
      sum.donations += sale.donationAmount;
      return sum;
    },
    {
      itemTotal: 0,
      cashSales: 0,
      qrSales: 0,
      otherPayments: 0,
      donations: 0,
      grossCollections: 0
    }
  );

  totals.grossCollections = totals.cashSales + totals.qrSales + totals.otherPayments + totals.donations;
  return mapMoney(totals);
}

export function calculateExpenseTotals(expenses: Expense[], paidClaims: Claim[] = []): ExpenseTotals {
  const totals: ExpenseTotals = {
    totalExpenses: 0,
    cashExpenses: 0,
    qrExpenses: 0,
    bankExpenses: 0,
    reimbursedClaimExpenses: 0,
    personalFundExpenses: 0,
    approvedExpenses: 0
  };

  for (const expense of expenses) {
    if (expense.status === "Rejected") continue;
    totals.totalExpenses += expense.amount;
    if (expense.status === "Approved" || expense.status === "Paid") totals.approvedExpenses += expense.amount;

    if (expense.paymentMethod === "Petty cash" || expense.paymentMethod === "Cash sales") {
      totals.cashExpenses += expense.amount;
    }
    if (expense.paymentMethod === "QR or e-wallet") totals.qrExpenses += expense.amount;
    if (expense.paymentMethod === "Bank") totals.bankExpenses += expense.amount;

    // Personal-fund purchases are liabilities first. They do not reduce cash, QR, or bank until reimbursed.
    if (expense.paymentMethod === "Personal funds") totals.personalFundExpenses += expense.amount;
  }

  for (const claim of paidClaims) {
    if (claim.status === "Paid") totals.reimbursedClaimExpenses += claim.amount;
  }

  return mapMoney(totals);
}

export function calculateClaimsTotals(claims: Claim[]): ClaimsTotals {
  const totals = claims.reduce(
    (sum, claim) => {
      if (claim.status === "Rejected") return sum;
      if (claim.status === "Outstanding") sum.totalOutstanding += claim.amount;
      if (claim.status === "Approved") {
        sum.totalApproved += claim.amount;
        sum.unpaidApprovedClaims += claim.amount;
      }
      if (claim.status === "Paid") sum.totalPaid += claim.amount;
      return sum;
    },
    { totalOutstanding: 0, totalApproved: 0, totalPaid: 0, unpaidApprovedClaims: 0 }
  );
  return mapMoney(totals);
}

export function calculateCashCountTotal(cashCount?: CashCount): number {
  if (!cashCount) return 0;
  return roundMoney(
    cashCount.lines.reduce((total, line) => {
      if (line.denomination === "manual") return total + (line.manualAmount || 0);
      return total + line.denomination * line.quantity;
    }, 0)
  );
}

export function calculateBankDepositTotal(deposit: BankDeposit): number {
  return roundMoney(deposit.cashDeposited + deposit.qrSettled);
}

export function calculateBankDepositsTotals(bankDeposits: BankDeposit[]) {
  return mapMoney(
    bankDeposits.reduce(
      (sum, deposit) => {
        sum.cashDeposited += deposit.cashDeposited;
        sum.qrSettled += deposit.qrSettled;
        sum.totalDeposited += calculateBankDepositTotal(deposit);
        return sum;
      },
      { cashDeposited: 0, qrSettled: 0, totalDeposited: 0 }
    )
  );
}

export function calculateReconciliationSummary(input: {
  event: FundraisingEvent;
  sales: Sale[];
  expenses: Expense[];
  claims: Claim[];
  bankDeposits: BankDeposit[];
  cashCount?: CashCount;
}): ReconciliationSummary {
  const sales = calculateSalesTotals(input.sales);
  const paidClaims = input.claims.filter((claim) => claim.status === "Paid");
  const expenses = calculateExpenseTotals(input.expenses, paidClaims);
  const claims = calculateClaimsTotals(input.claims);
  const deposits = calculateBankDepositsTotals(input.bankDeposits);
  const actualCash = calculateCashCountTotal(input.cashCount);

  // Cash expected closing:
  // opening petty cash + cash sales/donations - cash expenses - cash removed before counting.
  // Opening petty cash is part of the physical count and the expected cash balance, but not fundraising income.
  const expectedCash =
    input.event.openingPettyCash +
    sales.cashSales +
    sales.donations -
    expenses.cashExpenses -
    deposits.cashDeposited -
    input.event.cashRemovedBeforeCount;

  // QR expected closing:
  // opening QR balance + QR receipts - QR expenses - QR amounts settled or transferred to bank.
  const expectedQr =
    input.event.openingQrBalance + sales.qrSales - expenses.qrExpenses - deposits.qrSettled - input.event.qrTransferredToBank;

  // Bank expected closing:
  // opening bank + bank/other receipts + cash deposits + QR settlements/transfers - bank expenses - bank transfers out.
  // Deposits and settlements are transfers, not income, so they move balances without increasing gross collections.
  const paidClaimsByBank = paidClaims
    .filter((claim) => claim.paymentMethod === "Bank")
    .reduce((sum, claim) => sum + claim.amount, 0);
  const expectedBank =
    input.event.openingBankBalance +
    sales.otherPayments +
    deposits.cashDeposited +
    deposits.qrSettled +
    input.event.qrTransferredToBank -
    expenses.bankExpenses -
    paidClaimsByBank -
    input.event.bankTransfersOut;

  const cash = makeColumn({
    openingBalance: input.event.openingPettyCash,
    received: sales.cashSales + sales.donations,
    expensesPaid: expenses.cashExpenses,
    expectedClosingBalance: expectedCash,
    actualClosingBalance: actualCash,
    bankedOrTransferred: deposits.cashDeposited + input.event.cashRemovedBeforeCount,
    unpaidApprovedClaims: claims.unpaidApprovedClaims,
    channel: "cash"
  });

  const qr = makeColumn({
    openingBalance: input.event.openingQrBalance,
    received: sales.qrSales,
    expensesPaid: expenses.qrExpenses,
    expectedClosingBalance: expectedQr,
    actualClosingBalance: expectedQr,
    bankedOrTransferred: deposits.qrSettled + input.event.qrTransferredToBank,
    unpaidApprovedClaims: 0,
    channel: "QR or e-wallet"
  });

  const bank = makeColumn({
    openingBalance: input.event.openingBankBalance,
    received: sales.otherPayments + deposits.cashDeposited + deposits.qrSettled + input.event.qrTransferredToBank,
    expensesPaid: expenses.bankExpenses + paidClaimsByBank,
    expectedClosingBalance: expectedBank,
    actualClosingBalance: expectedBank,
    bankedOrTransferred: input.event.bankTransfersOut,
    unpaidApprovedClaims: claims.unpaidApprovedClaims,
    channel: "bank"
  });

  const total = makeColumn({
    openingBalance: cash.openingBalance + qr.openingBalance + bank.openingBalance,
    received: sales.grossCollections + deposits.cashDeposited + deposits.qrSettled + input.event.qrTransferredToBank,
    expensesPaid: cash.expensesPaid + qr.expensesPaid + bank.expensesPaid,
    expectedClosingBalance: cash.expectedClosingBalance + qr.expectedClosingBalance + bank.expectedClosingBalance,
    actualClosingBalance: cash.actualClosingBalance + qr.actualClosingBalance + bank.actualClosingBalance,
    bankedOrTransferred: cash.bankedOrTransferred + qr.bankedOrTransferred + bank.bankedOrTransferred,
    unpaidApprovedClaims: claims.unpaidApprovedClaims,
    channel: "total"
  });

  return { cash, qr, bank, total };
}

export function calculateNetEventSurplus(input: {
  sales: Sale[];
  expenses: Expense[];
  claims: Claim[];
}): number {
  const sales = calculateSalesTotals(input.sales);
  const expenses = calculateExpenseTotals(input.expenses, input.claims.filter((claim) => claim.status === "Paid"));

  // Net surplus is based on fundraising receipts minus paid/approved event costs.
  // Opening petty cash, deposits, QR settlements, and transfers are excluded because they are not income.
  return roundMoney(sales.grossCollections - expenses.approvedExpenses - expenses.reimbursedClaimExpenses);
}

function makeColumn(input: {
  openingBalance: number;
  received: number;
  expensesPaid: number;
  expectedClosingBalance: number;
  actualClosingBalance: number;
  bankedOrTransferred: number;
  unpaidApprovedClaims: number;
  channel: string;
}): ReconciliationColumn {
  const difference = roundMoney(input.actualClosingBalance - input.expectedClosingBalance);
  const status: ReconciliationStatus =
    difference === 0 ? "Reconciled" : difference > 0 ? "Overage" : "Shortage";
  const closingBalanceCarriedForward = roundMoney(input.actualClosingBalance - input.bankedOrTransferred);
  const netAvailableFunds = roundMoney(closingBalanceCarriedForward - input.unpaidApprovedClaims);

  return {
    openingBalance: roundMoney(input.openingBalance),
    received: roundMoney(input.received),
    expensesPaid: roundMoney(input.expensesPaid),
    expectedClosingBalance: roundMoney(input.expectedClosingBalance),
    actualClosingBalance: roundMoney(input.actualClosingBalance),
    difference,
    bankedOrTransferred: roundMoney(input.bankedOrTransferred),
    closingBalanceCarriedForward,
    unpaidApprovedClaims: roundMoney(input.unpaidApprovedClaims),
    netAvailableFunds,
    status,
    explanation:
      status === "Reconciled"
        ? `${input.channel} is reconciled.`
        : difference > 0
          ? `${input.channel} has an overage of ${Math.abs(difference).toFixed(2)}.`
          : `${input.channel} has a shortage of ${Math.abs(difference).toFixed(2)}.`
  };
}

function mapMoney<T extends object>(input: T): T {
  return Object.fromEntries(Object.entries(input).map(([key, value]) => [key, roundMoney(value)])) as T;
}

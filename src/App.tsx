import {
  Banknote,
  Building2,
  Camera,
  ChevronRight,
  Download,
  FileDown,
  FileImage,
  Moon,
  Plus,
  Printer,
  Receipt,
  Sun,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut
} from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { clearAllLocalData, db, deleteEventCascade, getStorageWarning, importBackup, loadEventBundle } from "./storage/db";
import {
  cashDenominations,
  calculateBankDepositTotal,
  calculateCashCountTotal,
  calculateClaimsTotals,
  calculateExpenseTotals,
  calculateNetEventSurplus,
  calculateReconciliationSummary,
  calculateSaleItemTotal,
  calculateSalesTotals,
  roundMoney
} from "./utils/calculations";
import { formatBytes, formatDate, formatRm, parseCurrencyInput } from "./utils/format";
import { createId, nowIso } from "./utils/ids";
import type {
  BankDeposit,
  CashCount,
  Claim,
  Expense,
  FundraisingEvent,
  PaymentMethod,
  ReceiptAttachment,
  RecordStatus,
  Sale
} from "./types/models";
import {
  createEventPdf,
  exportAppBackupJson,
  exportEventCsv,
  type EventExportBundle
} from "./services/exportService";
import {
  getCloudSyncReadiness,
  getSupabaseBackupStatus,
  pullSupabaseBackupToLocal,
  pushLocalBackupToSupabase
} from "./services/cloudSyncService";
import {
  deleteClaimWithReceipt,
  deleteExpenseWithReceipt,
  deleteReceiptAttachment,
  getReceiptAttachment,
  replaceReceiptAttachment,
  saveReceiptAttachment,
  validateReceiptFile
} from "./services/receiptService";

type Page =
  | "Dashboard"
  | "Event Details"
  | "Sales and Donations"
  | "Expenses"
  | "Physical Cash Count"
  | "Reconciliation"
  | "Profit Summary"
  | "Claims"
  | "Bank Deposits"
  | "Reports";

const pages: Page[] = [
  "Dashboard",
  "Event Details",
  "Sales and Donations",
  "Expenses",
  "Physical Cash Count",
  "Reconciliation",
  "Profit Summary",
  "Claims",
  "Bank Deposits",
  "Reports"
];

const paymentMethods: PaymentMethod[] = ["Petty cash", "Cash sales", "QR or e-wallet", "Bank", "Personal funds"];
const statuses: RecordStatus[] = ["Paid", "Outstanding", "Approved", "Rejected"];

interface EventBundle extends EventExportBundle {
  event: FundraisingEvent;
  cashCount: CashCount;
}

interface DashboardTotals {
  sales: ReturnType<typeof calculateSalesTotals>;
  expenses: ReturnType<typeof calculateExpenseTotals>;
  claims: ReturnType<typeof calculateClaimsTotals>;
  reconciliation: ReturnType<typeof calculateReconciliationSummary>;
  surplus: number;
  cashCounted: number;
}

export default function App() {
  const [events, setEvents] = useState<FundraisingEvent[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string>("");
  const [bundle, setBundle] = useState<EventBundle | null>(null);
  const [page, setPage] = useState<Page>("Dashboard");
  const [darkMode, setDarkMode] = useState(false);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [showLaunchAd, setShowLaunchAd] = useState(true);
  const [booted, setBooted] = useState(false);

  useEffect(() => {
    void boot();
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setShowLaunchAd(false), 5000);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = darkMode ? "dark" : "light";
  }, [darkMode]);

  useEffect(() => {
    if (selectedEventId) void loadSelectedEvent(selectedEventId);
  }, [selectedEventId]);

  async function boot() {
    const allEvents = await db.events.orderBy("eventDate").reverse().toArray();
    setEvents(allEvents);
    setSelectedEventId(allEvents[0]?.id || "");
    if (allEvents.length === 0) setBundle(null);
    setStorageWarning(await getStorageWarning());
    setBooted(true);
  }

  async function refreshEvents() {
    const allEvents = await db.events.orderBy("eventDate").reverse().toArray();
    setEvents(allEvents);
  }

  async function loadSelectedEvent(eventId: string) {
    const loaded = await loadEventBundle(eventId);
    if (!loaded.event) return;
    const cashCount =
      loaded.cashCount ||
      ({
        id: createId("cashcount"),
        eventId,
        createdAt: nowIso(),
        updatedAt: nowIso(),
        lines: cashDenominations.map((denomination) => ({
          denomination: denomination.value,
          label: denomination.label,
          quantity: 0,
          manualAmount: denomination.value === "manual" ? 0 : undefined
        }))
      } satisfies CashCount);
    if (!loaded.cashCount) await db.cashCounts.put(cashCount);
    setBundle({
      event: loaded.event,
      sales: loaded.sales,
      expenses: loaded.expenses,
      cashCount,
      claims: loaded.claims,
      bankDeposits: loaded.bankDeposits
    });
  }

  async function createEvent() {
    const timestamp = nowIso();
    const event: FundraisingEvent = {
      id: createId("event"),
      createdAt: timestamp,
      updatedAt: timestamp,
      eventDate: new Date().toISOString().slice(0, 10),
      venue: "New parish venue",
      activity: "Fundraising activity",
      preparedBy: "",
      checkedBy: "",
      openingPettyCash: 0,
      openingQrBalance: 0,
      openingBankBalance: 0,
      notes: "",
      cashRemovedBeforeCount: 0,
      qrTransferredToBank: 0,
      bankTransfersOut: 0
    };
    await db.events.add(event);
    await refreshEvents();
    setSelectedEventId(event.id);
    setPage("Event Details");
  }

  async function updateEvent(patch: Partial<FundraisingEvent>) {
    if (!bundle) return;
    const event = { ...bundle.event, ...patch, updatedAt: nowIso() };
    await db.events.put(event);
    setBundle({ ...bundle, event });
    await refreshEvents();
  }

  async function deleteSelectedEvent() {
    if (!bundle) return;
    const confirmed = window.confirm(`Delete "${bundle.event.activity}" and all related records, including receipts?`);
    if (!confirmed) return;
    await deleteEventCascade(bundle.event.id);
    await boot();
  }

  async function resetAllData() {
    const response = window.prompt(
      "This will permanently delete all local events, sales, expenses, claims, bank deposits, receipt images, and audit logs from this browser only. Type RESET to confirm."
    );
    if (response !== "RESET") return;

    await clearAllLocalData();
    setEvents([]);
    setSelectedEventId("");
    setBundle(null);
    setPage("Dashboard");
    setStorageWarning(await getStorageWarning());
    window.alert("All local accounting data has been reset. Supabase cloud data was not changed.");
  }

  const totals = useMemo(() => {
    if (!bundle) return null;
    return {
      sales: calculateSalesTotals(bundle.sales),
      expenses: calculateExpenseTotals(bundle.expenses, bundle.claims.filter((claim) => claim.status === "Paid")),
      claims: calculateClaimsTotals(bundle.claims),
      reconciliation: calculateReconciliationSummary(bundle),
      surplus: calculateNetEventSurplus(bundle),
      cashCounted: calculateCashCountTotal(bundle.cashCount)
    };
  }, [bundle]);

  if (showLaunchAd) {
    return <LaunchAd />;
  }

  if (booted && events.length === 0) {
    return (
      <div className="app-shell">
        <header className="topbar">
          <div>
            <p className="eyebrow">Local-first accounting</p>
            <h1>Church Fundraising Reconciliation by Rayner Abang Yanna</h1>
          </div>
          <button className="icon-button" onClick={() => setDarkMode((value) => !value)} title="Toggle light or dark mode">
            {darkMode ? <Sun size={20} /> : <Moon size={20} />}
          </button>
        </header>
        <main className="empty-state">
          <section>
            <p className="eyebrow">Clean local data</p>
            <h2>No fundraising events yet</h2>
            <p>All local accounting data is clear in this browser. Create a new event to start fresh.</p>
            <button onClick={createEvent} className="primary-button">
              <Plus size={18} /> Create first event
            </button>
          </section>
        </main>
      </div>
    );
  }

  if (!bundle || !totals) {
    return <div className="loading">Loading local church fundraising records...</div>;
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">Local-first accounting</p>
          <h1>Church Fundraising Reconciliation by Rayner Abang Yanna</h1>
        </div>
        <button className="icon-button" onClick={() => setDarkMode((value) => !value)} title="Toggle light or dark mode">
          {darkMode ? <Sun size={20} /> : <Moon size={20} />}
        </button>
      </header>

      {storageWarning ? <div className="warning-banner">{storageWarning}</div> : null}

      <main className="layout">
        <aside className="sidebar">
          <label className="field-label" htmlFor="event-picker">
            Open previous event
          </label>
          <select id="event-picker" value={selectedEventId} onChange={(event) => setSelectedEventId(event.target.value)}>
            {events.map((event) => (
              <option value={event.id} key={event.id}>
                {formatDate(event.eventDate)} - {event.venue}
              </option>
            ))}
          </select>
          <button onClick={createEvent} className="primary-button">
            <Plus size={18} /> New event
          </button>
          <nav className="nav-list">
            {pages.map((item) => (
              <button key={item} className={page === item ? "active" : ""} onClick={() => setPage(item)}>
                <ChevronRight size={16} /> {item}
              </button>
            ))}
          </nav>
        </aside>

        <section className="content">
          {page === "Dashboard" && (
            <Dashboard
              bundle={bundle}
              totals={totals}
              onCreateEvent={createEvent}
              onDeleteEvent={deleteSelectedEvent}
              onOpenReports={() => setPage("Reports")}
            />
          )}
          {page === "Event Details" && <EventDetails event={bundle.event} onChange={updateEvent} />}
          {page === "Sales and Donations" && <SalesPage bundle={bundle} setBundle={setBundle} />}
          {page === "Expenses" && <ExpensesPage bundle={bundle} setBundle={setBundle} />}
          {page === "Physical Cash Count" && <CashCountPage bundle={bundle} setBundle={setBundle} />}
          {page === "Reconciliation" && <ReconciliationPage bundle={bundle} />}
          {page === "Profit Summary" && <ProfitSummaryPage bundle={bundle} />}
          {page === "Claims" && <ClaimsPage bundle={bundle} setBundle={setBundle} />}
          {page === "Bank Deposits" && <BankDepositsPage bundle={bundle} setBundle={setBundle} />}
          {page === "Reports" && <ReportsPage bundle={bundle} onResetAllData={resetAllData} />}
        </section>
      </main>
    </div>
  );
}

function LaunchAd() {
  return (
    <div className="launch-ad">
      <div className="launch-ad-panel">
        <p className="eyebrow">Software notice</p>
        <h1>Church Fundraising Reconciliation</h1>
        <p className="launch-ad-copy">
          Simple software for everyday usage. For custom software needs, please contact Rayner Nelson Chong :
          01133281022 or 01176333002 via whatsapp. Fees and charges applied
        </p>
        <div className="launch-progress" aria-label="App starting in 5 seconds">
          <span />
        </div>
      </div>
    </div>
  );
}

function Dashboard({
  bundle,
  totals,
  onCreateEvent,
  onDeleteEvent,
  onOpenReports
}: {
  bundle: EventBundle;
  totals: DashboardTotals;
  onCreateEvent: () => void;
  onDeleteEvent: () => void;
  onOpenReports: () => void;
}) {
  const bankBalance = totals.reconciliation.bank.closingBalanceCarriedForward;
  const physicalCashBalance = totals.reconciliation.cash.closingBalanceCarriedForward;
  return (
    <section>
      <div className="section-heading">
        <div>
          <p className="eyebrow">{formatDate(bundle.event.eventDate)}</p>
          <h2>{bundle.event.venue}</h2>
        </div>
        <div className="button-row">
          <button onClick={onCreateEvent}>
            <Plus size={18} /> New
          </button>
          <button onClick={onOpenReports}>
            <FileDown size={18} /> Export
          </button>
          <button className="danger" onClick={onDeleteEvent}>
            <Trash2 size={18} /> Delete
          </button>
        </div>
      </div>
      <div className="summary-grid">
        <Metric label="Total gross collections" value={formatRm(totals.sales.grossCollections)} />
        <Metric label="Total cash collected" value={formatRm(totals.sales.cashSales + totals.sales.donations)} />
        <Metric label="Total QR collected" value={formatRm(totals.sales.qrSales)} />
        <Metric label="Total donations" value={formatRm(totals.sales.donations)} />
        <Metric label="Total expenses" value={formatRm(totals.expenses.totalExpenses)} />
        <Metric label="Outstanding claims" value={formatRm(totals.claims.unpaidApprovedClaims)} tone="orange" />
        <Metric label="Net fundraising surplus" value={formatRm(totals.surplus)} tone="green" />
        <Metric label="Current physical cash balance" value={formatRm(physicalCashBalance)} />
        <Metric label="Current bank balance" value={formatRm(bankBalance)} />
      </div>
      <div className="info-card">
        <Banknote size={20} />
        <p>
          Opening petty cash is included in expected closing cash and in the physical cash count. It is not fundraising
          income and is excluded from income and surplus calculations.
        </p>
      </div>
    </section>
  );
}

function EventDetails({ event, onChange }: { event: FundraisingEvent; onChange: (patch: Partial<FundraisingEvent>) => void }) {
  return (
    <section>
      <SectionTitle title="Event Details" subtitle="Basic event information and opening balances." />
      <div className="form-grid">
        <Input label="Event date" type="date" value={event.eventDate} required onChange={(value) => onChange({ eventDate: value })} />
        <Input label="Venue or parish" value={event.venue} required onChange={(value) => onChange({ venue: value })} />
        <Input label="Fundraising activity" value={event.activity} onChange={(value) => onChange({ activity: value })} />
        <Input label="Prepared by" value={event.preparedBy} onChange={(value) => onChange({ preparedBy: value })} />
        <Input label="Checked by" value={event.checkedBy} onChange={(value) => onChange({ checkedBy: value })} />
        <MoneyInput label="Opening petty cash" value={event.openingPettyCash} onChange={(value) => onChange({ openingPettyCash: value })} />
        <MoneyInput label="Opening QR balance" value={event.openingQrBalance} onChange={(value) => onChange({ openingQrBalance: value })} />
        <MoneyInput label="Opening bank balance" value={event.openingBankBalance} onChange={(value) => onChange({ openingBankBalance: value })} />
        <MoneyInput label="Cash already banked or removed before counting" value={event.cashRemovedBeforeCount} onChange={(value) => onChange({ cashRemovedBeforeCount: value })} />
        <MoneyInput label="QR transferred to bank" value={event.qrTransferredToBank} onChange={(value) => onChange({ qrTransferredToBank: value })} />
        <MoneyInput label="Bank transfers out" value={event.bankTransfersOut} onChange={(value) => onChange({ bankTransfersOut: value })} />
        <label className="full-span">
          <span className="field-label">Notes</span>
          <textarea value={event.notes} onChange={(change) => onChange({ notes: change.target.value })} />
        </label>
      </div>
    </section>
  );
}

function SalesPage({ bundle, setBundle }: { bundle: EventBundle; setBundle: (bundle: EventBundle) => void }) {
  async function save(sale: Sale) {
    const updated = { ...sale, updatedAt: nowIso() };
    await db.sales.put(updated);
    setBundle({ ...bundle, sales: bundle.sales.map((item) => (item.id === sale.id ? updated : item)) });
  }

  async function addRow() {
    const timestamp = nowIso();
    const sale: Sale = {
      id: createId("sale"),
      eventId: bundle.event.id,
      createdAt: timestamp,
      updatedAt: timestamp,
      source: "",
      quantity: 1,
      unitPrice: 0,
      manualItemTotal: 0,
      cashAmount: 0,
      qrAmount: 0,
      otherAmount: 0,
      donationAmount: 0,
      remarks: ""
    };
    await db.sales.add(sale);
    setBundle({ ...bundle, sales: [...bundle.sales, sale] });
  }

  async function removeRow(id: string) {
    if (!window.confirm("Remove this sales or donation row?")) return;
    await db.sales.delete(id);
    setBundle({ ...bundle, sales: bundle.sales.filter((sale) => sale.id !== id) });
  }

  const totals = calculateSalesTotals(bundle.sales);
  return (
    <section>
      <SectionTitle title="Sales and Donations" subtitle="Record cash, QR, other payments, and donation amounts." action={<button onClick={addRow}><Plus size={18} /> Add row</button>} />
      <div className="stack-table">
        {bundle.sales.map((sale) => (
          <article className="record-card" key={sale.id}>
            <Input label="Item or income source" value={sale.source} onChange={(value) => save({ ...sale, source: value })} />
            <div className="mini-grid">
              <NumberInput label="Quantity sold" value={sale.quantity} min={sale.isRefund ? undefined : 0} onChange={(value) => save({ ...sale, quantity: value })} />
              <MoneyInput label="Unit price" value={sale.unitPrice} onChange={(value) => save({ ...sale, unitPrice: value })} />
              <MoneyInput label="Manual item total" value={sale.manualItemTotal || 0} onChange={(value) => save({ ...sale, manualItemTotal: value })} />
              <MoneyInput label="Cash amount" value={sale.cashAmount} onChange={(value) => save({ ...sale, cashAmount: value })} />
              <MoneyInput label="QR amount" value={sale.qrAmount} onChange={(value) => save({ ...sale, qrAmount: value })} />
              <MoneyInput label="Other payment amount" value={sale.otherAmount} onChange={(value) => save({ ...sale, otherAmount: value })} />
              <MoneyInput label="Donation amount" value={sale.donationAmount} onChange={(value) => save({ ...sale, donationAmount: value })} />
            </div>
            <Input label="Remarks" value={sale.remarks} onChange={(value) => save({ ...sale, remarks: value })} />
            <div className="record-footer">
              <strong>Item total: {formatRm(calculateSaleItemTotal(sale))}</strong>
              <button className="danger icon-button" onClick={() => removeRow(sale.id)} title="Remove row">
                <Trash2 size={18} />
              </button>
            </div>
          </article>
        ))}
      </div>
      <div className="summary-grid">
        <Metric label="Total cash sales" value={formatRm(totals.cashSales)} />
        <Metric label="Total QR sales" value={formatRm(totals.qrSales)} />
        <Metric label="Total donations" value={formatRm(totals.donations)} />
        <Metric label="Total other payments" value={formatRm(totals.otherPayments)} />
        <Metric label="Gross collections" value={formatRm(totals.grossCollections)} tone="green" />
      </div>
    </section>
  );
}

function ExpensesPage({ bundle, setBundle }: { bundle: EventBundle; setBundle: (bundle: EventBundle) => void }) {
  async function save(expense: Expense) {
    const updated = { ...expense, updatedAt: nowIso() };
    await db.expenses.put(updated);
    setBundle({ ...bundle, expenses: bundle.expenses.map((item) => (item.id === expense.id ? updated : item)) });
  }

  async function addRow() {
    const timestamp = nowIso();
    const expense: Expense = {
      id: createId("expense"),
      eventId: bundle.event.id,
      createdAt: timestamp,
      updatedAt: timestamp,
      date: bundle.event.eventDate,
      payee: "",
      description: "",
      paymentMethod: "Petty cash",
      receiptNumber: "",
      amount: 0,
      approvedBy: "",
      status: "Paid",
      receiptAttached: false
    };
    await db.expenses.add(expense);
    setBundle({ ...bundle, expenses: [...bundle.expenses, expense] });
  }

  async function removeRow(expense: Expense) {
    if (!window.confirm("Delete this expense and its stored receipt image?")) return;
    await deleteExpenseWithReceipt(expense.id);
    setBundle({ ...bundle, expenses: bundle.expenses.filter((item) => item.id !== expense.id) });
  }

  const totals = calculateExpenseTotals(bundle.expenses, bundle.claims.filter((claim) => claim.status === "Paid"));
  return (
    <section>
      <SectionTitle title="Expenses" subtitle="Personal-fund expenses become claims and do not reduce cash, QR, or bank balances until reimbursed." action={<button onClick={addRow}><Plus size={18} /> Add expense</button>} />
      <div className="stack-table">
        {bundle.expenses.map((expense) => (
          <article className="record-card" key={expense.id}>
            <div className="record-title">
              <strong>{expense.description || "Expense description required"}</strong>
              {expense.receiptAttachmentId ? <ReceiptIcon attachmentId={expense.receiptAttachmentId} /> : <span className="missing">No receipt</span>}
            </div>
            <div className="mini-grid">
              <Input label="Date" type="date" value={expense.date} onChange={(value) => save({ ...expense, date: value })} />
              <Input label="Payee or supplier" value={expense.payee} onChange={(value) => save({ ...expense, payee: value })} />
              <Input label="Description" value={expense.description} required onChange={(value) => save({ ...expense, description: value })} />
              <Select label="Payment method" value={expense.paymentMethod} options={paymentMethods} onChange={(value) => save({ ...expense, paymentMethod: value as PaymentMethod })} />
              <Input label="Receipt number" value={expense.receiptNumber} onChange={(value) => save({ ...expense, receiptNumber: value })} />
              <MoneyInput label="Amount" value={expense.amount} onChange={(value) => save({ ...expense, amount: value })} />
              <Input label="Approved by" value={expense.approvedBy} onChange={(value) => save({ ...expense, approvedBy: value })} />
              <Select label="Status" value={expense.status} options={statuses} onChange={(value) => save({ ...expense, status: value as RecordStatus })} />
            </div>
            <ReceiptAttachmentControl
              owner={{ expenseId: expense.id }}
              attachmentId={expense.receiptAttachmentId}
              onSaved={(attachment) => save({ ...expense, receiptAttached: true, receiptAttachmentId: attachment.id })}
              onRemoved={() => save({ ...expense, receiptAttached: false, receiptAttachmentId: undefined })}
            />
            <div className="record-footer">
              <span>{expense.paymentMethod === "Personal funds" ? "Outstanding claim liability" : "Paid from event funds"}</span>
              <button className="danger icon-button" onClick={() => removeRow(expense)} title="Delete expense">
                <Trash2 size={18} />
              </button>
            </div>
          </article>
        ))}
      </div>
      <div className="summary-grid">
        <Metric label="Total expenses" value={formatRm(totals.totalExpenses)} />
        <Metric label="Cash expenses" value={formatRm(totals.cashExpenses)} />
        <Metric label="QR expenses" value={formatRm(totals.qrExpenses)} />
        <Metric label="Bank expenses" value={formatRm(totals.bankExpenses)} />
        <Metric label="Personal funds" value={formatRm(totals.personalFundExpenses)} tone="orange" />
      </div>
    </section>
  );
}

function CashCountPage({ bundle, setBundle }: { bundle: EventBundle; setBundle: (bundle: EventBundle) => void }) {
  async function save(cashCount: CashCount) {
    const updated = { ...cashCount, updatedAt: nowIso() };
    await db.cashCounts.put(updated);
    setBundle({ ...bundle, cashCount: updated });
  }

  return (
    <section>
      <SectionTitle title="Section D: Physical Cash Count" subtitle="Count all physical cash currently held. Do not deduct the opening petty-cash float in this section." />
      <div className="info-card">
        <Banknote size={20} />
        <p>Count all physical cash currently held. Do not deduct the opening petty-cash float in this section.</p>
      </div>
      <div className="denomination-list">
        {bundle.cashCount.lines.map((line, index) => {
          const amount = line.denomination === "manual" ? line.manualAmount || 0 : line.denomination * line.quantity;
          return (
            <article className="denomination-row" key={line.label}>
              <span>{line.label}</span>
              {line.denomination === "manual" ? (
                <MoneyInput
                  label="Manual amount"
                  value={line.manualAmount || 0}
                  onChange={(value) => {
                    const lines = [...bundle.cashCount.lines];
                    lines[index] = { ...line, manualAmount: value };
                    save({ ...bundle.cashCount, lines });
                  }}
                />
              ) : (
                <NumberInput
                  label="Quantity"
                  value={line.quantity}
                  min={0}
                  onChange={(value) => {
                    const lines = [...bundle.cashCount.lines];
                    lines[index] = { ...line, quantity: value };
                    save({ ...bundle.cashCount, lines });
                  }}
                />
              )}
              <strong>{formatRm(amount)}</strong>
            </article>
          );
        })}
      </div>
      <Metric label="Total Physical Cash Counted" value={formatRm(calculateCashCountTotal(bundle.cashCount))} tone="green" />
    </section>
  );
}

function ReconciliationPage({ bundle }: { bundle: EventBundle }) {
  const reconciliation = calculateReconciliationSummary(bundle);
  const rows = [
    ["A. Opening balance", "openingBalance"],
    ["B. Sales and donations received", "received"],
    ["C. Less expenses paid", "expensesPaid"],
    ["D. Expected closing balance", "expectedClosingBalance"],
    ["E. Actual closing balance", "actualClosingBalance"],
    ["F. Difference, shortage or overage", "difference"],
    ["G. Cash banked or transferred", "bankedOrTransferred"],
    ["H. Closing balance carried forward", "closingBalanceCarriedForward"],
    ["I. Unpaid approved claims", "unpaidApprovedClaims"],
    ["J. Net available fundraising funds", "netAvailableFunds"]
  ] as const;

  return (
    <section>
      <SectionTitle title="Section E: Reconciliation Summary" subtitle="Positive differences are overages. Negative differences are shortages. Zero is reconciled." />
      <div className="recon-table">
        <div className="recon-head">Row</div>
        <div className="recon-head">Cash</div>
        <div className="recon-head">QR or e-wallet</div>
        <div className="recon-head">Other or bank</div>
        <div className="recon-head">Total</div>
        {rows.map(([label, key]) => (
          <div className="recon-row" key={label}>
            <strong>{label}</strong>
            <span>{formatRm(reconciliation.cash[key])}</span>
            <span>{formatRm(reconciliation.qr[key])}</span>
            <span>{formatRm(reconciliation.bank[key])}</span>
            <span>{formatRm(reconciliation.total[key])}</span>
          </div>
        ))}
      </div>
      <div className="status-grid">
        {(["cash", "qr", "bank"] as const).map((key) => (
          <div className={`status-card ${reconciliation[key].status.toLowerCase()}`} key={key}>
            <strong>{key.toUpperCase()}: {reconciliation[key].status}</strong>
            <p>{reconciliation[key].explanation}</p>
          </div>
        ))}
      </div>
      <div className="info-card">
        <Receipt size={20} />
        <p>
          Example: RM200.00 opening petty cash + RM1,975.00 recorded cash sales and donations - RM128.40 cash
          expenses = RM2,046.60 expected cash. If actual cash counted is RM2,115.00, the difference is RM68.40
          overage.
        </p>
      </div>
    </section>
  );
}

function ProfitSummaryPage({ bundle }: { bundle: EventBundle }) {
  const sales = calculateSalesTotals(bundle.sales);
  const claims = calculateClaimsTotals(bundle.claims);
  const surplus = calculateNetEventSurplus(bundle);
  return (
    <section>
      <SectionTitle title="Event Profit Summary" subtitle="Transfers, deposits, QR settlements, opening petty cash, and returned floats are excluded from income." />
      <div className="summary-grid">
        <Metric label="Gross receipts" value={formatRm(sales.grossCollections)} />
        <Metric label="Direct event expenses and approved expenses" value={formatRm(calculateExpenseTotals(bundle.expenses).approvedExpenses)} />
        <Metric label="Reimbursed claims" value={formatRm(calculateExpenseTotals([], bundle.claims.filter((claim) => claim.status === "Paid")).reimbursedClaimExpenses)} />
        <Metric label="Net event surplus" value={formatRm(surplus)} tone="green" />
        <Metric label="Unpaid approved claims" value={formatRm(claims.unpaidApprovedClaims)} tone="orange" />
      </div>
    </section>
  );
}

function ClaimsPage({ bundle, setBundle }: { bundle: EventBundle; setBundle: (bundle: EventBundle) => void }) {
  async function save(claim: Claim) {
    if (claim.status === "Paid" && !claim.datePaid) {
      window.alert("Claims marked paid require a payment date.");
      return;
    }
    const updated = { ...claim, updatedAt: nowIso() };
    await db.claims.put(updated);
    setBundle({ ...bundle, claims: bundle.claims.map((item) => (item.id === claim.id ? updated : item)) });
  }

  async function addRow() {
    const timestamp = nowIso();
    const claim: Claim = {
      id: createId("claim"),
      claimNumber: `CLM-${new Date().getFullYear()}-${String(bundle.claims.length + 1).padStart(3, "0")}`,
      eventId: bundle.event.id,
      createdAt: timestamp,
      updatedAt: timestamp,
      dateSubmitted: bundle.event.eventDate,
      claimant: "",
      description: "",
      amount: 0,
      receiptAttached: false,
      approvedBy: "",
      status: "Outstanding",
      paymentMethod: "Personal funds"
    };
    await db.claims.add(claim);
    setBundle({ ...bundle, claims: [...bundle.claims, claim] });
  }

  async function removeRow(claim: Claim) {
    if (!window.confirm("Delete this claim and its stored receipt image?")) return;
    await deleteClaimWithReceipt(claim.id);
    setBundle({ ...bundle, claims: bundle.claims.filter((item) => item.id !== claim.id) });
  }

  const totals = calculateClaimsTotals(bundle.claims);
  return (
    <section>
      <SectionTitle title="Claims Register" subtitle="Approved unpaid claims are shown separately as liabilities." action={<button onClick={addRow}><Plus size={18} /> Add claim</button>} />
      <div className="summary-grid">
        <Metric label="Total outstanding claims" value={formatRm(totals.totalOutstanding)} />
        <Metric label="Total approved claims" value={formatRm(totals.totalApproved)} />
        <Metric label="Total paid claims" value={formatRm(totals.totalPaid)} />
      </div>
      <div className="stack-table">
        {bundle.claims.map((claim) => (
          <article className="record-card" key={claim.id}>
            <div className="record-title">
              <strong>{claim.claimNumber}</strong>
              {claim.receiptAttachmentId ? <ReceiptIcon attachmentId={claim.receiptAttachmentId} /> : <span className="missing">No receipt</span>}
            </div>
            <div className="mini-grid">
              <Input label="Date submitted" type="date" value={claim.dateSubmitted} onChange={(value) => save({ ...claim, dateSubmitted: value })} />
              <Input label="Claimant" value={claim.claimant} onChange={(value) => save({ ...claim, claimant: value })} />
              <Input label="Description" value={claim.description} onChange={(value) => save({ ...claim, description: value })} />
              <MoneyInput label="Amount" value={claim.amount} onChange={(value) => save({ ...claim, amount: value })} />
              <Input label="Approved by" value={claim.approvedBy} onChange={(value) => save({ ...claim, approvedBy: value })} />
              <Select label="Status" value={claim.status} options={statuses} onChange={(value) => save({ ...claim, status: value as RecordStatus })} />
              <Input label="Date paid" type="date" value={claim.datePaid || ""} onChange={(value) => save({ ...claim, datePaid: value })} />
              <Select label="Payment method" value={claim.paymentMethod || "Bank"} options={paymentMethods} onChange={(value) => save({ ...claim, paymentMethod: value as PaymentMethod })} />
              <Input label="Payment reference" value={claim.paymentReference || ""} onChange={(value) => save({ ...claim, paymentReference: value })} />
            </div>
            <ReceiptAttachmentControl
              owner={{ claimId: claim.id }}
              attachmentId={claim.receiptAttachmentId}
              onSaved={(attachment) => save({ ...claim, receiptAttached: true, receiptAttachmentId: attachment.id })}
              onRemoved={() => save({ ...claim, receiptAttached: false, receiptAttachmentId: undefined })}
            />
            <div className="record-footer">
              <span>{claim.status === "Paid" ? "Paid claim reduces the selected payment balance." : "Unpaid claim remains a liability."}</span>
              <button className="danger icon-button" onClick={() => removeRow(claim)} title="Delete claim">
                <Trash2 size={18} />
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function BankDepositsPage({ bundle, setBundle }: { bundle: EventBundle; setBundle: (bundle: EventBundle) => void }) {
  async function save(deposit: BankDeposit) {
    if (!deposit.bankInSlipReference) {
      window.alert("Bank deposits require a bank-in slip reference number.");
    }
    const updated = { ...deposit, updatedAt: nowIso() };
    await db.bankDeposits.put(updated);
    setBundle({ ...bundle, bankDeposits: bundle.bankDeposits.map((item) => (item.id === deposit.id ? updated : item)) });
  }

  async function addRow() {
    const timestamp = nowIso();
    const deposit: BankDeposit = {
      id: createId("deposit"),
      eventId: bundle.event.id,
      createdAt: timestamp,
      updatedAt: timestamp,
      date: bundle.event.eventDate,
      depositMethod: "Cash bank-in",
      cashDeposited: 0,
      qrSettled: 0,
      bankOrAccount: "",
      bankInSlipReference: "",
      depositedBy: "",
      verifiedBy: ""
    };
    await db.bankDeposits.add(deposit);
    setBundle({ ...bundle, bankDeposits: [...bundle.bankDeposits, deposit] });
  }

  async function removeRow(id: string) {
    if (!window.confirm("Delete this bank deposit record?")) return;
    await db.bankDeposits.delete(id);
    setBundle({ ...bundle, bankDeposits: bundle.bankDeposits.filter((deposit) => deposit.id !== id) });
  }

  return (
    <section>
      <SectionTitle title="Bank Deposit Register" subtitle="A bank deposit is a transfer, not income. It reduces physical cash and increases bank balance." action={<button onClick={addRow}><Plus size={18} /> Add deposit</button>} />
      <div className="stack-table">
        {bundle.bankDeposits.map((deposit) => (
          <article className="record-card" key={deposit.id}>
            <div className="mini-grid">
              <Input label="Date" type="date" value={deposit.date} onChange={(value) => save({ ...deposit, date: value })} />
              <Input label="Deposit method" value={deposit.depositMethod} onChange={(value) => save({ ...deposit, depositMethod: value })} />
              <MoneyInput label="Cash deposited" value={deposit.cashDeposited} onChange={(value) => save({ ...deposit, cashDeposited: value })} />
              <MoneyInput label="QR settled" value={deposit.qrSettled} onChange={(value) => save({ ...deposit, qrSettled: value })} />
              <Input label="Bank or account" value={deposit.bankOrAccount} onChange={(value) => save({ ...deposit, bankOrAccount: value })} />
              <Input label="Bank-in slip reference" required value={deposit.bankInSlipReference} onChange={(value) => save({ ...deposit, bankInSlipReference: value })} />
              <Input label="Deposited by" value={deposit.depositedBy} onChange={(value) => save({ ...deposit, depositedBy: value })} />
              <Input label="Verified by" value={deposit.verifiedBy} onChange={(value) => save({ ...deposit, verifiedBy: value })} />
            </div>
            <div className="record-footer">
              <strong>Total deposited: {formatRm(calculateBankDepositTotal(deposit))}</strong>
              <button className="danger icon-button" onClick={() => removeRow(deposit.id)} title="Delete deposit">
                <Trash2 size={18} />
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function ReportsPage({ bundle, onResetAllData }: { bundle: EventBundle; onResetAllData: () => Promise<void> }) {
  const [cloudMessage, setCloudMessage] = useState(getCloudSyncReadiness().message);
  const [cloudBusy, setCloudBusy] = useState(false);

  useEffect(() => {
    void refreshCloudStatus();
  }, []);

  async function downloadCsv() {
    downloadBlob(new Blob([exportEventCsv(bundle)], { type: "text/csv;charset=utf-8" }), "church-fundraising-report.csv");
  }

  async function downloadPdf() {
    downloadBlob(await createEventPdf(bundle), "church-fundraising-report.pdf");
  }

  async function downloadBackup() {
    downloadBlob(new Blob([await exportAppBackupJson()], { type: "application/json" }), "church-fundraising-backup.json");
  }

  async function restoreBackup(file: File) {
    const text = await file.text();
    await importBackup(JSON.parse(text));
    window.alert("Backup restored. Reload the app to refresh the event list.");
  }

  async function refreshCloudStatus() {
    try {
      const result = await getSupabaseBackupStatus();
      setCloudMessage(result.updatedAt ? `${result.message} Last update: ${new Date(result.updatedAt).toLocaleString()}` : result.message);
    } catch (error) {
      setCloudMessage(error instanceof Error ? error.message : "Unable to check Supabase status.");
    }
  }

  async function uploadToSupabase() {
    const confirmed = window.confirm("Upload this browser's local records and receipts to Supabase?");
    if (!confirmed) return;
    setCloudBusy(true);
    try {
      const result = await pushLocalBackupToSupabase();
      setCloudMessage(result.updatedAt ? `${result.message} ${new Date(result.updatedAt).toLocaleString()}` : result.message);
    } catch (error) {
      setCloudMessage(error instanceof Error ? error.message : "Unable to upload to Supabase.");
    } finally {
      setCloudBusy(false);
    }
  }

  async function restoreFromSupabase() {
    const confirmed = window.confirm("Replace this browser's local records with the Supabase cloud backup?");
    if (!confirmed) return;
    setCloudBusy(true);
    try {
      const result = await pullSupabaseBackupToLocal();
      setCloudMessage(result.updatedAt ? `${result.message} ${new Date(result.updatedAt).toLocaleString()}` : result.message);
      window.alert("Supabase records restored. Reload the app to refresh the event list.");
    } catch (error) {
      setCloudMessage(error instanceof Error ? error.message : "Unable to restore from Supabase.");
    } finally {
      setCloudBusy(false);
    }
  }

  return (
    <section>
      <SectionTitle title="Reports" subtitle="Export PDF, CSV, printable A4, or a full backup that includes receipt images." />
      <div className="report-actions">
        <button onClick={downloadPdf}><FileDown size={18} /> PDF report</button>
        <button onClick={downloadCsv}><Download size={18} /> CSV export</button>
        <button onClick={() => window.print()}><Printer size={18} /> Printable A4</button>
        <button onClick={downloadBackup}><Download size={18} /> Backup with receipts</button>
        <label className="file-button">
          <Upload size={18} /> Restore backup
          <input type="file" accept="application/json" onChange={(event) => event.target.files?.[0] && restoreBackup(event.target.files[0])} />
        </label>
      </div>
      <div className="cloud-sync-card">
        <div>
          <h3>Supabase Cloud Sync</h3>
          <p>{cloudMessage}</p>
        </div>
        <div className="button-row">
          <button onClick={refreshCloudStatus} disabled={cloudBusy}>Check status</button>
          <button onClick={uploadToSupabase} disabled={cloudBusy}><Upload size={18} /> Upload local data</button>
          <button onClick={restoreFromSupabase} disabled={cloudBusy}><Download size={18} /> Restore cloud data</button>
        </div>
      </div>
      <div className="danger-zone">
        <div>
          <h3>Reset Local Data</h3>
          <p>Deletes all local accounting records and receipt images stored in this browser. Supabase cloud data is not deleted.</p>
        </div>
        <button className="danger" onClick={onResetAllData}>
          <Trash2 size={18} /> Reset all local data
        </button>
      </div>
    </section>
  );
}

function ReceiptAttachmentControl({
  owner,
  attachmentId,
  onSaved,
  onRemoved
}: {
  owner: { expenseId?: string; claimId?: string };
  attachmentId?: string;
  onSaved: (attachment: ReceiptAttachment) => void;
  onRemoved: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [message, setMessage] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [viewerAttachmentId, setViewerAttachmentId] = useState<string | undefined>();

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function chooseFile(selected?: File) {
    setMessage("");
    if (!selected) return;
    const validation = validateReceiptFile(selected);
    if (!validation.valid) {
      setMessage(validation.message || "Receipt file is not valid.");
      setFile(null);
      return;
    }
    setFile(selected);
  }

  async function saveFile() {
    if (!file) return;
    const attachment = attachmentId
      ? await replaceReceiptAttachment(attachmentId, file, owner)
      : await saveReceiptAttachment(file, owner);
    setFile(null);
    setPreviewUrl("");
    onSaved(attachment);
  }

  async function remove() {
    if (!window.confirm("Remove this attached receipt image?")) return;
    await deleteReceiptAttachment(attachmentId);
    onRemoved();
  }

  return (
    <div className="receipt-control">
      <div className="button-row">
        <label className="file-button">
          <Camera size={18} /> Camera
          <input type="file" accept="image/jpeg,image/png" capture="environment" onChange={(event) => chooseFile(event.target.files?.[0])} />
        </label>
        <label className="file-button">
          <FileImage size={18} /> Attach receipt
          <input type="file" accept=".jpg,.jpeg,.png,image/jpeg,image/png" onChange={(event) => chooseFile(event.target.files?.[0])} />
        </label>
        {attachmentId ? <button onClick={() => setViewerAttachmentId(attachmentId)}><Receipt size={18} /> View</button> : null}
        {attachmentId ? <button onClick={remove} className="danger"><Trash2 size={18} /> Remove</button> : null}
      </div>
      {message ? <p className="validation">{message}</p> : null}
      {file ? (
        <div className="preview-card">
          <div>
            <strong>{file.name}</strong>
            <p>{formatBytes(file.size)}</p>
          </div>
          {previewUrl ? <img src={previewUrl} alt="Receipt preview before saving" /> : null}
          <button onClick={saveFile}><Upload size={18} /> Save receipt</button>
        </div>
      ) : null}
      {viewerAttachmentId ? <ReceiptViewer attachmentId={viewerAttachmentId} onClose={() => setViewerAttachmentId(undefined)} /> : null}
    </div>
  );
}

function ReceiptIcon({ attachmentId }: { attachmentId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="icon-button attachment" title="View receipt" onClick={() => setOpen(true)}>
        <Receipt size={18} />
      </button>
      {open ? <ReceiptViewer attachmentId={attachmentId} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function ReceiptViewer({ attachmentId, onClose }: { attachmentId: string; onClose: () => void }) {
  const [attachment, setAttachment] = useState<ReceiptAttachment | undefined>();
  const [url, setUrl] = useState("");
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    void getReceiptAttachment(attachmentId).then(setAttachment);
  }, [attachmentId]);

  useEffect(() => {
    if (!attachment?.imageBlob) return;
    const objectUrl = URL.createObjectURL(attachment.imageBlob);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [attachment]);

  if (!attachment) return null;

  return (
    <div className="viewer" role="dialog" aria-modal="true">
      <div className="viewer-toolbar">
        <span>{attachment.originalFileName} ({formatBytes(attachment.fileSize)})</span>
        <button onClick={() => setZoom((value) => Math.max(0.5, roundMoney(value - 0.25)))}><ZoomOut size={18} /></button>
        <button onClick={() => setZoom((value) => Math.min(3, roundMoney(value + 0.25)))}><ZoomIn size={18} /></button>
        <button onClick={() => downloadBlob(attachment.imageBlob!, attachment.originalFileName)}><Download size={18} /></button>
        <button onClick={onClose}><X size={18} /></button>
      </div>
      <div className="viewer-image">
        {url ? <img src={url} alt="Stored receipt" style={{ transform: `scale(${zoom})` }} /> : null}
      </div>
    </div>
  );
}

function SectionTitle({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="section-heading">
      <div>
        <h2>{title}</h2>
        {subtitle ? <p>{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}

function Metric({ label, value, tone }: { label: string; value: string; tone?: "green" | "red" | "orange" }) {
  return (
    <div className={`metric ${tone || ""}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function Input({ label, value, onChange, type = "text", required }: { label: string; value: string; onChange: (value: string) => void; type?: string; required?: boolean }) {
  return (
    <label>
      <span className="field-label">{label}{required ? " *" : ""}</span>
      <input className={required && !value ? "invalid" : ""} type={type} value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

function MoneyInput({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <label>
      <span className="field-label">{label}</span>
      <input inputMode="decimal" value={String(value)} onChange={(event) => onChange(parseCurrencyInput(event.target.value))} onBlur={(event) => (event.currentTarget.value = value.toFixed(2))} />
    </label>
  );
}

function NumberInput({ label, value, onChange, min }: { label: string; value: number; onChange: (value: number) => void; min?: number }) {
  return (
    <label>
      <span className="field-label">{label}</span>
      <input type="number" min={min} value={value} onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  );
}

function Select({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (value: string) => void }) {
  return (
    <label>
      <span className="field-label">{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
    </label>
  );
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

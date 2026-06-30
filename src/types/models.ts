export type PaymentMethod =
  | "Petty cash"
  | "Cash sales"
  | "QR or e-wallet"
  | "Bank"
  | "Personal funds";

export type RecordStatus = "Paid" | "Outstanding" | "Approved" | "Rejected";

export type ReconciliationStatus = "Reconciled" | "Shortage" | "Overage";

export interface BaseRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
}

export interface FundraisingEvent extends BaseRecord {
  eventDate: string;
  venue: string;
  activity: string;
  preparedBy: string;
  checkedBy: string;
  openingPettyCash: number;
  openingQrBalance: number;
  openingBankBalance: number;
  notes: string;
  cashRemovedBeforeCount: number;
  qrTransferredToBank: number;
  bankTransfersOut: number;
}

export interface Sale extends BaseRecord {
  eventId: string;
  source: string;
  quantity: number;
  unitPrice: number;
  manualItemTotal?: number;
  cashAmount: number;
  qrAmount: number;
  otherAmount: number;
  donationAmount: number;
  remarks: string;
  isRefund?: boolean;
}

export interface Expense extends BaseRecord {
  eventId: string;
  date: string;
  payee: string;
  description: string;
  paymentMethod: PaymentMethod;
  receiptNumber: string;
  amount: number;
  approvedBy: string;
  status: RecordStatus;
  receiptAttached: boolean;
  receiptAttachmentId?: string;
}

export interface CashCountLine {
  denomination: number | "manual";
  label: string;
  quantity: number;
  manualAmount?: number;
}

export interface CashCount extends BaseRecord {
  eventId: string;
  lines: CashCountLine[];
}

export interface Claim extends BaseRecord {
  claimNumber: string;
  dateSubmitted: string;
  claimant: string;
  eventId: string;
  description: string;
  amount: number;
  receiptAttached: boolean;
  receiptAttachmentId?: string;
  approvedBy: string;
  status: RecordStatus;
  datePaid?: string;
  paymentMethod?: PaymentMethod;
  paymentReference?: string;
}

export interface BankDeposit extends BaseRecord {
  eventId: string;
  date: string;
  depositMethod: string;
  cashDeposited: number;
  qrSettled: number;
  bankOrAccount: string;
  bankInSlipReference: string;
  depositedBy: string;
  verifiedBy: string;
}

export interface Volunteer extends BaseRecord {
  name: string;
  role: string;
}

export interface AuditLog extends BaseRecord {
  eventId?: string;
  action: string;
  entityType: string;
  entityId: string;
  message: string;
}

export interface ReceiptAttachment extends BaseRecord {
  expenseId?: string;
  claimId?: string;
  originalFileName: string;
  internalFileName: string;
  mimeType: "image/jpeg" | "image/png";
  fileSize: number;
  imageBlob?: Blob;
  thumbnailBlob?: Blob;
  storagePath?: string;
}

export interface AppDataBackup {
  version: 1;
  exportedAt: string;
  events: FundraisingEvent[];
  sales: Sale[];
  expenses: Expense[];
  cashCounts: CashCount[];
  claims: Claim[];
  bankDeposits: BankDeposit[];
  auditLogs: AuditLog[];
  attachments: Array<
    Omit<ReceiptAttachment, "imageBlob" | "thumbnailBlob"> & {
      imageDataUrl: string;
      thumbnailDataUrl?: string;
    }
  >;
}

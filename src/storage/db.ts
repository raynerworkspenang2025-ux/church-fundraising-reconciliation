import Dexie, { type Table } from "dexie";
import type {
  AppDataBackup,
  AuditLog,
  BankDeposit,
  CashCount,
  Claim,
  Expense,
  FundraisingEvent,
  ReceiptAttachment,
  Sale
} from "../types/models";
import { sampleEventBundle } from "../data/sampleData";

export class FundraisingDb extends Dexie {
  events!: Table<FundraisingEvent, string>;
  sales!: Table<Sale, string>;
  expenses!: Table<Expense, string>;
  cashCounts!: Table<CashCount, string>;
  claims!: Table<Claim, string>;
  bankDeposits!: Table<BankDeposit, string>;
  auditLogs!: Table<AuditLog, string>;
  attachments!: Table<ReceiptAttachment, string>;

  constructor() {
    super("churchFundraisingReconciliation");
    this.version(1).stores({
      events: "id, eventDate, venue, updatedAt",
      sales: "id, eventId, updatedAt",
      expenses: "id, eventId, status, receiptAttachmentId, updatedAt",
      cashCounts: "id, eventId, updatedAt",
      claims: "id, eventId, claimNumber, status, receiptAttachmentId, updatedAt",
      bankDeposits: "id, eventId, bankInSlipReference, updatedAt",
      auditLogs: "id, eventId, entityType, entityId, createdAt",
      attachments: "id, expenseId, claimId, originalFileName, createdAt"
    });
  }
}

export const db = new FundraisingDb();

export async function seedSampleData(): Promise<void> {
  const eventCount = await db.events.count();
  if (eventCount > 0) return;

  await db.transaction(
    "rw",
    [db.events, db.sales, db.expenses, db.cashCounts, db.claims, db.bankDeposits, db.auditLogs],
    async () => {
      await db.events.add(sampleEventBundle.event);
      await db.sales.bulkAdd(sampleEventBundle.sales);
      await db.expenses.bulkAdd(sampleEventBundle.expenses);
      await db.cashCounts.add(sampleEventBundle.cashCount);
      await db.claims.bulkAdd(sampleEventBundle.claims);
      await db.bankDeposits.bulkAdd(sampleEventBundle.bankDeposits);
      await db.auditLogs.add(sampleEventBundle.auditLog);
    }
  );
}

export async function clearAllLocalData(): Promise<void> {
  await db.transaction(
    "rw",
    [db.events, db.sales, db.expenses, db.cashCounts, db.claims, db.bankDeposits, db.auditLogs, db.attachments],
    async () => {
      await Promise.all([
        db.events.clear(),
        db.sales.clear(),
        db.expenses.clear(),
        db.cashCounts.clear(),
        db.claims.clear(),
        db.bankDeposits.clear(),
        db.auditLogs.clear(),
        db.attachments.clear()
      ]);
    }
  );
}

export async function loadEventBundle(eventId: string) {
  const [event, sales, expenses, cashCount, claims, bankDeposits] = await Promise.all([
    db.events.get(eventId),
    db.sales.where("eventId").equals(eventId).toArray(),
    db.expenses.where("eventId").equals(eventId).toArray(),
    db.cashCounts.where("eventId").equals(eventId).first(),
    db.claims.where("eventId").equals(eventId).toArray(),
    db.bankDeposits.where("eventId").equals(eventId).toArray()
  ]);

  return { event, sales, expenses, cashCount, claims, bankDeposits };
}

export async function deleteEventCascade(eventId: string): Promise<void> {
  await db.transaction(
    "rw",
    [db.events, db.sales, db.expenses, db.cashCounts, db.claims, db.bankDeposits, db.attachments],
    async () => {
      const [expenses, claims] = await Promise.all([
        db.expenses.where("eventId").equals(eventId).toArray(),
        db.claims.where("eventId").equals(eventId).toArray()
      ]);
      const attachmentIds = [...expenses, ...claims]
        .map((record) => record.receiptAttachmentId)
        .filter((id): id is string => Boolean(id));

      await db.attachments.bulkDelete(attachmentIds);
      await db.sales.where("eventId").equals(eventId).delete();
      await db.expenses.where("eventId").equals(eventId).delete();
      await db.cashCounts.where("eventId").equals(eventId).delete();
      await db.claims.where("eventId").equals(eventId).delete();
      await db.bankDeposits.where("eventId").equals(eventId).delete();
      await db.events.delete(eventId);
    }
  );
}

export async function exportBackup(): Promise<AppDataBackup> {
  const [events, sales, expenses, cashCounts, claims, bankDeposits, auditLogs, attachments] =
    await Promise.all([
      db.events.toArray(),
      db.sales.toArray(),
      db.expenses.toArray(),
      db.cashCounts.toArray(),
      db.claims.toArray(),
      db.bankDeposits.toArray(),
      db.auditLogs.toArray(),
      db.attachments.toArray()
    ]);

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    events,
    sales,
    expenses,
    cashCounts,
    claims,
    bankDeposits,
    auditLogs,
    attachments: await Promise.all(
      attachments.map(async ({ imageBlob, thumbnailBlob, ...attachment }) => ({
        ...attachment,
        imageDataUrl: imageBlob ? await blobToDataUrl(imageBlob) : "",
        thumbnailDataUrl: thumbnailBlob ? await blobToDataUrl(thumbnailBlob) : undefined
      }))
    )
  };
}

export async function importBackup(backup: AppDataBackup): Promise<void> {
  await db.transaction(
    "rw",
    [db.events, db.sales, db.expenses, db.cashCounts, db.claims, db.bankDeposits, db.auditLogs, db.attachments],
    async () => {
      await Promise.all([
        db.events.clear(),
        db.sales.clear(),
        db.expenses.clear(),
        db.cashCounts.clear(),
        db.claims.clear(),
        db.bankDeposits.clear(),
        db.auditLogs.clear(),
        db.attachments.clear()
      ]);

      await db.events.bulkAdd(backup.events);
      await db.sales.bulkAdd(backup.sales);
      await db.expenses.bulkAdd(backup.expenses);
      await db.cashCounts.bulkAdd(backup.cashCounts);
      await db.claims.bulkAdd(backup.claims);
      await db.bankDeposits.bulkAdd(backup.bankDeposits);
      await db.auditLogs.bulkAdd(backup.auditLogs);
      await db.attachments.bulkAdd(
        await Promise.all(
          backup.attachments.map(async ({ imageDataUrl, thumbnailDataUrl, ...attachment }) => ({
            ...attachment,
            imageBlob: dataUrlToBlob(imageDataUrl),
            thumbnailBlob: thumbnailDataUrl ? dataUrlToBlob(thumbnailDataUrl) : undefined
          }))
        )
      );
    }
  );
}

export async function getStorageWarning(): Promise<string | null> {
  if (!navigator.storage?.estimate) return null;
  const estimate = await navigator.storage.estimate();
  if (!estimate.quota || !estimate.usage) return null;
  const usedRatio = estimate.usage / estimate.quota;
  return usedRatio > 0.85 ? "Browser storage is nearly full. Please export a backup soon." : null;
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(",");
  const mimeType = header.match(/data:(.*);base64/)?.[1] || "application/octet-stream";
  const binary = atob(base64 || "");
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type: mimeType });
}

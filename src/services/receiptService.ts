import { db } from "../storage/db";
import type { ReceiptAttachment } from "../types/models";
import { createId, nowIso } from "../utils/ids";

export const ALLOWED_RECEIPT_MIME_TYPES = ["image/jpeg", "image/png"] as const;
export const MAX_RECEIPT_SIZE_BYTES = 5 * 1024 * 1024;

export interface ReceiptOwner {
  expenseId?: string;
  claimId?: string;
}

export interface ReceiptValidationResult {
  valid: boolean;
  message?: string;
}

export function validateReceiptFile(file: File): ReceiptValidationResult {
  const extension = getFileExtension(file.name);
  const allowedExtension = extension === "jpg" || extension === "jpeg" || extension === "png";
  const allowedMime = ALLOWED_RECEIPT_MIME_TYPES.includes(file.type as (typeof ALLOWED_RECEIPT_MIME_TYPES)[number]);

  if (!allowedExtension || !allowedMime) {
    return { valid: false, message: "Only JPG and PNG files are allowed." };
  }
  if (file.size > MAX_RECEIPT_SIZE_BYTES) {
    return { valid: false, message: "Receipt image must not exceed 5 MB." };
  }
  return { valid: true };
}

export async function saveReceiptAttachment(file: File, owner: ReceiptOwner): Promise<ReceiptAttachment> {
  const validation = validateReceiptFile(file);
  if (!validation.valid) throw new Error(validation.message);

  const timestamp = nowIso();
  const id = createId("receipt");
  const originalFileName = sanitizeFileName(file.name);
  const attachment: ReceiptAttachment = {
    id,
    ...owner,
    originalFileName,
    internalFileName: `${id}-${originalFileName}`,
    mimeType: file.type as "image/jpeg" | "image/png",
    fileSize: file.size,
    imageBlob: file,
    thumbnailBlob: await createReceiptThumbnail(file),
    createdAt: timestamp,
    updatedAt: timestamp
  };

  await db.attachments.put(attachment);
  return attachment;
}

export async function getReceiptAttachment(id?: string): Promise<ReceiptAttachment | undefined> {
  if (!id) return undefined;
  return db.attachments.get(id);
}

export async function replaceReceiptAttachment(
  previousAttachmentId: string | undefined,
  file: File,
  owner: ReceiptOwner
): Promise<ReceiptAttachment> {
  const validation = validateReceiptFile(file);
  if (!validation.valid) throw new Error(validation.message);
  if (previousAttachmentId) await deleteReceiptAttachment(previousAttachmentId);
  return saveReceiptAttachment(file, owner);
}

export async function deleteReceiptAttachment(id?: string): Promise<void> {
  if (!id) return;
  await db.attachments.delete(id);
}

export async function deleteExpenseWithReceipt(expenseId: string): Promise<void> {
  await db.transaction("rw", db.expenses, db.attachments, async () => {
    const expense = await db.expenses.get(expenseId);
    if (expense?.receiptAttachmentId) await db.attachments.delete(expense.receiptAttachmentId);
    await db.expenses.delete(expenseId);
  });
}

export async function deleteClaimWithReceipt(claimId: string): Promise<void> {
  await db.transaction("rw", db.claims, db.attachments, async () => {
    const claim = await db.claims.get(claimId);
    if (claim?.receiptAttachmentId) await db.attachments.delete(claim.receiptAttachmentId);
    await db.claims.delete(claimId);
  });
}

export async function createReceiptThumbnail(file: File | Blob): Promise<Blob> {
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") {
    return file.slice(0, file.size, file.type || "image/jpeg");
  }

  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const maxSide = 480;
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return file.slice(0, file.size, file.type || "image/jpeg");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return await new Promise<Blob>((resolve) => {
      canvas.toBlob((blob) => resolve(blob || file.slice(0, file.size, file.type || "image/jpeg")), "image/jpeg", 0.86);
    });
  } catch {
    return file.slice(0, file.size, file.type || "image/jpeg");
  }
}

export function sanitizeFileName(fileName: string): string {
  const extension = getFileExtension(fileName);
  const base = fileName
    .replace(/\.[^/.]+$/, "")
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .toLowerCase()
    .slice(0, 80);
  return `${base || "receipt"}.${extension || "jpg"}`;
}

function getFileExtension(fileName: string): string {
  return fileName.split(".").pop()?.toLowerCase() || "";
}

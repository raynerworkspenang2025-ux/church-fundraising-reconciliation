import { beforeEach, describe, expect, it } from "vitest";
import { db } from "../storage/db";
import {
  deleteExpenseWithReceipt,
  replaceReceiptAttachment,
  saveReceiptAttachment,
  validateReceiptFile
} from "./receiptService";
import type { Expense } from "../types/models";

describe("receipt attachment storage", () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it("accepts JPG and PNG files below 5 MB", () => {
    expect(validateReceiptFile(file("receipt.jpg", "image/jpeg", 1024)).valid).toBe(true);
    expect(validateReceiptFile(file("receipt.png", "image/png", 1024)).valid).toBe(true);
  });

  it("rejects unsupported file types before saving", () => {
    expect(validateReceiptFile(file("receipt.pdf", "application/pdf", 1024)).message).toBe("Only JPG and PNG files are allowed.");
    expect(validateReceiptFile(file("receipt.heic", "image/heic", 1024)).message).toBe("Only JPG and PNG files are allowed.");
    expect(validateReceiptFile(file("receipt.gif", "image/gif", 1024)).message).toBe("Only JPG and PNG files are allowed.");
  });

  it("rejects files larger than 5 MB before saving", () => {
    expect(validateReceiptFile(file("large.jpg", "image/jpeg", 5 * 1024 * 1024 + 1)).message).toBe("Receipt image must not exceed 5 MB.");
  });

  it("persists receipt blobs and avoids duplicate-name conflicts", async () => {
    const first = await saveReceiptAttachment(file("same-name.jpg", "image/jpeg", 1024), { expenseId: "expense_1" });
    const second = await saveReceiptAttachment(file("same-name.jpg", "image/jpeg", 1024), { expenseId: "expense_2" });

    expect(first.originalFileName).toBe("same-name.jpg");
    expect(second.originalFileName).toBe("same-name.jpg");
    expect(first.id).not.toBe(second.id);
    expect(first.internalFileName).not.toBe(second.internalFileName);
    expect(await db.attachments.get(first.id)).toBeTruthy();
  });

  it("replaces an old receipt with a new stored receipt", async () => {
    const oldAttachment = await saveReceiptAttachment(file("old.jpg", "image/jpeg", 1024), { expenseId: "expense_1" });
    const newAttachment = await replaceReceiptAttachment(oldAttachment.id, file("new.png", "image/png", 1024), {
      expenseId: "expense_1"
    });

    expect(await db.attachments.get(oldAttachment.id)).toBeUndefined();
    expect(await db.attachments.get(newAttachment.id)).toBeTruthy();
  });

  it("deletes receipt attachment when its expense is deleted", async () => {
    const attachment = await saveReceiptAttachment(file("expense.jpg", "image/jpeg", 1024), { expenseId: "expense_1" });
    const expense: Expense = {
      id: "expense_1",
      eventId: "event_1",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      date: "2026-06-07",
      payee: "Supplier",
      description: "Supplies",
      paymentMethod: "Petty cash",
      receiptNumber: "R1",
      amount: 10,
      approvedBy: "Treasurer",
      status: "Paid",
      receiptAttached: true,
      receiptAttachmentId: attachment.id
    };
    await db.expenses.add(expense);

    await deleteExpenseWithReceipt(expense.id);

    expect(await db.expenses.get(expense.id)).toBeUndefined();
    expect(await db.attachments.get(attachment.id)).toBeUndefined();
  });
});

function file(name: string, type: string, size: number): File {
  return new File([new Uint8Array(size)], name, { type });
}

import type { AppDataBackup } from "../types/models";
import { blobToDataUrl, dataUrlToBlob, exportBackup, importBackup } from "../storage/db";
import { isSupabaseConfigured, requireSupabase } from "./supabaseClient";

const BACKUP_ID = "church_fundraising_main";
const BACKUP_TABLE = "app_backups";
const RECEIPT_BUCKET = "receipt-attachments";

type CloudAttachment = AppDataBackup["attachments"][number] & {
  imageStoragePath?: string;
  thumbnailStoragePath?: string;
};

type CloudBackup = Omit<AppDataBackup, "attachments"> & {
  attachments: CloudAttachment[];
};

export interface CloudSyncResult {
  ok: boolean;
  message: string;
  updatedAt?: string;
}

export function getCloudSyncReadiness(): CloudSyncResult {
  return isSupabaseConfigured
    ? { ok: true, message: "Supabase is configured." }
    : {
        ok: false,
        message: "Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env."
      };
}

export async function pushLocalBackupToSupabase(): Promise<CloudSyncResult> {
  const client = requireSupabase();
  const localBackup = await exportBackup();
  const cloudBackup = await uploadReceiptImages(localBackup);
  const updatedAt = new Date().toISOString();

  const { error } = await client.from(BACKUP_TABLE).upsert({
    id: BACKUP_ID,
    backup_json: cloudBackup,
    updated_at: updatedAt
  });

  if (error) throw new Error(error.message);
  return { ok: true, message: "Local records were uploaded to Supabase.", updatedAt };
}

export async function pullSupabaseBackupToLocal(): Promise<CloudSyncResult> {
  const client = requireSupabase();
  const { data, error } = await client
    .from(BACKUP_TABLE)
    .select("backup_json, updated_at")
    .eq("id", BACKUP_ID)
    .single();

  if (error) throw new Error(error.message);
  if (!data?.backup_json) {
    return { ok: false, message: "No Supabase backup found yet." };
  }

  const backup = await downloadReceiptImages(data.backup_json as CloudBackup);
  await importBackup(backup);
  return {
    ok: true,
    message: "Supabase records were restored into this browser.",
    updatedAt: data.updated_at as string
  };
}

export async function getSupabaseBackupStatus(): Promise<CloudSyncResult> {
  if (!isSupabaseConfigured) return getCloudSyncReadiness();
  const client = requireSupabase();
  const { data, error } = await client
    .from(BACKUP_TABLE)
    .select("updated_at")
    .eq("id", BACKUP_ID)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data?.updated_at
    ? { ok: true, message: "Supabase backup found.", updatedAt: data.updated_at as string }
    : { ok: false, message: "Supabase is connected, but no cloud backup exists yet." };
}

async function uploadReceiptImages(backup: AppDataBackup): Promise<CloudBackup> {
  const client = requireSupabase();
  const attachments: CloudAttachment[] = [];

  for (const attachment of backup.attachments) {
    const cloudAttachment: CloudAttachment = { ...attachment };

    if (attachment.imageDataUrl) {
      const blob = dataUrlToBlob(attachment.imageDataUrl);
      const extension = attachment.mimeType === "image/png" ? "png" : "jpg";
      const path = `receipts/${attachment.id}/original.${extension}`;
      const { error } = await client.storage.from(RECEIPT_BUCKET).upload(path, blob, {
        upsert: true,
        contentType: attachment.mimeType
      });
      if (error) throw new Error(error.message);
      cloudAttachment.imageStoragePath = path;
      cloudAttachment.imageDataUrl = "";
      cloudAttachment.storagePath = path;
    }

    if (attachment.thumbnailDataUrl) {
      const thumbnailBlob = dataUrlToBlob(attachment.thumbnailDataUrl);
      const path = `receipts/${attachment.id}/thumbnail.jpg`;
      const { error } = await client.storage.from(RECEIPT_BUCKET).upload(path, thumbnailBlob, {
        upsert: true,
        contentType: "image/jpeg"
      });
      if (error) throw new Error(error.message);
      cloudAttachment.thumbnailStoragePath = path;
      cloudAttachment.thumbnailDataUrl = undefined;
    }

    attachments.push(cloudAttachment);
  }

  return { ...backup, attachments };
}

async function downloadReceiptImages(backup: CloudBackup): Promise<AppDataBackup> {
  const client = requireSupabase();
  const attachments: AppDataBackup["attachments"] = [];

  for (const attachment of backup.attachments) {
    const imageStoragePath = attachment.imageStoragePath || attachment.storagePath;
    const thumbnailStoragePath = attachment.thumbnailStoragePath;
    let imageDataUrl = attachment.imageDataUrl || "";
    let thumbnailDataUrl = attachment.thumbnailDataUrl;

    if (!imageDataUrl && imageStoragePath) {
      const { data, error } = await client.storage.from(RECEIPT_BUCKET).download(imageStoragePath);
      if (error) throw new Error(error.message);
      imageDataUrl = await blobToDataUrl(data);
    }

    if (!thumbnailDataUrl && thumbnailStoragePath) {
      const { data, error } = await client.storage.from(RECEIPT_BUCKET).download(thumbnailStoragePath);
      if (error) throw new Error(error.message);
      thumbnailDataUrl = await blobToDataUrl(data);
    }

    attachments.push({
      ...attachment,
      imageDataUrl,
      thumbnailDataUrl
    });
  }

  return { ...backup, attachments };
}

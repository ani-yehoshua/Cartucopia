import "server-only";
import { and, eq } from "drizzle-orm";
import {
  DeleteReceiptUploadParams,
  GetReceiptPhotoParams,
  RequestReceiptPhotoUploadBody,
  RequestReceiptPhotoUploadResponse,
} from "@/lib/api/zod";
import { db, householdMembersTable, receiptUploadsTable } from "@/lib/server/db";
import { route, type ApiRequest, type ApiResponse } from "@/lib/server/http";
import { createReceiptPhotoUpload, getReceiptPhotoInfo, RECEIPT_PHOTO_BUCKET, removeStoredFiles, signedReceiptPhotoUrl } from "@/lib/server/storage";

/**
 * Receipt copies are opt-in. The scan endpoint never stores the image; only when a
 * person ticks "Keep a copy" does the app request a private upload slot here, tied
 * to their household. Only members of that household can read it back.
 */
const allowedImageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_BYTES = 8 * 1024 * 1024;

function requireUserId(req: ApiRequest, res: ApiResponse): string | null {
  if (!req.user) {
    res.status(401).json({ error: "Please sign in to keep or view receipts." });
    return null;
  }
  return req.user.id;
}

async function householdIdFor(userId: string): Promise<string | null> {
  const [membership] = await db
    .select({ householdId: householdMembersTable.householdId })
    .from(householdMembersTable)
    .where(eq(householdMembersTable.userId, userId))
    .limit(1);
  return membership?.householdId ?? null;
}

export const requestReceiptPhotoUpload = route(async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const parsed = RequestReceiptPhotoUploadBody.safeParse(req.body);
  if (!parsed.success || !allowedImageTypes.has(parsed.data.contentType)) {
    res.status(400).json({ error: "Choose a JPG, PNG, or WebP receipt smaller than 8 MB." });
    return;
  }
  const householdId = await householdIdFor(userId);
  if (!householdId) {
    res.status(403).json({ error: "Join or create a household before keeping receipt copies." });
    return;
  }
  try {
    const { uploadURL, objectPath } = await createReceiptPhotoUpload(householdId);
    const [upload] = await db
      .insert(receiptUploadsTable)
      .values({ householdId, userId, objectPath, contentType: parsed.data.contentType, size: parsed.data.size })
      .returning({ id: receiptUploadsTable.id });
    res.status(201).json(RequestReceiptPhotoUploadResponse.parse({ uploadId: upload.id, uploadURL }));
  } catch (error) {
    req.log.error({ err: error }, "Receipt upload URL creation failed");
    res.status(500).json({ error: "We couldn't prepare a spot for that receipt just now." });
  }
});

export const getReceiptPhoto = route(async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const params = GetReceiptPhotoParams.safeParse(req.params);
  const householdId = params.success ? await householdIdFor(userId) : null;
  if (!params.success || !householdId) {
    res.status(404).json({ error: "That receipt isn't available." });
    return;
  }
  const [upload] = await db
    .select()
    .from(receiptUploadsTable)
    .where(and(eq(receiptUploadsTable.id, params.data.uploadId), eq(receiptUploadsTable.householdId, householdId)))
    .limit(1);
  if (!upload || !allowedImageTypes.has(upload.contentType)) {
    res.status(404).json({ error: "That receipt isn't available." });
    return;
  }
  try {
    const info = await getReceiptPhotoInfo(upload.objectPath);
    if (!info || info.contentType !== upload.contentType || !info.size || info.size > MAX_BYTES) {
      res.status(404).json({ error: "That receipt isn't available." });
      return;
    }
    // Vercel Functions can't stream large bodies, so hand the browser a
    // 60-second signed link once membership is confirmed.
    const url = await signedReceiptPhotoUrl(upload.objectPath, 60);
    if (!url) {
      res.status(404).json({ error: "That receipt isn't available." });
      return;
    }
    res.setHeader("Cache-Control", "private, no-store");
    res.redirect(url);
  } catch (error) {
    req.log.error({ err: error, uploadId: upload.id }, "Receipt photo could not be served");
    res.status(500).json({ error: "We couldn't load that receipt just now." });
  }
});

/** Removing a trip takes its kept receipt copy with it, for any member of that household. */
export const deleteReceiptUpload = route(async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const params = DeleteReceiptUploadParams.safeParse(req.params);
  const householdId = params.success ? await householdIdFor(userId) : null;
  if (!params.success || !householdId) {
    res.sendStatus(204);
    return;
  }
  try {
    const [removed] = await db
      .delete(receiptUploadsTable)
      .where(and(eq(receiptUploadsTable.id, params.data.uploadId), eq(receiptUploadsTable.householdId, householdId)))
      .returning({ objectPath: receiptUploadsTable.objectPath });
    if (removed) await removeStoredFiles(RECEIPT_PHOTO_BUCKET, [removed.objectPath]);
    res.sendStatus(204);
  } catch (error) {
    req.log.error({ err: error }, "Receipt copy could not be deleted");
    res.status(500).json({ error: "We couldn't delete that receipt copy just now." });
  }
});

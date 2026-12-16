import { and, eq } from "drizzle-orm";
import {
  GetReceiptPhotoParams,
  RequestReceiptPhotoUploadBody,
  RequestReceiptPhotoUploadResponse,
} from "@workspace/api-zod";
import { db, householdMembersTable, receiptUploadsTable } from "@workspace/db";
import { Router, type IRouter, type Request, type Response } from "express";
import { ObjectNotFoundError, ObjectStorageService } from "../lib/objectStorage";

/**
 * Receipt copies are opt-in. The scan endpoint never stores the image; only when a
 * person ticks "Keep a copy" does the app request a private upload slot here, tied
 * to their household. Only members of that household can read it back.
 */
const router: IRouter = Router();
const objectStorage = new ObjectStorageService();
const allowedImageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_BYTES = 8 * 1024 * 1024;

function requireUserId(req: Request, res: Response): string | null {
  if (!req.isAuthenticated()) {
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

router.post("/receipts/uploads", async (req, res): Promise<void> => {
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
    const uploadURL = await objectStorage.getObjectEntityUploadURL();
    const objectPath = objectStorage.normalizeObjectEntityPath(uploadURL);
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

router.get("/receipts/uploads/:uploadId/photo", async (req, res): Promise<void> => {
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
    const objectFile = await objectStorage.getObjectEntityFile(upload.objectPath);
    const metadata = await objectFile.getMetadata();
    if (metadata.contentType !== upload.contentType || !metadata.size || Number(metadata.size) > MAX_BYTES) {
      res.status(404).json({ error: "That receipt isn't available." });
      return;
    }
    res.setHeader("Content-Type", upload.contentType);
    res.setHeader("Content-Length", String(metadata.size));
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const stream = objectFile.createReadStream();
    stream.on("error", (error) => {
      req.log.error({ err: error, uploadId: upload.id }, "Receipt photo stream failed");
      if (!res.headersSent) res.status(404);
      res.end();
    });
    stream.pipe(res);
  } catch (error) {
    if (error instanceof ObjectNotFoundError) {
      res.status(404).json({ error: "That receipt isn't available." });
      return;
    }
    req.log.error({ err: error, uploadId: upload.id }, "Receipt photo could not be served");
    res.status(500).json({ error: "We couldn't load that receipt just now." });
  }
});

export default router;

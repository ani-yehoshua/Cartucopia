import "server-only";
import { randomUUID } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Supabase Storage buckets (created by the migrations in supabase/migrations):
 *
 * - meal-photos (private): friends-only meal post photos. The browser uploads
 *   through a one-time signed upload URL; /api/friends/posts/:postId/photo
 *   checks friendship, then redirects to a short-lived signed URL.
 * - receipt-photos (private): receipt copies a household chose to keep, read
 *   back only by members of that household through
 *   /api/receipts/uploads/:uploadId/photo.
 * - recipe-photos (public): imported recipe photos and people's own meal
 *   photos, stored under unguessable names and served through
 *   /api/storage/public-objects/*.
 */
export const MEAL_PHOTO_BUCKET =
    process.env.SUPABASE_MEAL_PHOTO_BUCKET ?? "meal-photos";
export const RECEIPT_PHOTO_BUCKET =
    process.env.SUPABASE_RECEIPT_PHOTO_BUCKET ?? "receipt-photos";
export const PUBLIC_PHOTO_BUCKET =
    process.env.SUPABASE_PUBLIC_PHOTO_BUCKET ?? "recipe-photos";

function bucket(name: string) {
    return createSupabaseAdminClient().storage.from(name);
}

async function createSignedUpload(
    bucketName: string,
    objectPath: string,
): Promise<{ uploadURL: string; objectPath: string }> {
    const { data, error } = await bucket(bucketName).createSignedUploadUrl(
        objectPath,
    );
    if (error || !data) {
        throw error ?? new Error("Could not create a signed upload URL.");
    }
    return { uploadURL: data.signedUrl, objectPath };
}

/** Size and type of an uploaded file, or null if it isn't there yet. */
async function getObjectInfo(
    bucketName: string,
    objectPath: string,
): Promise<{ contentType?: string; size?: number } | null> {
    const { data, error } = await bucket(bucketName).info(objectPath);
    if (error || !data) return null;
    return {
        contentType: data.contentType ?? undefined,
        size: data.size ?? undefined,
    };
}

async function signedReadUrl(
    bucketName: string,
    objectPath: string,
    expiresInSeconds: number,
): Promise<string | null> {
    const { data, error } = await bucket(bucketName).createSignedUrl(
        objectPath,
        expiresInSeconds,
    );
    if (error || !data) return null;
    return data.signedUrl;
}

// Friends' meal post photos

export function createMealPhotoUpload(userId: string) {
    return createSignedUpload(MEAL_PHOTO_BUCKET, `${userId}/${randomUUID()}`);
}

export function getMealPhotoInfo(objectPath: string) {
    return getObjectInfo(MEAL_PHOTO_BUCKET, objectPath);
}

export async function deleteMealPhoto(objectPath: string): Promise<void> {
    const { error } = await bucket(MEAL_PHOTO_BUCKET).remove([objectPath]);
    if (error) throw error;
}

export function signedMealPhotoUrl(objectPath: string, expiresInSeconds = 60) {
    return signedReadUrl(MEAL_PHOTO_BUCKET, objectPath, expiresInSeconds);
}

// Kept receipt copies

export function createReceiptPhotoUpload(householdId: string) {
    return createSignedUpload(
        RECEIPT_PHOTO_BUCKET,
        `${householdId}/${randomUUID()}`,
    );
}

export function getReceiptPhotoInfo(objectPath: string) {
    return getObjectInfo(RECEIPT_PHOTO_BUCKET, objectPath);
}

export function signedReceiptPhotoUrl(
    objectPath: string,
    expiresInSeconds = 60,
) {
    return signedReadUrl(RECEIPT_PHOTO_BUCKET, objectPath, expiresInSeconds);
}

// Public recipe and meal photos

/** Stores photo bytes in the public bucket at objectPath. */
export async function savePublicPhoto(
    objectPath: string,
    body: Buffer,
    contentType: string,
): Promise<void> {
    const { error } = await bucket(PUBLIC_PHOTO_BUCKET).upload(
        objectPath,
        body,
        { contentType, cacheControl: "86400", upsert: false },
    );
    if (error) throw error;
}

export function publicPhotoUrl(objectPath: string): string {
    return bucket(PUBLIC_PHOTO_BUCKET).getPublicUrl(objectPath).data.publicUrl;
}

// Account deletion

/** Removes files from a bucket; missing files are ignored. */
export async function removeStoredFiles(
    bucketName: string,
    objectPaths: string[],
): Promise<void> {
    for (let i = 0; i < objectPaths.length; i += 100) {
        const { error } = await bucket(bucketName).remove(
            objectPaths.slice(i, i + 100),
        );
        if (error) throw error;
    }
}

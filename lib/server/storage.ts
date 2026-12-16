import "server-only";
import { randomUUID } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Private Supabase Storage bucket for friends-only meal photos. Nothing in it
 * is public: the browser uploads through a one-time signed upload URL, and
 * photos are served through /api/friends/posts/:postId/photo, which checks
 * friendship and then redirects to a short-lived signed URL.
 */
export const MEAL_PHOTO_BUCKET =
    process.env.SUPABASE_MEAL_PHOTO_BUCKET ?? "meal-photos";

function bucket() {
    return createSupabaseAdminClient().storage.from(MEAL_PHOTO_BUCKET);
}

export async function createMealPhotoUpload(
    userId: string,
): Promise<{ uploadURL: string; objectPath: string }> {
    const objectPath = `${userId}/${randomUUID()}`;
    const { data, error } = await bucket().createSignedUploadUrl(objectPath);
    if (error || !data) {
        throw error ?? new Error("Could not create a signed upload URL.");
    }
    return { uploadURL: data.signedUrl, objectPath };
}

/** Size and type of an uploaded photo, or null if it isn't there yet. */
export async function getMealPhotoInfo(
    objectPath: string,
): Promise<{ contentType?: string; size?: number } | null> {
    const { data, error } = await bucket().info(objectPath);
    if (error || !data) return null;
    return {
        contentType: data.contentType ?? undefined,
        size: data.size ?? undefined,
    };
}

export async function deleteMealPhoto(objectPath: string): Promise<void> {
    const { error } = await bucket().remove([objectPath]);
    if (error) throw error;
}

export async function signedMealPhotoUrl(
    objectPath: string,
    expiresInSeconds = 60,
): Promise<string | null> {
    const { data, error } = await bucket().createSignedUrl(
        objectPath,
        expiresInSeconds,
    );
    if (error || !data) return null;
    return data.signedUrl;
}

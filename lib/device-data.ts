/**
 * The kitchen copy this phone keeps (localStorage, prefix `pantry-pal-v1`).
 * Cleared when someone leaves a household, so the old kitchen isn't offered for
 * import into the next one, and when they delete their account.
 */
const STORAGE = 'pantry-pal-v1';

function removeWhere(match: (key: string) => boolean) {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(STORAGE) && match(key)) localStorage.removeItem(key);
  } catch { /* nothing stored, or storage unavailable */ }
}

/** After leaving a household: drop its kitchen data and sync markers; keep settings like celebrations. */
export function forgetHouseholdOnDevice(userId: string) {
  const owned = new Set([STORAGE, `${STORAGE}:owner`, `${STORAGE}:${userId}`, `${STORAGE}:sync:${userId}`, `${STORAGE}:setup-done:${userId}`]);
  removeWhere((key) => owned.has(key) || key.startsWith(`${STORAGE}:household-review:${userId}:`));
}

/** After deleting the account: everything this person left on the phone. */
export function forgetAccountOnDevice(userId: string) {
  removeWhere((key) => key.includes(userId) || key === `${STORAGE}:owner`);
}

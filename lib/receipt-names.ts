/**
 * Names a household has taught Cartucopia for receipt lines. When someone fixes
 * "GG ORG BNNA" to "Organic bananas", the fix is kept for that store, keyed by the
 * line's item number (or its printed text when there is none), and the next
 * receipt from that store comes in already named. Shared by the household.
 */

export interface ReceiptNameEntry {
  key: string;
  name: string;
  /** When it was last taught; the newest fix wins when phones merge. */
  learnedAt: string;
}

/** What a scanned line looked like, plus what someone called it in the end. */
export interface LearnableLine {
  name: string;
  /** The name the scan (or an earlier fix) suggested, before anyone edited it. */
  suggestedName?: string;
  receiptText?: string;
  itemNumber?: string;
}

export const MAX_RECEIPT_NAMES = 500;
const IGNORED_STORE_WORDS = new Set(['the', 'store', 'stores', 'supercenter', 'superstore', 'market', 'inc', 'co', 'llc']);

/** "Target Store T-2345", "TARGET" and "target" are all "target". */
export function storeKey(store: string): string {
  return store
    .toLocaleLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’']/g, '')
    .replace(/#.*$/, '')
    .replace(/[^a-z]+/g, ' ')
    .split(' ')
    .filter(word => word.length > 1 && !IGNORED_STORE_WORDS.has(word))
    .slice(0, 2)
    .join(' ');
}

const digitsOf = (itemNumber?: string) => (itemNumber ?? '').replace(/\D/g, '');
const textKey = (text?: string) => (text ?? '').toLocaleLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Every key a line can be remembered by: item number first, then printed text. */
export function receiptNameKeys(store: string, line: Pick<LearnableLine, 'receiptText' | 'itemNumber'>): string[] {
  const shop = storeKey(store);
  if (!shop) return [];
  const keys: string[] = [];
  const digits = digitsOf(line.itemNumber);
  if (digits.length >= 4) keys.push(`${shop}|#${digits}`);
  const text = textKey(line.receiptText);
  if (text.length >= 2) keys.push(`${shop}|${text}`);
  return keys;
}

/** The name the household gave this line before, if any. */
export function rememberedName(entries: ReceiptNameEntry[], store: string, line: Pick<LearnableLine, 'receiptText' | 'itemNumber'>): string | undefined {
  for (const key of receiptNameKeys(store, line)) {
    const found = entries.find(entry => entry.key === key);
    if (found) return found.name;
  }
  return undefined;
}

/** Keeps the names someone typed over what the scan suggested. */
export function learnReceiptNames(entries: ReceiptNameEntry[], store: string, lines: LearnableLine[], now: string): ReceiptNameEntry[] {
  const byKey = new Map(entries.map(entry => [entry.key, entry]));
  for (const line of lines) {
    const name = line.name.trim().replace(/\s+/g, ' ').slice(0, 120);
    if (!name || line.suggestedName === undefined || name === line.suggestedName.trim()) continue;
    for (const key of receiptNameKeys(store, line)) {
      byKey.delete(key);
      byKey.set(key, { key, name, learnedAt: now });
    }
  }
  return [...byKey.values()].slice(-MAX_RECEIPT_NAMES);
}

/** A search on the store's own site for a printed item number, where we know how. */
export function storeItemSearchUrl(store: string, itemNumber?: string): string | undefined {
  const number = (itemNumber ?? '').trim();
  if (digitsOf(number).length < 4) return undefined;
  if (storeKey(store) === 'target') return `https://www.target.com/s?searchTerm=${encodeURIComponent(number)}`;
  return undefined;
}

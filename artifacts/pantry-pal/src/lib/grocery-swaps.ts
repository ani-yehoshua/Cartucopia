/** The grocery fields that matter for cheaper-swap bookkeeping. */
export interface SwappableGrocery {
  name: string;
  priceEstimate: number;
  cheaperAlternative?: string;
  cheaperPrice?: number;
  originalName?: string;
  originalPriceEstimate?: number;
}

/**
 * Flips a grocery to its cheaper alternative (or back again). The original name and
 * price are remembered so the swap can be logged at checkout; swapping back to the
 * original clears both markers, so a reverted swap is never counted as savings.
 */
export function swapToCheaper<T extends SwappableGrocery>(item: T): T {
  if (!item.cheaperAlternative) return item;
  const nextName = item.cheaperAlternative;
  const originalName = item.originalName ?? item.name;
  const originalPrice = item.originalPriceEstimate ?? item.priceEstimate;
  const reverting = nextName === originalName;
  return {
    ...item,
    name: nextName,
    priceEstimate: item.cheaperPrice ?? item.priceEstimate * 0.75,
    cheaperAlternative: item.name,
    cheaperPrice: item.priceEstimate,
    originalName: reverting ? undefined : originalName,
    originalPriceEstimate: reverting ? undefined : originalPrice,
  };
}

/** Saying yes to a card keeps any swap made on it, including the markers checkout needs to log it. */
export function acceptDecision<T extends SwappableGrocery & { selected: boolean }>(stored: T, decided: SwappableGrocery): T {
  if (decided.name === stored.name) return { ...stored, selected: true };
  return {
    ...stored,
    name: decided.name,
    priceEstimate: decided.priceEstimate,
    cheaperAlternative: decided.cheaperAlternative,
    cheaperPrice: decided.cheaperPrice,
    originalName: decided.originalName,
    originalPriceEstimate: decided.originalPriceEstimate,
    selected: true,
  };
}

/** True when a bought item should be logged as a cheaper swap. */
export function isLoggableSwap(item: SwappableGrocery): boolean {
  return Boolean(item.originalName) && item.originalPriceEstimate !== undefined && item.priceEstimate < item.originalPriceEstimate;
}

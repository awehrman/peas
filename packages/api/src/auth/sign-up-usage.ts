/**
 * Process-local counters for invite `maxUses`. Survives neither restart nor
 * multi-instance deploys — prefer a DB-backed redemption table when that matters.
 */

const usageByCode = new Map<string, number>();

export function getSignUpCodeUsage(code: string): number {
  return usageByCode.get(code) ?? 0;
}

export function incrementSignUpCodeUsage(code: string): number {
  const next = getSignUpCodeUsage(code) + 1;
  usageByCode.set(code, next);
  return next;
}

/** Test helper */
export function clearSignUpCodeUsage(): void {
  usageByCode.clear();
}

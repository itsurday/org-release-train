export const SIZES = {} as Record<string, { accounts: number; opportunities: number }>;
export function generate(_options: { size: 'uat' | 'prod-like'; asOf: string }): {
  accounts: { name: string; seedKey: string }[];
  opportunities: {
    seedKey: string; accountSeedKey: string; stageName: string; amount: number;
    closeDate: string; lastCustomerTouch: string;
  }[];
} {
  throw new Error('not implemented');
}
export function isStale(
  _o: { stageName: string; closeDate: string; lastCustomerTouch: string },
  _asOf: string,
  _days: number,
): boolean {
  throw new Error('not implemented');
}

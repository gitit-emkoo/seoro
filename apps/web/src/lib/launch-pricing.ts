/** 출시 기념 할인 — 정가는 플랜 금액, 결제·표시 할인가 = 50% */
export const LAUNCH_DISCOUNT = {
  enabled: true,
  rate: 0.5,
  label: '출시 기념 50%',
} as const;

export function launchSaleAmount(listAmount: number): number {
  if (!LAUNCH_DISCOUNT.enabled) return listAmount;
  return Math.round(listAmount * LAUNCH_DISCOUNT.rate);
}

export function formatWon(amount: number): string {
  return `${amount.toLocaleString('ko-KR')}원`;
}

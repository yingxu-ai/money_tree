/** 分钟 → 可读时长：N分钟 / X小时Y分钟 / X天Y小时Z分钟 */
export function formatDurationMinutes(minutes?: number | null): string {
  if (minutes == null || Number.isNaN(Number(minutes))) return "—";
  const total = Math.max(0, Math.round(Number(minutes)));
  if (total < 60) return `${total}分钟`;

  const days = Math.floor(total / 1440);
  const hours = Math.floor((total % 1440) / 60);
  const mins = total % 60;

  if (days <= 0) {
    if (mins === 0) return `${hours}小时`;
    return `${hours}小时${mins}分钟`;
  }

  const parts: string[] = [`${days}天`];
  if (hours > 0) parts.push(`${hours}小时`);
  if (mins > 0) parts.push(`${mins}分钟`);
  return parts.join("");
}

/** 单件标准工时：Σ(工序数量 × 单位所需分钟) */
export function productCycleMinutes(
  steps?: Array<{ qty?: number | null; unit_minutes?: number | null }> | null,
): number | null {
  if (!steps?.length) return null;
  let sum = 0;
  for (const s of steps) {
    sum += Number(s.qty || 0) * Number(s.unit_minutes || 0);
  }
  return Math.round(sum * 1000) / 1000;
}

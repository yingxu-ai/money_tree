/** 展示用时间：2026-11-13 02:25:38（不要 ISO / 时区后缀） */

const ISO_DT =
  /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/;

export function isIsoDateTime(value: string): boolean {
  return ISO_DT.test(value);
}

export function formatDateTime(value: string | null | undefined, empty = "-"): string {
  if (value == null || value === "") return empty;
  const m = String(value).match(ISO_DT);
  if (m) return `${m[1]} ${m[2]}`;
  return String(value);
}

/** 递归把响应里的 ISO 时间字符串改成展示格式 */
export function normalizeDateTimesDeep<T>(data: T): T {
  if (data == null) return data;
  if (typeof data === "string") {
    return (isIsoDateTime(data) ? formatDateTime(data) : data) as T;
  }
  if (Array.isArray(data)) {
    return data.map((item) => normalizeDateTimesDeep(item)) as T;
  }
  if (typeof data === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
      out[key] = normalizeDateTimesDeep(value);
    }
    return out as T;
  }
  return data;
}

const money = new Intl.NumberFormat("zh-CN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatMoney(v: string | number | null | undefined): string {
  const n = typeof v === "number" ? v : Number(v ?? 0);
  return money.format(Number.isFinite(n) ? n : 0);
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

/** 以中国时区计算“今天”，避免服务器 UTC 时区导致日期偏差 */
export function todayCN(): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" }).format(new Date());
}

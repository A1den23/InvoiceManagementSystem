export const INVOICE_TYPES = [
  "数电发票（普通发票）",
  "数电发票（增值税专用发票）",
  "增值税电子普通发票",
  "增值税电子专用发票",
  "增值税普通发票（纸质）",
  "增值税专用发票（纸质）",
  "铁路电子客票",
  "航空运输电子客票行程单",
  "出租车/定额发票",
  "其他",
] as const;

export const CATEGORIES = [
  "餐饮",
  "交通",
  "住宿",
  "差旅",
  "办公用品",
  "通讯",
  "软件服务",
  "电子设备",
  "五金材料",
  "培训",
  "医疗",
  "其他",
] as const;

export const STATUSES = {
  pending: { label: "未报销", className: "bg-amber-50 text-amber-800 ring-amber-200" },
  reimbursed: { label: "已报销", className: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  none: { label: "无需报销", className: "bg-stone-100 text-stone-600 ring-stone-200" },
} as const;

export type InvoiceStatus = keyof typeof STATUSES;

export function isStatus(v: unknown): v is InvoiceStatus {
  return typeof v === "string" && v in STATUSES;
}

export const MAX_FILE_BYTES = 4 * 1024 * 1024;
export const ACCEPTED_MIME = ["application/pdf", "image/png", "image/jpeg", "image/webp"];

/** 记住上一次录入的报销人，新建发票时作为默认值 */
export const LAST_PERSON_COOKIE = "invoice_last_person";

// 从发票 PDF 识别出后即锁定、不允许手动修改的金额字段
export const AMOUNT_KEYS = ["amount", "tax_amount", "total_amount", "tax_rate"] as const;
export type AmountKey = (typeof AMOUNT_KEYS)[number];
export type LockedAmounts = Partial<Record<AmountKey, string>>;

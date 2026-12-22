import "server-only";
import { db } from "./db";
import { isStatus, type InvoiceStatus } from "./constants";

export type Invoice = {
  id: number;
  invoice_type: string;
  invoice_code: string;
  invoice_number: string;
  issue_date: string;
  seller_name: string;
  seller_tax_id: string;
  buyer_name: string;
  buyer_tax_id: string;
  item_name: string;
  amount: string;
  tax_amount: string;
  total_amount: string;
  tax_rate: string;
  category: string;
  status: InvoiceStatus;
  person: string;
  reimbursed_at: string | null;
  notes: string;
  created_at: Date;
  updated_at: Date;
};

export type InvoiceListItem = Invoice & { attachment_count: number };

export type AttachmentMeta = {
  id: number;
  invoice_id: number;
  filename: string;
  mime_type: string;
  size: number;
  created_at: Date;
};

/** 人员筛选中表示 “未指定报销人” 的取值 */
export const NO_PERSON = "__none__";

export type InvoiceFilters = {
  q?: string;
  person?: string;
  status?: string;
  category?: string;
  type?: string;
  from?: string;
  to?: string;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function parseFilters(sp: Record<string, string | string[] | undefined>): InvoiceFilters {
  const pick = (k: string) => {
    const v = sp[k];
    const s = (Array.isArray(v) ? v[0] : v)?.trim();
    return s ? s : undefined;
  };
  const from = pick("from");
  const to = pick("to");
  return {
    q: pick("q"),
    person: pick("person"),
    status: isStatus(pick("status")) ? pick("status") : undefined,
    category: pick("category"),
    type: pick("type"),
    from: from && DATE_RE.test(from) ? from : undefined,
    to: to && DATE_RE.test(to) ? to : undefined,
  };
}

type Sql = Awaited<ReturnType<typeof db>>;

// 注意：返回的是未执行的 SQL 片段，不能在 async 函数中返回（会被当作 thenable 直接执行）
function whereClause(sql: Sql, f: InvoiceFilters) {
  const conds = [sql`TRUE`];
  if (f.q) {
    const like = `%${f.q.replace(/[\\%_]/g, (m) => "\\" + m)}%`;
    conds.push(sql`(
      i.invoice_number ILIKE ${like} OR i.invoice_code ILIKE ${like}
      OR i.seller_name ILIKE ${like} OR i.buyer_name ILIKE ${like}
      OR i.item_name ILIKE ${like} OR i.notes ILIKE ${like} OR i.person ILIKE ${like}
    )`);
  }
  if (f.person) conds.push(sql`i.person = ${f.person === NO_PERSON ? "" : f.person}`);
  if (f.status) conds.push(sql`i.status = ${f.status}`);
  if (f.category) conds.push(sql`i.category = ${f.category}`);
  if (f.type) conds.push(sql`i.invoice_type = ${f.type}`);
  if (f.from) conds.push(sql`i.issue_date >= ${f.from}`);
  if (f.to) conds.push(sql`i.issue_date <= ${f.to}`);
  return conds.reduce((acc, c) => sql`${acc} AND ${c}`);
}

export const PAGE_SIZE = 20;

export async function listInvoices(f: InvoiceFilters, page: number) {
  const sql = await db();
  const where = whereClause(sql, f);
  const offset = (Math.max(1, page) - 1) * PAGE_SIZE;
  const [rows, [summary], ids] = await Promise.all([
    sql<InvoiceListItem[]>`
      SELECT i.*, (SELECT count(*)::int FROM attachments a WHERE a.invoice_id = i.id) AS attachment_count
      FROM invoices i WHERE ${where}
      ORDER BY i.issue_date DESC, i.id DESC
      LIMIT ${PAGE_SIZE} OFFSET ${offset}`,
    sql<{ count: number; total: string; tax: string }[]>`
      SELECT count(*)::int AS count,
             COALESCE(sum(i.total_amount), 0) AS total,
             COALESCE(sum(i.tax_amount), 0) AS tax
      FROM invoices i WHERE ${where}`,
    // 全部符合条件的 id，用于跨页 “选择全部”
    sql<{ id: number }[]>`SELECT i.id FROM invoices i WHERE ${where}`,
  ]);
  return { rows, ...summary, allIds: ids.map((r) => r.id) };
}

/** 某年每个月的发票张数（应用除日期外的其他筛选条件），用于月份快速筛选上的标记 */
export async function monthCounts(f: InvoiceFilters, year: number) {
  const sql = await db();
  const where = whereClause(sql, { ...f, from: `${year}-01-01`, to: `${year}-12-31` });
  const rows = await sql<{ month: number; count: number }[]>`
    SELECT extract(month FROM i.issue_date)::int AS month, count(*)::int AS count
    FROM invoices i WHERE ${where} GROUP BY 1`;
  return new Map(rows.map((r) => [r.month, r.count]));
}

export async function allInvoicesForExport(f: InvoiceFilters) {
  const sql = await db();
  const where = whereClause(sql, f);
  return sql<Invoice[]>`
    SELECT i.* FROM invoices i WHERE ${where}
    ORDER BY i.issue_date DESC, i.id DESC`;
}

export async function invoicesForBundle(ids: number[]) {
  const sql = await db();
  const [invoices, attachments] = await Promise.all([
    sql<Invoice[]>`
      SELECT * FROM invoices WHERE id = ANY(${ids}::bigint[])
      ORDER BY issue_date, id`,
    sql<Omit<AttachmentMeta, "created_at">[]>`
      SELECT id, invoice_id, filename, mime_type, size FROM attachments
      WHERE invoice_id = ANY(${ids}::bigint[]) ORDER BY id`,
  ]);
  return { invoices, attachments };
}

export async function getInvoice(id: number) {
  const sql = await db();
  const [invoice] = await sql<Invoice[]>`SELECT * FROM invoices WHERE id = ${id}`;
  if (!invoice) return null;
  const attachments = await sql<AttachmentMeta[]>`
    SELECT id, invoice_id, filename, mime_type, size, created_at
    FROM attachments WHERE invoice_id = ${id} ORDER BY id`;
  return { invoice, attachments };
}

export async function findDuplicate(code: string, number: string, excludeId?: number) {
  const sql = await db();
  const [row] = await sql<{ id: number }[]>`
    SELECT id FROM invoices
    WHERE invoice_code = ${code} AND invoice_number = ${number}
      AND id <> ${excludeId ?? 0}
    LIMIT 1`;
  return row?.id ?? null;
}

export async function getAttachment(id: number) {
  const sql = await db();
  const [row] = await sql<(AttachmentMeta & { data: Buffer })[]>`
    SELECT * FROM attachments WHERE id = ${id}`;
  return row ?? null;
}

function monthStart(year: number, month: number) {
  return `${year}-${String(month).padStart(2, "0")}-01`;
}

/** 选中月份时 [from, to) 为该月，否则为全年 */
export function periodRange(year: number, month?: number) {
  if (!month) return { from: `${year}-01-01`, to: `${year + 1}-01-01` };
  return {
    from: monthStart(year, month),
    to: month === 12 ? `${year + 1}-01-01` : monthStart(year, month + 1),
  };
}

export async function getDashboard(year: number, month?: number, person?: string) {
  const sql = await db();
  const yearRange = periodRange(year);
  const { from, to } = periodRange(year, month);
  // 选中人员时，所有统计都只算这个人的发票
  const p = person === undefined ? sql`` : sql`AND person = ${person === NO_PERSON ? "" : person}`;
  const [[periodSum], monthly, categories, [outstanding], recent, years, people] = await Promise.all([
    sql<{ count: number; total: string; tax: string; reimbursed_count: number; reimbursed_total: string }[]>`
      SELECT count(*)::int AS count, COALESCE(sum(total_amount),0) AS total, COALESCE(sum(tax_amount),0) AS tax,
             count(*) FILTER (WHERE status = 'reimbursed')::int AS reimbursed_count,
             COALESCE(sum(total_amount) FILTER (WHERE status = 'reimbursed'), 0) AS reimbursed_total
      FROM invoices WHERE issue_date >= ${from} AND issue_date < ${to} ${p}`,
    sql<{ month: number; count: number; total: string }[]>`
      SELECT extract(month FROM issue_date)::int AS month, count(*)::int AS count, sum(total_amount) AS total
      FROM invoices WHERE issue_date >= ${yearRange.from} AND issue_date < ${yearRange.to} ${p}
      GROUP BY 1 ORDER BY 1`,
    sql<{ category: string; count: number; total: string }[]>`
      SELECT category, count(*)::int AS count, sum(total_amount) AS total
      FROM invoices WHERE issue_date >= ${from} AND issue_date < ${to} ${p}
      GROUP BY 1 ORDER BY sum(total_amount) DESC`,
    sql<{ pending_count: number; pending_total: string }[]>`
      SELECT count(*) FILTER (WHERE status = 'pending')::int AS pending_count,
             COALESCE(sum(total_amount) FILTER (WHERE status = 'pending'), 0) AS pending_total
      FROM invoices WHERE TRUE ${p}`,
    month
      ? sql<Invoice[]>`
          SELECT * FROM invoices WHERE issue_date >= ${from} AND issue_date < ${to} ${p}
          ORDER BY issue_date DESC, id DESC LIMIT 10`
      : sql<Invoice[]>`SELECT * FROM invoices WHERE TRUE ${p} ORDER BY created_at DESC LIMIT 6`,
    sql<{ year: number }[]>`
      SELECT DISTINCT extract(year FROM issue_date)::int AS year FROM invoices ORDER BY 1 DESC`,
    // 每个人的待报销金额（不受人员筛选影响），按金额从高到低
    sql<{ person: string; count: number; pending_count: number; pending_total: string }[]>`
      SELECT person, count(*)::int AS count,
             count(*) FILTER (WHERE status = 'pending')::int AS pending_count,
             COALESCE(sum(total_amount) FILTER (WHERE status = 'pending'), 0) AS pending_total
      FROM invoices GROUP BY person
      ORDER BY COALESCE(sum(total_amount) FILTER (WHERE status = 'pending'), 0) DESC, count(*) DESC`,
  ]);
  return { periodSum, monthly, categories, outstanding, recent, years: years.map((y) => y.year), people };
}

export async function categoryOptions(): Promise<string[]> {
  const sql = await db();
  const rows = await sql<{ category: string }[]>`
    SELECT category FROM invoices GROUP BY category ORDER BY count(*) DESC`;
  return rows.map((r) => r.category);
}

/** 已使用过的报销人，按使用次数排序（不含空值） */
export async function personOptions(): Promise<string[]> {
  const sql = await db();
  const rows = await sql<{ person: string }[]>`
    SELECT person FROM invoices WHERE person <> '' GROUP BY person ORDER BY count(*) DESC, person`;
  return rows.map((r) => r.person);
}

import "server-only";
import type { Sql } from "postgres";
import { AMOUNT_KEYS, type LockedAmounts } from "./constants";
import { extractPdfText, parseInvoiceText } from "./parse-invoice";

/**
 * 依次解析 PDF，取第一张识别出价税合计的发票的金额字段。
 * 这些字段以 PDF 为准、不允许手动修改；没有可识别的 PDF 时返回 null（金额可手动填写）。
 */
export async function amountsFromPdfs(pdfs: Uint8Array[]): Promise<LockedAmounts | null> {
  for (const pdf of pdfs) {
    try {
      // 复制一份，避免 pdf.js 转移（detach）调用方的缓冲区
      const fields = parseInvoiceText(await extractPdfText(new Uint8Array(pdf)));
      if (!fields.total_amount) continue;
      const out: LockedAmounts = {};
      for (const k of AMOUNT_KEYS) if (fields[k]) out[k] = fields[k];
      return out;
    } catch {
      // 不是发票或解析失败：看下一个
    }
  }
  return null;
}

/** 已保存发票的 PDF 附件内容，最早上传的在前 */
export async function storedPdfs(sql: Sql, invoiceId: number): Promise<Buffer[]> {
  const rows = await sql<{ data: Buffer }[]>`
    SELECT data FROM attachments
    WHERE invoice_id = ${invoiceId} AND mime_type = 'application/pdf'
    ORDER BY id`;
  return rows.map((r) => r.data);
}

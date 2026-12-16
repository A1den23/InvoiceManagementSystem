import "server-only";
import type { Sql } from "postgres";
import { AMOUNT_KEYS, type AmountKey, type LockedAmounts } from "./constants";
import { extractPdfText, parseInvoiceText } from "./parse-invoice";

export type PdfAmounts = {
  /** 已交叉核对、锁定不可修改的金额字段 */
  locked: LockedAmounts;
  /** 识别出但未通过核对的字段：可修改，需对照 PDF 确认 */
  unverified: AmountKey[];
};

/**
 * 依次解析 PDF，取第一张有已核对金额的发票（都没有时取第一张识别出价税合计的，用于提示）。
 * 没有可识别的发票 PDF 时返回 null（金额照常手动填写）。
 */
export async function amountsFromPdfs(pdfs: Uint8Array[]): Promise<PdfAmounts | null> {
  let first: PdfAmounts | null = null;
  for (const pdf of pdfs) {
    try {
      // 复制一份，避免 pdf.js 转移（detach）调用方的缓冲区
      const fields = parseInvoiceText(await extractPdfText(new Uint8Array(pdf)));
      if (!fields.total_amount) continue;
      const verified = new Set(fields.verified ?? []);
      const result: PdfAmounts = { locked: {}, unverified: [] };
      for (const k of AMOUNT_KEYS) {
        if (!fields[k]) continue;
        if (verified.has(k)) result.locked[k] = fields[k];
        else result.unverified.push(k);
      }
      if (Object.keys(result.locked).length) return result;
      first ??= result;
    } catch {
      // 不是发票或解析失败：看下一个
    }
  }
  return first;
}

/** 已保存发票的 PDF 附件内容，最早上传的在前 */
export async function storedPdfs(sql: Sql, invoiceId: number): Promise<Buffer[]> {
  const rows = await sql<{ data: Buffer }[]>`
    SELECT data FROM attachments
    WHERE invoice_id = ${invoiceId} AND mime_type = 'application/pdf'
    ORDER BY id`;
  return rows.map((r) => r.data);
}

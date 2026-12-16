// 从发票 PDF 提取的文本中尽力识别关键字段（数电发票 / 增值税电子发票）。
// 识别不到的字段留空，由用户在表单里补全。

import type { AmountKey } from "./constants";

export type ParsedInvoice = {
  invoice_type?: string;
  invoice_code?: string;
  invoice_number?: string;
  issue_date?: string;
  buyer_name?: string;
  buyer_tax_id?: string;
  seller_name?: string;
  seller_tax_id?: string;
  item_name?: string;
  amount?: string;
  tax_amount?: string;
  total_amount?: string;
  tax_rate?: string;
  category?: string;
  /** 通过交叉核对、可以放心锁定的金额字段（见 verifyAmounts） */
  verified?: AmountKey[];
};

const NUM = String.raw`-?\d[\d,]*(?:\.\d{1,2})?`;

function toAmount(s?: string): string | undefined {
  if (!s) return undefined;
  const n = Number(s.replace(/,/g, ""));
  return Number.isFinite(n) ? n.toFixed(2) : undefined;
}

function pad(n: string) {
  return n.padStart(2, "0");
}

const CATEGORY_HINTS: [RegExp, string][] = [
  [/餐饮|餐费|食品|饮料|酒(?!店)/, "餐饮"],
  [/住宿|酒店|宾馆/, "住宿"],
  [/铁路|客运|运输服务|旅客|交通|出租|网约车|机票|航空|燃油|过路|停车/, "交通"],
  [/电信|通信|通讯|话费|宽带|流量/, "通讯"],
  [/软件|信息技术|技术服务|云服务|互联网/, "软件服务"],
  [/计算机|电子(?!商务)|手机|显示器|数码/, "电子设备"],
  [
    /五金|金属制品|轴承|机床|橡胶制品|塑料制品|化学合成材料|胶粘|紧固件|螺丝|螺栓|螺母|螺钉|垫圈|弹簧|密封|工具|刀具|量具|模具|磨具|钢材|铝材|型材|管件|阀门|链条|齿轮|电线|电缆/,
    "五金材料",
  ],
  [/办公|文具|纸|印刷|耗材/, "办公用品"],
  [/培训|教育|考试|会议/, "培训"],
  [/医疗|药|诊/, "医疗"],
];

export function guessCategory(text: string): string | undefined {
  for (const [re, cat] of CATEGORY_HINTS) if (re.test(text)) return cat;
  return undefined;
}

export function parseInvoiceText(raw: string): ParsedInvoice {
  // 逐行去掉空白（PDF 抽出的中文常被拆成 “发 票 号 码”），保留换行作为行边界
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.replace(/[\s\u3000]+/g, ""))
    .filter(Boolean);
  const t = lines.join("\n");
  const r: ParsedInvoice = {};

  // 发票类型
  if (/铁路电子客票/.test(t)) r.invoice_type = "铁路电子客票";
  else if (/航空运输电子客票行程单/.test(t)) r.invoice_type = "航空运输电子客票行程单";
  else if (/电子发票[（(]增值税专用发票[）)]/.test(t)) r.invoice_type = "数电发票（增值税专用发票）";
  else if (/电子发票[（(]普通发票[）)]/.test(t)) r.invoice_type = "数电发票（普通发票）";
  else if (/增值税电子专用发票/.test(t)) r.invoice_type = "增值税电子专用发票";
  else if (/增值税电子普通发票/.test(t)) r.invoice_type = "增值税电子普通发票";
  else if (/增值税专用发票/.test(t)) r.invoice_type = "增值税专用发票（纸质）";
  else if (/增值税普通发票/.test(t)) r.invoice_type = "增值税普通发票（纸质）";

  const code = t.match(/发票代码[:：]?(\d{10,12})/);
  if (code) r.invoice_code = code[1];

  const number = t.match(/发票号码[:：]?(\d{8,20})/);
  if (number) r.invoice_number = number[1];

  const date =
    t.match(/开票日期[:：]?(\d{4})年(\d{1,2})月(\d{1,2})日/) ??
    t.match(/开票日期[:：]?(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/) ??
    t.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
  if (date) r.issue_date = `${date[1]}-${pad(date[2])}-${pad(date[3])}`;

  // 名称：先出现的是购买方，后出现的是销售方；税号按位置归属到它前面最近的名称
  const stop = "(?=名称|统一社会信用代码|纳税人识别号|地址|开户行|电话|项目名称|货物或应税|规格型号|密码区|销售方|购买方|\\n|$)";
  const nameMatches = [...t.matchAll(new RegExp(`名称[:：]([^:：\\n]{2,60}?)${stop}`, "g"))]
    .map((m) => ({
      index: m.index ?? 0,
      // 旧版发票竖排的“购买方/销售方”字样会混进名称末尾
      name: m[1].replace(/[购买销售方]{1,2}$/, "").replace(/(公司|厂|店|部|中心|商行|工作室|[）)])[下载次数]{1,4}$/, "$1"),
    }))
    .filter((n) => n.name.length >= 2 && !/^(项目|货物|规格)/.test(n.name));
  let taxMatches = [...t.matchAll(/(?:统一社会信用代码\/纳税人识别号|纳税人识别号)[:：]?([0-9A-Z]{15,20})/g)];
  if (taxMatches.length < 2) {
    // 税号可能折行、与标签不在同一行：按统一社会信用代码格式（18 位）在全文中查找
    // 在保留空格的原文中查找，避免同一行两个税号粘连；位置换算回压缩文本，用于和名称对应
    const uscc = [...raw.matchAll(/(?<![0-9A-Z])([0-9A-HJ-NP-RTUWXY]{2}\d{6}[0-9A-HJ-NP-RTUWXY]{10})(?![0-9A-Z])/g)];
    if (uscc.length > taxMatches.length) {
      let from = 0;
      taxMatches = uscc.map((m) => {
        const index = t.indexOf(m[1], from);
        from = index + m[1].length;
        return Object.assign([m[0], m[1]] as unknown as RegExpExecArray, { index });
      });
    }
  }
  const parties = nameMatches.slice(0, 2).map((n, i, arr) => {
    let taxId: string | undefined;
    if (taxMatches.length >= 2) {
      // 两方税号都在：按出现顺序对应（数电发票购买方在左、销售方在右，同一行内左先右后）
      taxId = taxMatches[i]?.[1];
    } else {
      // 只有一个税号（通常购买方为个人）：归属到它前面最近的名称
      const end = arr[i + 1]?.index ?? Infinity;
      taxId = taxMatches.find((m) => (m.index ?? 0) > n.index && (m.index ?? 0) < end)?.[1];
    }
    return { name: n.name, taxId };
  });
  if (parties[0]) {
    r.buyer_name = parties[0].name;
    r.buyer_tax_id = parties[0].taxId;
  }
  if (parties[1]) {
    r.seller_name = parties[1].name;
    r.seller_tax_id = parties[1].taxId;
  }

  // 价税合计（小写）
  const total =
    t.match(new RegExp(`[（(]小写[）)][:：]?[¥￥]?(${NUM})`)) ??
    t.match(new RegExp(`价税合计.{0,40}?[¥￥](${NUM})`));
  if (total) r.total_amount = toAmount(total[1]);

  // 合计 ¥金额 ¥税额（免税时税额为 ***）
  const sum = t.match(new RegExp(`合计[¥￥](${NUM})[¥￥]?(${NUM}|\\*+)`));
  if (sum) {
    r.amount = toAmount(sum[1]);
    r.tax_amount = /^\*+$/.test(sum[2]) ? "0.00" : toAmount(sum[2]);
  }

  if (r.total_amount && r.tax_amount && !r.amount) {
    r.amount = (Number(r.total_amount) - Number(r.tax_amount)).toFixed(2);
  }
  // 税率在原始文本中匹配（压缩空白后数字会粘连）
  const rate = raw.match(/(?<![\d.])(\d{1,2}(?:\.\d)?)\s*%/);
  if (rate) r.tax_rate = `${rate[1]}%`;
  else if (/免税|不征税/.test(t)) r.tax_rate = "免税";

  if (r.total_amount && !r.amount && !r.tax_amount) {
    // 没找到 “合计” 行：按税率从价税合计反推
    const pct = rate ? Number(rate[1]) : 0;
    const amount = Math.round((Number(r.total_amount) / (1 + pct / 100)) * 100) / 100;
    r.amount = amount.toFixed(2);
    r.tax_amount = (Number(r.total_amount) - amount).toFixed(2);
  }

  // 项目名称：形如 *餐饮服务*餐饮服务
  const rawLines = raw.split(/\r?\n/).filter((l) => l.trim());
  const itemLine = rawLines.findIndex((l) => /\*[^*\d¥￥]{1,20}\*/.test(l.replace(/\s+/g, "")));
  if (itemLine >= 0) {
    // 原始行里各列以空格分隔：项目名称取到第一个空格为止，避免带上规格型号、单位等
    const rawItem = rawLines[itemLine].match(/\*\s*[^*\d¥￥]{1,20}?\s*\*\S+/);
    const compact = (rawItem?.[0] ?? "").replace(/\s+/g, "");
    const item = compact.match(/^\*([^*]+)\*([^*¥￥]*?)(?=\d+(?:\.\d+)?$|[¥￥]|$)/);
    if (item) {
      let name = `*${item[1]}*${item[2]}`;
      // 项目名称过长会折到下一行（如 “技术服务” + “费”）
      const next = rawLines[itemLine + 1]?.trim();
      if (next && /^[\u4e00-\u9fa5A-Za-z（）()]{1,15}$/.test(next) && !/合计|价税|备注|小计|规格|单位/.test(next)) {
        name += next;
      }
      r.item_name = name;
    }
  }

  const verified = verifyAmounts(r, t, raw, !!sum);
  if (verified.length) r.verified = verified;

  r.category = guessCategory(r.item_name ?? "") ?? guessCategory(r.invoice_type ?? "") ?? guessCategory(r.seller_name ?? "");

  for (const k of Object.keys(r) as (keyof ParsedInvoice)[]) {
    if (r[k] === undefined || r[k] === "") delete r[k];
  }
  return r;
}

const UPPER_DIGITS: Record<string, number> = { 零: 0, 壹: 1, 贰: 2, 叁: 3, 肆: 4, 伍: 5, 陆: 6, 柒: 7, 捌: 8, 玖: 9 };
const UPPER_CHARS = "零壹贰叁肆伍陆柒捌玖拾佰仟万亿圆元角分整正负";

/** 大写金额（如 “壹拾捌圆玖角贰分”“贰佰圆整”）转为分；无法解析时返回 null */
export function upperAmountToCents(text: string): number | null {
  let s = text.replace(/[整正]$/, "");
  const negative = s.startsWith("负");
  if (negative) s = s.slice(1);
  const m = s.match(/^([^圆元]*)[圆元](.*)$/);
  const intPart = m ? m[1] : "";
  const frac = m ? m[2] : s;
  if (!m && !/[角分]/.test(s)) return null;
  if (!/^[零壹贰叁肆伍陆柒捌玖角分]*$/.test(frac)) return null;

  let total = 0, section = 0, digit = 0;
  for (const ch of intPart) {
    if (ch in UPPER_DIGITS) digit = UPPER_DIGITS[ch];
    else if (ch === "拾") { section += (digit || 1) * 10; digit = 0; }
    else if (ch === "佰") { section += digit * 100; digit = 0; }
    else if (ch === "仟") { section += digit * 1000; digit = 0; }
    else if (ch === "万") { total += (section + digit) * 10000; section = digit = 0; }
    else if (ch === "亿") { total = (total + section + digit) * 1e8; section = digit = 0; }
    else return null;
  }
  const yuan = total + section + digit;
  const jiao = frac.match(/([零壹贰叁肆伍陆柒捌玖])角/);
  const fen = frac.match(/([零壹贰叁肆伍陆柒捌玖])分/);
  const cents = yuan * 100 + (jiao ? UPPER_DIGITS[jiao[1]] * 10 : 0) + (fen ? UPPER_DIGITS[fen[1]] : 0);
  return negative ? -cents : cents;
}

const toCents = (s?: string) => (s === undefined ? NaN : Math.round(Number(s) * 100));

/**
 * 交叉核对识别出的金额，只返回确定无误的字段：
 * - 价税合计：与大写金额一致
 * - 金额、税额：直接读自 “合计” 行（非推算），且金额 + 税额 = 已核对的价税合计
 * - 税率：发票上只出现一种税率，且与金额、税额吻合（免税时税额为 0）
 */
function verifyAmounts(r: ParsedInvoice, t: string, raw: string, fromSumRow: boolean): AmountKey[] {
  const out: AmountKey[] = [];
  const upper = t.match(new RegExp(`[（(]大写[）)][:：]?[^${UPPER_CHARS}\n]{0,3}([${UPPER_CHARS}]+)`));
  const upperCents = upper ? upperAmountToCents(upper[1]) : null;
  if (r.total_amount === undefined || upperCents === null || upperCents !== toCents(r.total_amount)) return out;
  out.push("total_amount");

  if (!fromSumRow || r.amount === undefined || r.tax_amount === undefined) return out;
  if (toCents(r.amount) + toCents(r.tax_amount) !== toCents(r.total_amount)) return out;
  out.push("amount", "tax_amount");

  const rates = new Set([...raw.matchAll(/(?<![\d.])(\d{1,2}(?:\.\d)?)\s*%/g)].map((m) => Number(m[1])));
  if (rates.size === 1 && r.tax_rate === `${[...rates][0]}%`) {
    // 多行明细各自计税、四舍五入，允许少量误差
    const expected = (Number(r.amount) * [...rates][0]) / 100;
    if (Math.abs(expected - Number(r.tax_amount)) <= 0.1) out.push("tax_rate");
  } else if (rates.size === 0 && r.tax_rate === "免税" && toCents(r.tax_amount) === 0) {
    out.push("tax_rate");
  }
  return out;
}

type PositionedText = { str: string; x: number; y: number; h: number };

/** 按坐标把文字片段重组为行：数电发票的标签和值分属两层，按原始顺序提取会错位 */
/**
 * 找出竖排文字（如发票边上的 “购买方信息”“下载次数”）：同一 x 上纵向排列的单个汉字，
 * 不去掉的话会被并入同一高度的那一行，比如销售方名称末尾多出 “载” 字。
 */
function verticalColumnItems(items: PositionedText[]): Set<PositionedText> {
  const singles = items.filter((it) => /^[\u4e00-\u9fa5]$/.test(it.str.trim()));
  const out = new Set<PositionedText>();
  for (const a of singles) {
    if (out.has(a)) continue;
    const column = singles
      .filter((b) => Math.abs(b.x - a.x) < Math.max(1, a.h * 0.2))
      .sort((p, q) => q.y - p.y);
    // 相邻字的间距不超过约两个字高，才算一列竖排文字
    const runs: PositionedText[][] = [];
    for (const it of column) {
      const run = runs.at(-1);
      if (run && run.at(-1)!.y - it.y <= Math.max(it.h, 1) * 2.2) run.push(it);
      else runs.push([it]);
    }
    for (const run of runs) if (run.length >= 3) run.forEach((it) => out.add(it));
  }
  return out;
}

export function itemsToLines(items: PositionedText[]): string {
  const vertical = verticalColumnItems(items);
  const sorted = items
    .filter((it) => it.str.trim() && !vertical.has(it))
    .sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: { y: number; h: number; items: PositionedText[] }[] = [];
  for (const it of sorted) {
    const line = lines.at(-1);
    // 同一行的标签与值字号不同时，基线可能相差约 1/3 字高；发票行距远大于此
    const tol = Math.max(0.5, 0.4 * Math.min(it.h || 1, line?.h || 1));
    if (line && Math.abs(line.y - it.y) <= tol) line.items.push(it);
    else lines.push({ y: it.y, h: it.h, items: [it] });
  }
  return lines
    .map((l) => l.items.sort((a, b) => a.x - b.x).map((it) => it.str).join(" "))
    .join("\n");
}

export async function extractPdfText(data: Uint8Array): Promise<string> {
  const { getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(data);
  const pages: string[] = [];
  for (let i = 1; i <= Math.min(pdf.numPages, 3); i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const items: PositionedText[] = [];
    for (const it of content.items) {
      if (!("str" in it)) continue;
      // 跳过旋转的文字（如侧边竖排的 “下载次数”）
      if (Math.abs(it.transform[1]) > 0.01 || Math.abs(it.transform[2]) > 0.01) continue;
      items.push({ str: it.str, x: it.transform[4], y: it.transform[5], h: it.height || Math.abs(it.transform[3]) });
    }
    pages.push(itemsToLines(items));
  }
  return pages.join("\n");
}

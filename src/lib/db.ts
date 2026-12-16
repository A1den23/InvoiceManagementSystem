import "server-only";
import postgres from "postgres";
import { connection } from "next/server";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS invoices (
  id              SERIAL PRIMARY KEY,
  invoice_type    TEXT NOT NULL,
  invoice_code    TEXT NOT NULL DEFAULT '',
  invoice_number  TEXT NOT NULL,
  issue_date      DATE NOT NULL,
  seller_name     TEXT NOT NULL DEFAULT '',
  seller_tax_id   TEXT NOT NULL DEFAULT '',
  buyer_name      TEXT NOT NULL DEFAULT '',
  buyer_tax_id    TEXT NOT NULL DEFAULT '',
  item_name       TEXT NOT NULL DEFAULT '',
  amount          NUMERIC(14,2) NOT NULL DEFAULT 0,
  tax_amount      NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_amount    NUMERIC(14,2) NOT NULL DEFAULT 0,
  tax_rate        TEXT NOT NULL DEFAULT '',
  category        TEXT NOT NULL DEFAULT '其他',
  status          TEXT NOT NULL DEFAULT 'pending',
  reimbursed_at   DATE,
  notes           TEXT NOT NULL DEFAULT '',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS invoices_code_number_key ON invoices (invoice_code, invoice_number);
CREATE INDEX IF NOT EXISTS invoices_issue_date_idx ON invoices (issue_date DESC);
CREATE TABLE IF NOT EXISTS attachments (
  id          SERIAL PRIMARY KEY,
  invoice_id  INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  filename    TEXT NOT NULL,
  mime_type   TEXT NOT NULL,
  size        INTEGER NOT NULL,
  data        BYTEA NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS attachments_invoice_idx ON attachments (invoice_id);
-- 报销人（为空表示未指定）
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS person TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS invoices_person_idx ON invoices (person);
-- 已移除 “报销中” 状态：旧数据归为 “未报销”
UPDATE invoices SET status = 'pending' WHERE status = 'submitted';
`;

type Sql = postgres.Sql;

const globalForDb = globalThis as unknown as {
  __sql?: Sql;
  __schemaReady?: Promise<void>;
};

function connectionString() {
  const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
  if (!url) {
    throw new Error(
      "未配置数据库：请设置环境变量 DATABASE_URL（或 POSTGRES_URL）",
    );
  }
  return url;
}

function client(): Sql {
  if (!globalForDb.__sql) {
    globalForDb.__sql = postgres(connectionString(), {
      max: 5,
      idle_timeout: 20,
      // 兼容 Neon / PgBouncer 等事务级连接池
      prepare: false,
      // DATE 列直接以 'YYYY-MM-DD' 字符串返回，避免时区换算
      types: {
        date: {
          to: 1082,
          from: [1082],
          serialize: (x: string) => x,
          parse: (x: string) => x,
        },
      },
      onnotice: () => {},
    });
  }
  return globalForDb.__sql;
}

async function ensureSchema(sql: Sql) {
  // 首次访问时自动建表；用 advisory lock 避免多个函数实例并发建表冲突
  await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(84212001)`;
    await tx.unsafe(SCHEMA);
  });
}

export async function db(): Promise<Sql> {
  // 所有数据都依赖请求时读取，禁止在构建时预渲染
  await connection();
  const sql = client();
  if (!globalForDb.__schemaReady) {
    globalForDb.__schemaReady = ensureSchema(sql).catch((err) => {
      globalForDb.__schemaReady = undefined;
      throw err;
    });
  }
  await globalForDb.__schemaReady;
  return sql;
}

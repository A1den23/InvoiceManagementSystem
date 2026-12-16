import { STATUSES, type InvoiceStatus } from "@/lib/constants";

export function StatusBadge({ status }: { status: InvoiceStatus }) {
  const s = STATUSES[status] ?? STATUSES.pending;
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${s.className}`}>
      {s.label}
    </span>
  );
}

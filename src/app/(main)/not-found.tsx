import Link from "next/link";

export default function NotFound() {
  return (
    <div className="py-24 text-center">
      <h1 className="text-lg font-medium">找不到这张发票</h1>
      <Link href="/invoices" className="btn-secondary mt-4">返回列表</Link>
    </div>
  );
}

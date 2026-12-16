import Link from "next/link";
import { Nav } from "@/components/nav";
import { logout } from "../actions";

export default function MainLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-stone-200 bg-paper/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4">
          <Link href="/" className="flex items-center gap-2 font-semibold">
            <span className="flex size-7 items-center justify-center rounded-md bg-ink">
              <svg viewBox="0 0 32 32" className="size-5" aria-hidden>
                <path d="M9 7h14v18l-2.3-1.6L18.3 25 16 23.4 13.7 25l-2.4-1.6L9 25z" fill="#f7f6f3" />
                <path d="M12 12h8M12 15.5h8M12 19h5" stroke="#b4232a" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </span>
            <span className="hidden sm:inline">发票夹</span>
          </Link>
          <Nav />
          <div className="ml-auto flex items-center gap-2">
            <Link href="/invoices/new" className="btn-primary py-1.5">
              <span aria-hidden>＋</span> 录入发票
            </Link>
            <form action={logout}>
              <button type="submit" className="btn px-2 py-1.5 text-stone-500 hover:text-ink" title="退出登录">
                退出
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:py-8">{children}</main>
    </div>
  );
}

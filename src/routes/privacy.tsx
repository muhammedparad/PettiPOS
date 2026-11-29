import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { Logo } from "@/components/sello/Logo";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy — PettiPOS" },
      { name: "description", content: "How PettiPOS collects, protects, and isolates shop data." },
    ],
  }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-[#16022e] text-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 h-16">
          <Logo theme="dark" markSize={30} textSize="text-lg" />
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm text-purple-200 hover:text-white"
          >
            <ArrowLeft className="size-4" />
            Back to Home
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-6 py-12 space-y-6">
        <h1 className="text-3xl font-extrabold tracking-tight">Privacy Policy</h1>
        <p className="text-sm text-slate-500">Last updated: November 2026</p>
        <section className="space-y-3 text-sm leading-relaxed text-slate-700">
          <p>
            PettiPOS (&ldquo;we&rdquo;, &ldquo;our&rdquo;) provides multi-tenant point-of-sale and
            inventory software for retail shops. We collect only the account details needed to
            create and verify your shop account (name, email address, phone number, and selected
            plan) along with the shop catalog, sales, and customer records you enter.
          </p>
          <h2 className="text-lg font-bold text-slate-900 pt-2">Data Isolation & Security</h2>
          <p>
            Authentication sessions are stored in server-managed httpOnly cookies. Shop operational
            data in cloud plans is isolated per tenant using PostgreSQL Row-Level Security (RLS).
            Free/Preview local mode stores operational records locally in your browser&apos;s
            IndexedDB.
          </p>
          <h2 className="text-lg font-bold text-slate-900 pt-2">Cookies & Retention</h2>
          <p>
            PettiPOS uses strictly necessary session cookies for authentication. We do not sell
            merchant or customer data to third parties. Account deletion removes your authentication
            record and owned shop data.
          </p>
        </section>
      </main>
    </div>
  );
}

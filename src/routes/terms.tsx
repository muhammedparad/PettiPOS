import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { Logo } from "@/components/sello/Logo";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of Service — PettiPOS" },
      { name: "description", content: "Terms of Service for using the PettiPOS platform." },
    ],
  }),
  component: TermsPage,
});

function TermsPage() {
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
        <h1 className="text-3xl font-extrabold tracking-tight">Terms of Service</h1>
        <p className="text-sm text-slate-500">Last updated: November 2026</p>
        <section className="space-y-3 text-sm leading-relaxed text-slate-700">
          <p>
            By creating a PettiPOS account, you agree to provide accurate shop registration details
            and to use the service only for lawful retail and billing operations.
          </p>
          <h2 className="text-lg font-bold text-slate-900 pt-2">Account Approval & Plans</h2>
          <p>
            New registrations may require Super Admin review before cloud shop creation is enabled.
            Starter Free and Preview modes store operational records in local browser storage; Pro
            and Business plans enable cloud database storage and synchronization according to active
            subscription limits.
          </p>
          <h2 className="text-lg font-bold text-slate-900 pt-2">Availability & Liability</h2>
          <p>
            You are responsible for maintaining backups or exporting records as needed and keeping
            your account credentials secure. We reserve the right to suspend or remove accounts that
            abuse platform resources.
          </p>
        </section>
      </main>
    </div>
  );
}

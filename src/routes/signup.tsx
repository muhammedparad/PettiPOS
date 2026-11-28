import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, Loader2, Lock, Mail, MailCheck, Phone, Sparkles, User } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AuthLayout, Field } from "@/components/sello/AuthLayout";
import { errorCode, errorMessage, fieldOf } from "@/lib/errors";
import { usePublicPlans, useSession } from "@/lib/hooks/queries";
import { authService, platformService } from "@/lib/services";

export const Route = createFileRoute("/signup")({
  head: () => ({
    meta: [
      { title: "Create your account — PettiPOS" },
      { name: "description", content: "Create a PettiPOS account and start selling in minutes." },
      { property: "og:title", content: "Create your account — PettiPOS" },
      { property: "og:description", content: "Start selling in minutes with PettiPOS." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { plan?: string | undefined } =>
    typeof s["plan"] === "string" ? { plan: s["plan"] } : {},
  component: SignUp,
});

function SignUp() {
  const { setSession } = useSession();
  const { data: plans } = usePublicPlans();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const search = Route.useSearch();
  const selectedPlan = plans?.find((p) => p.slug === search.plan) ?? plans?.[0];

  const [f, setF] = useState({ name: "", email: "", phone: "", password: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Partial<typeof f>>({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const er: Partial<typeof f> = {};
    const trimmedPhone = f.phone.trim();
    if (!f.name.trim()) er.name = "Enter your name";
    if (!/^\S+@\S+\.\S+$/.test(f.email)) er.email = "Enter a valid email address";
    if (!trimmedPhone) er.phone = "Enter your phone number";
    else if (!/^[0-9+() -]{6,20}$/.test(trimmedPhone)) er.phone = "Enter a valid phone number";
    if (f.password.length < 6) er.password = "Use at least 6 characters";
    setErrors(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      const res = await authService.signUp({
        name: f.name.trim(),
        email: f.email,
        phone: trimmedPhone,
        password: f.password,
        planSlug: selectedPlan?.slug ?? search.plan,
      });
      if (res.needsConfirmation || !res.session) return setSent(true);
      qc.clear();
      setSession(res.session);
      const ctx = await platformService.accountContext();
      if (ctx?.profile.isSuperAdmin) {
        navigate({ to: "/admin" });
      } else if (ctx?.profile.approvalStatus === "approved") {
        navigate({ to: res.session.membership ? "/sell" : "/setup" });
      } else {
        navigate({ to: "/pending" });
      }
    } catch (err) {
      const code = errorCode(err);
      const field = fieldOf(err);
      if (code === "AUTH_USER_EXISTS" || field === "email") setErrors({ email: errorMessage(err) });
      else if (code === "AUTH_WEAK_PASSWORD" || field === "password")
        setErrors({ password: errorMessage(err) });
      else if (field === "phone") setErrors({ phone: errorMessage(err) });
      else if (field === "name") setErrors({ name: errorMessage(err) });
      else toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <AuthLayout
        title="Confirm your email"
        subtitle={`We sent a confirmation link to ${f.email}. Open it to finish creating your account.`}
        panelTitle="Start Selling Today"
        panelSubtitle="Set up your shop catalog and take your first payment in under a minute."
        panelActionLabel="Sign In"
        panelActionTo="/signin"
      >
        <div className="mb-6 grid size-14 place-items-center rounded-2xl bg-purple-100 text-[#6302D1] animate-pop">
          <MailCheck className="size-7" />
        </div>
        <Button
          size="xl"
          className="w-full h-12 rounded-xl bg-[#6302D1] hover:bg-[#5102ad] text-white"
          asChild
        >
          <Link to="/signin">Back to sign in</Link>
        </Button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Create Account"
      subtitle="Register your shop account to get started."
      panelTitle="Start Selling Today"
      panelSubtitle="Select your plan, register your account, and get approved to launch your store."
      panelActionLabel="Sign In"
      panelActionTo="/signin"
      footer={
        <p className="text-slate-500">
          Already have an account?{" "}
          <Link
            to="/signin"
            className="font-semibold text-[#6302D1] hover:text-[#5102ad] hover:underline"
          >
            Sign In
          </Link>
        </p>
      }
    >
      {selectedPlan && (
        <div className="mb-4 flex items-center justify-between rounded-xl border border-purple-200 bg-purple-50/70 px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2 font-semibold text-purple-900">
            <Sparkles className="size-3.5 text-[#6302D1] shrink-0" />
            <span>Plan: {selectedPlan.name}</span>
          </div>
          <Link to="/" className="font-medium text-[#6302D1] hover:underline">
            Change
          </Link>
        </div>
      )}

      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Your Name" error={errors.name}>
          <div className="group relative flex items-center">
            <User className="absolute left-3.5 size-4 text-slate-400 group-focus-within:text-[#6302D1] shrink-0 transition-colors pointer-events-none" />
            <Input
              autoFocus
              autoComplete="name"
              value={f.name}
              onChange={(e) => setF({ ...f, name: e.target.value })}
              placeholder="Shopkeeper Name"
              className="pl-10 h-12 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#6302D1] focus-visible:ring-2 focus-visible:ring-[#6302D1]/15 text-slate-900 transition-all"
            />
          </div>
        </Field>

        <Field label="Email" error={errors.email}>
          <div className="group relative flex items-center">
            <Mail className="absolute left-3.5 size-4 text-slate-400 group-focus-within:text-[#6302D1] shrink-0 transition-colors pointer-events-none" />
            <Input
              type="email"
              autoComplete="email"
              value={f.email}
              onChange={(e) => setF({ ...f, email: e.target.value })}
              placeholder="you@business.com"
              className="pl-10 h-12 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#6302D1] focus-visible:ring-2 focus-visible:ring-[#6302D1]/15 text-slate-900 transition-all"
            />
          </div>
        </Field>

        <Field label="Phone Number" error={errors.phone}>
          <div className="group relative flex items-center">
            <Phone className="absolute left-3.5 size-4 text-slate-400 group-focus-within:text-[#6302D1] shrink-0 transition-colors pointer-events-none" />
            <Input
              type="tel"
              autoComplete="tel"
              value={f.phone}
              onChange={(e) => setF({ ...f, phone: e.target.value })}
              placeholder="+91 98765 43210"
              className="pl-10 h-12 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#6302D1] focus-visible:ring-2 focus-visible:ring-[#6302D1]/15 text-slate-900 transition-all"
            />
          </div>
        </Field>

        <Field label="Password" error={errors.password} hint="At least 6 characters">
          <div className="group relative flex items-center">
            <Lock className="absolute left-3.5 size-4 text-slate-400 group-focus-within:text-[#6302D1] shrink-0 transition-colors pointer-events-none" />
            <Input
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              value={f.password}
              onChange={(e) => setF({ ...f, password: e.target.value })}
              placeholder="••••••••"
              className="pl-10 pr-10 h-12 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#6302D1] focus-visible:ring-2 focus-visible:ring-[#6302D1]/15 text-slate-900 transition-all"
            />
            <button
              type="button"
              onClick={() => setShowPassword((s) => !s)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-3 text-slate-400 hover:text-slate-600 p-1.5 rounded-lg transition-colors cursor-pointer"
            >
              {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </Field>

        <Button
          type="submit"
          size="xl"
          disabled={busy}
          className="w-full mt-2 h-12 rounded-xl bg-[#6302D1] hover:bg-[#5102ad] text-white font-semibold text-sm shadow-[0_6px_18px_rgba(99,2,209,0.28)] active:scale-[0.98] transition-all cursor-pointer"
        >
          {busy ? <Loader2 className="animate-spin size-4" /> : "Create Account"}
        </Button>
      </form>
    </AuthLayout>
  );
}

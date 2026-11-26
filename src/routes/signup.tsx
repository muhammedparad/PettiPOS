import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, Loader2, Lock, Mail, MailCheck, User } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AuthLayout, Field } from "@/components/sello/AuthLayout";
import { errorCode, errorMessage, fieldOf } from "@/lib/errors";
import { useSession } from "@/lib/hooks/queries";
import { authService } from "@/lib/services";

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
  component: SignUp,
});

function SignUp() {
  const { setSession } = useSession();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Partial<typeof f>>({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const er: Partial<typeof f> = {};
    if (!f.name.trim()) er.name = "Enter your name";
    if (!/^\S+@\S+\.\S+$/.test(f.email)) er.email = "Enter a valid email address";
    if (f.password.length < 6) er.password = "Use at least 6 characters";
    setErrors(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      const res = await authService.signUp({ name: f.name.trim(), email: f.email, password: f.password });
      if (res.needsConfirmation || !res.session) return setSent(true);
      qc.clear();
      setSession(res.session);
      navigate({ to: res.session.membership ? "/sell" : "/setup" });
    } catch (err) {
      const code = errorCode(err);
      const field = fieldOf(err);
      if (code === "AUTH_USER_EXISTS" || field === "email") setErrors({ email: errorMessage(err) });
      else if (code === "AUTH_WEAK_PASSWORD" || field === "password") setErrors({ password: errorMessage(err) });
      else if (field === "name") setErrors({ name: errorMessage(err) });
      else toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <AuthLayout
        title="Confirm email"
        subtitle={`We sent a confirmation link to ${f.email}. Open it to finish creating your account.`}
        panelTitle="Hello, Friend!"
        panelSubtitle="Enter your shop details and start managing your business with PettiPOS"
        panelActionLabel="Sign In"
        panelActionTo="/signin"
      >
        <div className="mx-auto mb-6 grid size-14 place-items-center rounded-2xl bg-emerald-100 text-emerald-800 animate-pop">
          <MailCheck className="size-7" />
        </div>
        <Button size="xl" className="w-full h-12 rounded-full bg-[#0a9361] hover:bg-[#087a50] text-white" asChild>
          <Link to="/signin">Back to sign in</Link>
        </Button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Create Account"
      subtitle="Start selling with PettiPOS in minutes"
      panelTitle="Hello, Friend!"
      panelSubtitle="Already have a shop account? Sign in to pick up right where you left off"
      panelActionLabel="Sign In"
      panelActionTo="/signin"
      footer={
        <p className="text-xs sm:text-sm text-slate-500">
          Already have an account?{" "}
          <Link to="/signin" className="font-semibold text-[#0a7c52] hover:underline">
            sign in
          </Link>
        </p>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Your Name" error={errors.name}>
          <div className="relative flex items-center">
            <User className="absolute left-4 size-4 text-[#0b6840]/60 pointer-events-none" />
            <Input
              autoFocus
              autoComplete="name"
              value={f.name}
              onChange={(e) => setF({ ...f, name: e.target.value })}
              placeholder="Your Name"
              className="pl-11 pr-4 h-12 rounded-full bg-[#cbe7dc]/75 border border-transparent focus:bg-[#e5f5ee] focus:border-[#0b6840]/40 focus-visible:ring-0 text-slate-800 placeholder:text-slate-500 text-sm transition-colors"
            />
          </div>
        </Field>

        <Field label="Email" error={errors.email}>
          <div className="relative flex items-center">
            <Mail className="absolute left-4 size-4 text-[#0b6840]/60 pointer-events-none" />
            <Input
              type="email"
              autoComplete="email"
              value={f.email}
              onChange={(e) => setF({ ...f, email: e.target.value })}
              placeholder="Email"
              className="pl-11 pr-4 h-12 rounded-full bg-[#cbe7dc]/75 border border-transparent focus:bg-[#e5f5ee] focus:border-[#0b6840]/40 focus-visible:ring-0 text-slate-800 placeholder:text-slate-500 text-sm transition-colors"
            />
          </div>
        </Field>

        <Field label="Password" error={errors.password} hint="At least 6 characters">
          <div className="relative flex items-center">
            <Lock className="absolute left-4 size-4 text-[#0b6840]/60 pointer-events-none" />
            <Input
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              value={f.password}
              onChange={(e) => setF({ ...f, password: e.target.value })}
              placeholder="Password"
              className="pl-11 pr-11 h-12 rounded-full bg-[#cbe7dc]/75 border border-transparent focus:bg-[#e5f5ee] focus:border-[#0b6840]/40 focus-visible:ring-0 text-slate-800 placeholder:text-slate-500 text-sm transition-colors"
            />
            <button
              type="button"
              onClick={() => setShowPassword((s) => !s)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-4 text-[#0b6840]/60 hover:text-[#085c37] p-1 cursor-pointer"
            >
              {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </Field>

        <div className="pt-2 flex justify-center">
          <Button
            type="submit"
            disabled={busy}
            className="h-11 min-w-[170px] px-10 rounded-full bg-[#0a9361] hover:bg-[#087a50] text-white font-semibold text-xs uppercase tracking-wider shadow-[0_6px_20px_rgba(10,147,97,0.3)] active:scale-[0.98] transition-all cursor-pointer"
          >
            {busy ? <Loader2 className="animate-spin size-4" /> : "SIGN UP"}
          </Button>
        </div>
      </form>
    </AuthLayout>
  );
}

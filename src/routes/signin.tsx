import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Eye, EyeOff, Loader2, Lock, Mail, MailCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AuthLayout, Field } from "@/components/sello/AuthLayout";
import { errorCode, errorMessage, fieldOf } from "@/lib/errors";
import { useSession } from "@/lib/hooks/queries";
import { authService } from "@/lib/services";

export const Route = createFileRoute("/signin")({
  head: () => ({
    meta: [
      { title: "Sign in — PettiPOS" },
      { name: "description", content: "Sign in to your PettiPOS shop." },
      { property: "og:title", content: "Sign in — PettiPOS" },
      { property: "og:description", content: "Sign in to your PettiPOS shop." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { reset?: string | undefined } =>
    typeof s["reset"] === "string" ? { reset: s["reset"] } : {},
  component: SignIn,
});

const emailOk = (e: string) => /^\S+@\S+\.\S+$/.test(e);

function SignIn() {
  const { status, setSession } = useSession();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const search = Route.useSearch();
  const [view, setView] = useState<"signin" | "forgot" | "sent">(search.reset ? "forgot" : "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [busy, setBusy] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false);

  useEffect(() => {
    if (status === "ready") navigate({ to: "/sell" });
  }, [status, navigate]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const er: typeof errors = {};
    if (!emailOk(email)) er.email = "Enter a valid email address";
    if (view === "signin" && password.length < 6) er.password = "Password must be at least 6 characters";
    setErrors(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    setUnconfirmed(false);
    try {
      if (view === "forgot") {
        await authService.requestPasswordReset(email);
        return setView("sent");
      }
      const session = await authService.signIn({ email, password });
      qc.clear();
      setSession(session);
      navigate({ to: session.membership ? "/sell" : "/setup" });
    } catch (err) {
      const code = errorCode(err);
      if (code === "AUTH_EMAIL_NOT_CONFIRMED") {
        setUnconfirmed(true);
        setErrors({ email: errorMessage(err) });
      } else if (code === "AUTH_INVALID_CREDENTIALS") setErrors({ password: errorMessage(err) });
      else if (code === "VALIDATION" && fieldOf(err) === "email") setErrors({ email: errorMessage(err) });
      else toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    try {
      await authService.resendConfirmation(email);
      toast.success(`We sent a new confirmation link to ${email}`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  if (view === "sent") {
    return (
      <AuthLayout
        title="Check your email"
        subtitle={`If an account exists for ${email}, we sent it a reset link.`}
        panelTitle="Welcome Back!"
        panelSubtitle="To stay connected with us please login with your personal info"
        panelActionLabel="Sign Up"
        panelActionTo="/signup"
      >
        <div className="mx-auto mb-6 grid size-14 place-items-center rounded-2xl bg-emerald-100 text-emerald-800 animate-pop">
          <MailCheck className="size-7" />
        </div>
        <Button
          size="xl"
          className="w-full h-12 rounded-full bg-[#0a7c52] hover:bg-[#086342] text-white font-semibold"
          onClick={() => setView("signin")}
        >
          Back to sign in
        </Button>
      </AuthLayout>
    );
  }

  const forgot = view === "forgot";

  return (
    <AuthLayout
      title={forgot ? "Reset Password" : "Welcome"}
      subtitle={forgot ? "Enter your email to receive a reset link." : "Login in to your account to continue"}
      panelTitle="Welcome Back!"
      panelSubtitle="To stay connected with us please login with your personal info"
      panelActionLabel="Sign Up"
      panelActionTo="/signup"
      footer={
        forgot ? (
          <button
            type="button"
            onClick={() => setView("signin")}
            className="inline-flex items-center gap-1 font-semibold text-slate-600 hover:text-[#085c37] hover:underline cursor-pointer"
          >
            <ArrowLeft className="size-4" />
            Back to sign in
          </button>
        ) : (
          <p className="text-xs sm:text-sm text-slate-500">
            Don't have an account?{" "}
            <Link to="/signup" className="font-semibold text-[#0a7c52] hover:underline">
              sign up
            </Link>
          </p>
        )
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Email" error={errors.email}>
          <div className="relative flex items-center">
            <Mail className="absolute left-4 size-4 text-[#0b6840]/60 pointer-events-none" />
            <Input
              type="email"
              autoComplete="email"
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email"
              aria-invalid={!!errors.email}
              className="pl-11 pr-4 h-12 rounded-full bg-[#cbe7dc]/75 border border-transparent focus:bg-[#e5f5ee] focus:border-[#0b6840]/40 focus-visible:ring-0 text-slate-800 placeholder:text-slate-500 text-sm transition-colors"
            />
          </div>
        </Field>

        {!forgot && (
          <Field label="Password" error={errors.password}>
            <div className="relative flex items-center">
              <Lock className="absolute left-4 size-4 text-[#0b6840]/60 pointer-events-none" />
              <Input
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                aria-invalid={!!errors.password}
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
        )}

        {!forgot && (
          <div className="flex flex-col items-center gap-1 pt-0.5">
            <button
              type="button"
              onClick={() => setView("forgot")}
              className="text-xs font-medium text-slate-500 hover:text-[#085c37] hover:underline cursor-pointer"
            >
              Forgot your password?
            </button>
            {unconfirmed && (
              <button
                type="button"
                onClick={resend}
                className="text-xs font-semibold text-[#0a7c52] hover:underline cursor-pointer"
              >
                Resend confirmation email
              </button>
            )}
          </div>
        )}

        <div className="pt-2 flex justify-center">
          <Button
            type="submit"
            disabled={busy}
            className="h-11 min-w-[170px] px-10 rounded-full bg-[#0a9361] hover:bg-[#087a50] text-white font-semibold text-xs uppercase tracking-wider shadow-[0_6px_20px_rgba(10,147,97,0.3)] active:scale-[0.98] transition-all cursor-pointer"
          >
            {busy ? <Loader2 className="animate-spin size-4" /> : forgot ? "Send Link" : "LOG IN"}
          </Button>
        </div>
      </form>
    </AuthLayout>
  );
}

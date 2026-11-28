import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, Eye, EyeOff, Loader2, Lock, Mail, MailCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AuthLayout, Field } from "@/components/sello/AuthLayout";
import { errorCode, errorMessage, fieldOf } from "@/lib/errors";
import { useAccountContext, useSession } from "@/lib/hooks/queries";
import { authService, platformService } from "@/lib/services";
import { resetLaunchIntro } from "@/components/sello/LaunchIntro";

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
  const { data: ctx } = useAccountContext(status !== "signedOut" && status !== "loading");
  const qc = useQueryClient();
  const navigate = useNavigate();
  const search = Route.useSearch();
  const [view, setView] = useState<"signin" | "forgot" | "sent">(
    search.reset ? "forgot" : "signin",
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [busy, setBusy] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [otp, setOtp] = useState("");
  const [verifyingOtp, setVerifyingOtp] = useState(false);

  const routeByContext = useCallback(
    (c: Awaited<ReturnType<typeof platformService.accountContext>>) => {
      if (!c) return;
      if (c.profile.isSuperAdmin && !c.membership) {
        navigate({ to: "/admin" });
        return;
      }
      const ap = c.profile.approvalStatus;
      if (ap === "pending" && !c.profile.isSuperAdmin) {
        navigate({ to: "/pending" });
      } else if (ap === "rejected" || ap === "suspended") {
        navigate({ to: "/account-status" });
      } else if (!c.membership) {
        navigate({ to: "/setup" });
      } else if (
        c.subscription &&
        ["expired", "suspended", "cancelled"].includes(c.subscription.status)
      ) {
        navigate({ to: "/account-status" });
      } else {
        resetLaunchIntro();
        navigate({ to: "/sell" });
      }
    },
    [navigate],
  );

  useEffect(() => {
    if (status !== "signedOut" && status !== "loading" && ctx) {
      routeByContext(ctx);
    }
  }, [status, ctx, routeByContext]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const er: typeof errors = {};
    if (!emailOk(email)) er.email = "Enter a valid email address";
    if (view === "signin" && password.length < 6)
      er.password = "Password must be at least 6 characters";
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
      const accountCtx = await platformService.accountContext();
      routeByContext(accountCtx);
    } catch (err) {
      const code = errorCode(err);
      if (code === "AUTH_EMAIL_NOT_CONFIRMED") {
        setUnconfirmed(true);
        setErrors({ email: errorMessage(err) });
      } else if (code === "AUTH_INVALID_CREDENTIALS") setErrors({ password: errorMessage(err) });
      else if (code === "VALIDATION" && fieldOf(err) === "email")
        setErrors({ email: errorMessage(err) });
      else toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    try {
      await authService.resendConfirmation(email);
      toast.success(`We sent a new verification code to ${email}. Check your spam folder too.`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const verifyOtp = async () => {
    const clean = otp.replace(/\s+/g, "").trim();
    if (!/^[0-9]{6,8}$/.test(clean)) {
      toast.error("Enter the 6-digit verification code from your email");
      return;
    }
    setVerifyingOtp(true);
    try {
      const res = await authService.verifySignupOtp({ email, token: clean });
      qc.clear();
      setSession(res.session);
      const accountCtx = await platformService.accountContext();
      routeByContext(accountCtx);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setVerifyingOtp(false);
    }
  };

  if (view === "sent") {
    return (
      <AuthLayout
        title="Check your email"
        subtitle={`If an account exists for ${email}, we sent it a reset link.`}
        panelTitle="Welcome Back!"
        panelSubtitle="Sign in to manage your counter, inventory, and daily sales."
        panelActionLabel="Create Account"
        panelActionTo="/signup"
      >
        <div className="mb-6 grid size-14 place-items-center rounded-2xl bg-purple-100 text-[#6302D1] animate-pop">
          <MailCheck className="size-7" />
        </div>
        <Button
          size="xl"
          className="w-full h-12 rounded-xl bg-[#6302D1] hover:bg-[#5102ad] text-white font-semibold"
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
      title={forgot ? "Reset Password" : "Sign In"}
      subtitle={
        forgot
          ? "Enter your email and we'll send you a reset link."
          : "Sign in to continue to your shop."
      }
      panelTitle="Welcome Back!"
      panelSubtitle="Sign in to manage your counter, inventory, and daily sales in seconds."
      panelActionLabel="Create Account"
      panelActionTo="/signup"
      footer={
        forgot ? (
          <button
            type="button"
            onClick={() => setView("signin")}
            className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:text-[#6302D1] hover:underline cursor-pointer"
          >
            <ArrowLeft className="size-4" />
            Back to sign in
          </button>
        ) : (
          <p className="text-slate-500">
            Don't have an account?{" "}
            <Link
              to="/signup"
              className="font-semibold text-[#6302D1] hover:text-[#5102ad] hover:underline"
            >
              Sign Up
            </Link>
          </p>
        )
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Email" error={errors.email}>
          <div className="group relative flex items-center">
            <Mail className="absolute left-3.5 size-4 text-slate-400 group-focus-within:text-[#6302D1] transition-colors pointer-events-none" />
            <Input
              type="email"
              autoComplete="email"
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@business.com"
              aria-invalid={!!errors.email}
              className="pl-10 h-12 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#6302D1] focus-visible:ring-2 focus-visible:ring-[#6302D1]/15 text-slate-900 transition-all"
            />
          </div>
        </Field>

        {!forgot && (
          <Field label="Password" error={errors.password}>
            <div className="group relative flex items-center">
              <Lock className="absolute left-3.5 size-4 text-slate-400 group-focus-within:text-[#6302D1] transition-colors pointer-events-none" />
              <Input
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                aria-invalid={!!errors.password}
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
        )}

        {!forgot && (
          <div className="flex items-center justify-between pt-0.5">
            <label className="flex items-center gap-2 cursor-pointer select-none text-xs font-medium text-slate-600">
              <button
                type="button"
                role="checkbox"
                aria-checked={rememberMe}
                onClick={() => setRememberMe((r) => !r)}
                className={`size-4 rounded flex items-center justify-center border transition-colors cursor-pointer ${
                  rememberMe
                    ? "bg-[#6302D1] border-[#6302D1] text-white"
                    : "border-slate-300 bg-white"
                }`}
              >
                {rememberMe && <Check className="size-3 stroke-[3]" />}
              </button>
              Remember me
            </label>

            <button
              type="button"
              onClick={() => setView("forgot")}
              className="text-xs font-semibold text-[#6302D1] hover:underline cursor-pointer"
            >
              Forgot password?
            </button>
          </div>
        )}

        {unconfirmed && (
          <div className="rounded-xl border border-purple-200 bg-purple-50/60 p-3.5 space-y-2.5">
            <p className="text-xs text-slate-700">
              Enter your 6-digit email verification code (also{" "}
              <strong>check your spam or junk folder</strong>):
            </p>
            <div className="flex gap-2">
              <Input
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={8}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/[^0-9]/g, ""))}
                placeholder="6-digit code"
                className="h-10 rounded-lg bg-white font-mono tracking-widest"
              />
              <Button
                type="button"
                size="sm"
                disabled={verifyingOtp}
                onClick={verifyOtp}
                className="h-10 px-4 rounded-lg bg-[#6302D1] hover:bg-[#5102ad] text-white shrink-0"
              >
                {verifyingOtp ? <Loader2 className="animate-spin size-4" /> : "Verify"}
              </Button>
            </div>
            <div className="text-right">
              <button
                type="button"
                onClick={resend}
                className="text-xs font-semibold text-[#6302D1] hover:underline cursor-pointer"
              >
                Resend verification code
              </button>
            </div>
          </div>
        )}

        <Button
          type="submit"
          size="xl"
          disabled={busy}
          className="w-full mt-2 h-12 rounded-xl bg-[#6302D1] hover:bg-[#5102ad] text-white font-semibold text-sm shadow-[0_6px_18px_rgba(99,2,209,0.28)] active:scale-[0.98] transition-all cursor-pointer"
        >
          {busy ? (
            <Loader2 className="animate-spin size-4" />
          ) : forgot ? (
            "Send Reset Link"
          ) : (
            "Sign In"
          )}
        </Button>
      </form>
    </AuthLayout>
  );
}

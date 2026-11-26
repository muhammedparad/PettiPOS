import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, Eye, EyeOff, Loader2, Lock, Mail, MailCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  const [rememberMe, setRememberMe] = useState(true);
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

  const forgot = view === "forgot";

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-[#032d23] p-0 sm:p-4 select-none">
      {/* Phone container matching exact phone proportions */}
      <div className="relative w-full max-w-[390px] h-[100dvh] sm:h-[820px] max-h-[844px] overflow-hidden sm:rounded-[44px] shadow-[0_24px_70px_rgba(0,0,0,0.5)] bg-white flex flex-col justify-between">
        
        {/* Top Artistic Green Banner matching Screen 5 */}
        <div className="relative w-full h-[220px] shrink-0 bg-[#051c11] overflow-hidden flex flex-col items-center justify-center">
          {/* Subtle Ambient Contour Lines */}
          <svg className="absolute inset-0 w-full h-full opacity-35 pointer-events-none" xmlns="http://www.w3.org/2000/svg">
            <path d="M-20,40 Q150,15 320,60 T650,30" fill="none" stroke="#a3e635" strokeWidth="1.2" />
            <path d="M-20,80 Q200,45 420,100 T750,70" fill="none" stroke="#10b981" strokeWidth="1.2" />
            <path d="M-20,130 Q160,95 380,140 T700,110" fill="none" stroke="#047857" strokeWidth="1.2" />
          </svg>

          {/* Logo Badge & Brand Name */}
          <Link to="/" className="relative z-10 flex flex-col items-center group transition-transform active:scale-95">
            <img src="/pettipos-logo.png" alt="PettiPOS" className="w-16 h-16 object-contain drop-shadow-[0_8px_20px_rgba(16,185,129,0.35)]" />
            <span className="mt-3 text-2xl font-extrabold tracking-tight text-white">
              Petti<span className="text-[#a3e635]">POS</span>
            </span>
          </Link>

          {/* Organic Wave Transition directly matching Screen 5 */}
          <div className="absolute bottom-0 inset-x-0 w-full leading-none z-10">
            <svg viewBox="0 0 1440 90" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-10 text-white">
              <path d="M0,45 C280,95 480,10 720,45 C960,80 1200,15 1440,40 L1440,90 L0,90 Z" fill="#ffffff" />
            </svg>
          </div>
        </div>

        {/* Form Body matching Screen 5 reference */}
        <div className="flex-1 px-6 pt-2 pb-6 flex flex-col justify-between overflow-y-auto">
          {view === "sent" ? (
            <div className="flex flex-col items-center justify-center flex-1 text-center">
              <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-emerald-100 text-emerald-800 animate-pop">
                <MailCheck className="size-7" />
              </div>
              <h2 className="text-xl font-bold text-slate-900">Check your email</h2>
              <p className="mt-1 text-sm text-slate-500">We sent a reset link to {email}</p>
              <Button size="xl" className="w-full mt-6 bg-[#051c11] hover:bg-[#03140c] text-white" onClick={() => setView("signin")}>
                Back to sign in
              </Button>
            </div>
          ) : (
            <div>
              {/* Title & Green Highlight Bar */}
              <div className="text-left mb-6">
                <div className="inline-block relative">
                  <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">{forgot ? "Reset Password" : "Sign In"}</h1>
                  <div className="h-1.5 w-14 bg-[#bef264] rounded-full mt-1.5" />
                </div>
              </div>

              {/* Form Fields */}
              <form onSubmit={submit} className="space-y-4" noValidate>
                {/* Email Field with green border & light green tint matching media_1795711751281_921f82bb.png */}
                <div className="space-y-1.5 text-left">
                  <span className="text-xs font-semibold text-slate-700">Email</span>
                  <div className="relative flex items-center">
                    <Mail className="absolute left-3.5 size-4 text-slate-400 pointer-events-none" />
                    <Input
                      type="email"
                      autoComplete="email"
                      autoFocus
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@business.com"
                      aria-invalid={!!errors.email}
                      className="pl-10 h-12 bg-[#f0f7f4] border border-[#a7f3d0] focus:border-emerald-500 focus:bg-white text-slate-900 rounded-xl"
                    />
                  </div>
                  {errors.email && <span className="block text-xs font-medium text-rose-600">{errors.email}</span>}
                </div>

                {/* Password Field with lock and eye toggle */}
                {!forgot && (
                  <div className="space-y-1.5 text-left">
                    <span className="text-xs font-semibold text-slate-700">Password</span>
                    <div className="relative flex items-center">
                      <Lock className="absolute left-3.5 size-4 text-slate-400 pointer-events-none" />
                      <Input
                        type={showPassword ? "text" : "password"}
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        aria-invalid={!!errors.password}
                        className="pl-10 pr-10 h-12 bg-[#f1f5f9] border border-slate-200 focus:border-emerald-500 focus:bg-white text-slate-900 rounded-xl"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((s) => !s)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        className="absolute right-3.5 text-slate-400 hover:text-slate-600 p-1"
                      >
                        {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      </button>
                    </div>
                    {errors.password && <span className="block text-xs font-medium text-rose-600">{errors.password}</span>}
                  </div>
                )}

                {/* Remember Me Checkbox & Forgot Password Link */}
                {!forgot && (
                  <div className="flex items-center justify-between pt-1">
                    <label className="flex items-center gap-2 cursor-pointer select-none text-xs font-medium text-slate-600">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={rememberMe}
                        onClick={() => setRememberMe((r) => !r)}
                        className={`size-4 rounded flex items-center justify-center border transition-colors ${
                          rememberMe ? "bg-[#a3e635] border-[#84cc16] text-[#051c11]" : "border-slate-300 bg-white"
                        }`}
                      >
                        {rememberMe && <Check className="size-3 stroke-[3]" />}
                      </button>
                      Remember me
                    </label>

                    <button
                      type="button"
                      onClick={() => setView("forgot")}
                      className="text-xs font-semibold text-emerald-700 hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>
                )}

                {/* Primary Sign In Button */}
                <Button
                  type="submit"
                  size="xl"
                  disabled={busy}
                  className="w-full mt-4 h-13 rounded-xl bg-[#051c11] hover:bg-[#03140c] text-white font-semibold text-base shadow-[0_4px_16px_rgba(5,28,17,0.35)] active:scale-[0.98] transition-all"
                >
                  {busy ? <Loader2 className="animate-spin size-5" /> : forgot ? "Send Reset Link" : "Sign In"}
                </Button>
              </form>
            </div>
          )}

          {/* Footer: Sign Up */}
          <div className="text-center text-sm text-slate-500 pt-4">
            {forgot ? (
              <button
                type="button"
                onClick={() => setView("signin")}
                className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:text-emerald-700 hover:underline"
              >
                <ArrowLeft className="size-4" /> Back to sign in
              </button>
            ) : (
              <p>
                Don't have an account?{" "}
                <Link to="/signup" className="font-semibold text-emerald-600 hover:text-emerald-700 hover:underline">
                  Sign Up
                </Link>
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

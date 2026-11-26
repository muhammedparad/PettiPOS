import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Loader2, MailCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AuthLayout, Field } from "@/components/sello/AuthLayout";
import { errorCode, errorMessage, fieldOf } from "@/lib/errors";
import { qk, useSession } from "@/lib/hooks/queries";
import { authService } from "@/lib/services";

export const Route = createFileRoute("/signin")({
  head: () => ({
    meta: [
      { title: "Sign in — SELLO" },
      { name: "description", content: "Sign in to your SELLO shop." },
      { property: "og:title", content: "Sign in — SELLO" },
      { property: "og:description", content: "Sign in to your SELLO shop." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { reset?: string | undefined } => (typeof s["reset"] === "string" ? { reset: s["reset"] } : {}),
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
      qc.clear(); // never show a previous user's cached data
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
      <AuthLayout title="Check your email" subtitle={`If an account exists for ${email}, we sent it a reset link.`}>
        <div className="mb-6 grid size-14 place-items-center rounded-2xl bg-accent text-accent-foreground animate-pop"><MailCheck className="size-6" /></div>
        <Button size="xl" className="w-full" onClick={() => setView("signin")}>Back to sign in</Button>
      </AuthLayout>
    );
  }

  const forgot = view === "forgot";
  return (
    <AuthLayout
      title={forgot ? "Reset password" : "Welcome back"}
      subtitle={forgot ? "Enter your email and we'll send you a reset link." : "Sign in to continue selling."}
      footer={forgot ? (
        <button type="button" onClick={() => setView("signin")} className="inline-flex items-center gap-1 font-medium text-foreground hover:underline"><ArrowLeft className="size-4" />Back to sign in</button>
      ) : (<>New to SELLO? <Link to="/signup" className="font-medium text-foreground hover:underline">Create an account</Link></>)}
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Email" error={errors.email}>
          <Input type="email" autoComplete="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@shop.com" aria-invalid={!!errors.email} />
        </Field>
        {!forgot && (
          <Field label="Password" error={errors.password}>
            <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" aria-invalid={!!errors.password} />
          </Field>
        )}
        {!forgot && (
          <div className={unconfirmed ? "flex justify-between" : "flex justify-end"}>
            {unconfirmed && <button type="button" onClick={resend} className="text-sm font-medium text-accent-foreground hover:underline">Resend confirmation email</button>}
            <button type="button" onClick={() => setView("forgot")} className="text-sm font-medium text-accent-foreground hover:underline">Forgot password?</button>
          </div>
        )}
        <Button type="submit" size="xl" className="w-full" disabled={busy}>
          {busy && <Loader2 className="animate-spin" />}{forgot ? "Send reset link" : "Sign in"}
        </Button>
      </form>
    </AuthLayout>
  );
}

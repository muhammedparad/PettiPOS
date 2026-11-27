import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AuthLayout, Field } from "@/components/sello/AuthLayout";
import { errorCode, errorMessage } from "@/lib/errors";
import { useSession } from "@/lib/hooks/queries";
import { authService } from "@/lib/services";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [{ title: "Choose a new password — PettiPOS" }, { name: "robots", content: "noindex" }],
  }),
  component: ResetPassword,
});

function ResetPassword() {
  const { status, setSession } = useSession();
  const navigate = useNavigate();
  const [f, setF] = useState({ password: "", confirm: "" });
  const [errors, setErrors] = useState<Partial<typeof f>>({});
  const [busy, setBusy] = useState(false);

  if (status === "signedOut") {
    return (
      <AuthLayout
        title="Link expired"
        subtitle="Open the latest reset link from your email, or request a new one."
      >
        <Button size="xl" className="w-full" asChild>
          <Link to="/signin" search={{ reset: "1" }}>
            Send a new reset link
          </Link>
        </Button>
      </AuthLayout>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const er: Partial<typeof f> = {};
    if (f.password.length < 6) er.password = "Use at least 6 characters";
    else if (f.password !== f.confirm) er.confirm = "Passwords don't match";
    setErrors(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      const session = await authService.updatePassword(f.password);
      setSession(session);
      toast.success("Password updated");
      navigate({ to: session.membership ? "/sell" : "/setup", replace: true });
    } catch (err) {
      if (errorCode(err) === "AUTH_WEAK_PASSWORD" || errorCode(err) === "VALIDATION")
        setErrors({ password: errorMessage(err) });
      else toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Choose a new password" subtitle="You'll use it the next time you sign in.">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="New password" error={errors.password} hint="At least 6 characters">
          <Input
            type="password"
            autoComplete="new-password"
            autoFocus
            value={f.password}
            onChange={(e) => setF({ ...f, password: e.target.value })}
            placeholder="••••••••"
            aria-invalid={!!errors.password}
          />
        </Field>
        <Field label="Confirm password" error={errors.confirm}>
          <Input
            type="password"
            autoComplete="new-password"
            value={f.confirm}
            onChange={(e) => setF({ ...f, confirm: e.target.value })}
            placeholder="••••••••"
            aria-invalid={!!errors.confirm}
          />
        </Field>
        <Button type="submit" size="xl" className="w-full" disabled={busy || status === "loading"}>
          {busy && <Loader2 className="animate-spin" />}Save password
        </Button>
      </form>
    </AuthLayout>
  );
}

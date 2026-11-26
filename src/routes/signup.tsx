import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, MailCheck } from "lucide-react";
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
      { title: "Create your account — SELLO" },
      { name: "description", content: "Create a SELLO account and start selling in minutes." },
      { property: "og:title", content: "Create your account — SELLO" },
      { property: "og:description", content: "Start selling in minutes with SELLO." },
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
      <AuthLayout title="Confirm your email" subtitle={`We sent a confirmation link to ${f.email}. Open it to finish creating your account.`}>
        <div className="mb-6 grid size-14 place-items-center rounded-2xl bg-accent text-accent-foreground animate-pop"><MailCheck className="size-6" /></div>
        <Button size="xl" className="w-full" asChild><Link to="/signin">Back to sign in</Link></Button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Create your account" subtitle="It takes less than a minute."
      footer={<>Already have an account? <Link to="/signin" className="font-medium text-foreground hover:underline">Sign in</Link></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Your name" error={errors.name}>
          <Input autoFocus autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Muhammed" />
        </Field>
        <Field label="Email" error={errors.email}>
          <Input type="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="you@shop.com" />
        </Field>
        <Field label="Password" error={errors.password} hint="At least 6 characters">
          <Input type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} placeholder="••••••••" />
        </Field>
        <Button type="submit" size="xl" className="w-full" disabled={busy}>{busy && <Loader2 className="animate-spin" />}Create account</Button>
      </form>
    </AuthLayout>
  );
}

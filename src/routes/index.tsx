import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { LogoMark } from "@/components/sello/Logo";
import { useSession } from "@/lib/hooks/queries";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "SELLO — Sell. Done." },
      { name: "description", content: "The simplest point of sale for small retail shops. Select products, take payment, share a receipt." },
      { property: "og:title", content: "SELLO — Sell. Done." },
      { property: "og:description", content: "The simplest point of sale for small retail shops." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  const { status } = useSession();
  const navigate = useNavigate();
  const [splash, setSplash] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => setSplash(false), 1100);
    return () => clearTimeout(t);
  }, []);
  const signedIn = status === "ready" || status === "needsShop";
  useEffect(() => {
    if (!splash && signedIn) navigate({ to: status === "ready" ? "/sell" : "/setup" });
  }, [splash, signedIn, status, navigate]);

  // Keep the splash while the session is being restored, so returning users go straight in.
  if (splash || signedIn || status === "loading") {
    return (
      <div className="grid min-h-screen place-items-center bg-background">
        <div className="flex flex-col items-center gap-4 animate-logo-in">
          <LogoMark className="size-16 rounded-2xl" />
          <div className="text-center">
            <p className="text-2xl font-bold tracking-tight">SELLO</p>
            <p className="text-sm text-muted-foreground">Sell. Done.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-6">
      <div className="flex w-full max-w-sm flex-col items-center text-center animate-rise">
        <LogoMark className="size-14 rounded-2xl" />
        <h1 className="mt-6 text-3xl font-bold tracking-tight">Sell. Done.</h1>
        <p className="mt-2 text-muted-foreground">The simplest way to run your shop counter. Pick products, take payment, share the receipt.</p>
        <div className="mt-10 w-full space-y-3">
          <Button asChild size="xl" className="w-full"><Link to="/signup">Get started</Link></Button>
          <Button asChild size="xl" variant="ghost" className="w-full"><Link to="/signin">I already have an account</Link></Button>
        </div>
      </div>
    </div>
  );
}

import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Download, Globe, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/sello/Logo";
import { resetLaunchIntro } from "@/components/sello/LaunchIntro";
import { useSession } from "@/lib/hooks/queries";

export const Route = createFileRoute("/install")({
  head: () => ({
    meta: [{ title: "Install PettiPOS — Optional App Setup" }],
  }),
  component: InstallPwaPage,
});

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function InstallPwaPage() {
  const { status } = useSession();
  const navigate = useNavigate();
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    if (status === "signedOut") navigate({ to: "/signin" });
    else if (status === "needsShop") navigate({ to: "/setup" });
  }, [status, navigate]);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const enterPos = () => {
    resetLaunchIntro();
    navigate({ to: "/sell" });
  };

  const handleInstall = async () => {
    if (!installPrompt) {
      enterPos();
      return;
    }
    setInstalling(true);
    try {
      await installPrompt.prompt();
      await installPrompt.userChoice;
    } finally {
      setInstalling(false);
      enterPos();
    }
  };

  return (
    <div className="min-h-[100dvh] w-full bg-[#16022e] text-white flex flex-col items-center justify-center px-6 py-12 select-none">
      <div className="w-full max-w-md rounded-3xl bg-[#23034a] border border-purple-400/25 p-8 shadow-2xl text-center animate-rise">
        <div className="flex justify-center mb-6">
          <Logo theme="dark" markSize={44} textSize="text-2xl" />
        </div>

        <div className="mx-auto mb-5 grid size-14 place-items-center rounded-2xl bg-[#6302D1]/25 border border-purple-400/30 text-[#d8b4fe]">
          <Smartphone className="size-7" />
        </div>

        <h1 className="text-2xl font-extrabold tracking-tight text-white">
          Install PettiPOS on this device
        </h1>
        <p className="mt-2.5 text-sm text-purple-100/75 leading-relaxed">
          Launch straight to your counter in full-screen app mode, or continue directly in your
          browser.
        </p>

        <div className="mt-8 space-y-3">
          <Button
            type="button"
            size="xl"
            disabled={installing}
            onClick={handleInstall}
            className="w-full h-12 rounded-xl bg-[#6302D1] hover:bg-[#5102ad] text-white font-semibold"
          >
            <Download className="size-4" />
            {installPrompt ? "Install PettiPOS" : "Open App & Enter POS"}
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="xl"
            onClick={enterPos}
            className="w-full h-12 rounded-xl text-purple-100 hover:text-white hover:bg-white/10"
          >
            <Globe className="size-4" />
            Continue in Browser
          </Button>
        </div>
      </div>
    </div>
  );
}

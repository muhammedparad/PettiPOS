import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { Download, Globe, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/sello/Logo";
import { resetLaunchIntro } from "@/components/sello/LaunchIntro";
import { useSession } from "@/lib/hooks/queries";
import { usePwaInstall } from "@/lib/hooks/use-pwa-install";

export const Route = createFileRoute("/install")({
  head: () => ({
    meta: [{ title: "Install PettiPOS — Optional App Setup" }],
  }),
  component: InstallPwaPage,
});

function InstallPwaPage() {
  const { status } = useSession();
  const navigate = useNavigate();
  const { hasNativePrompt, installing, triggerInstall, dismissLater } = usePwaInstall();

  useEffect(() => {
    if (status === "signedOut") navigate({ to: "/signin" });
    else if (status === "needsShop") navigate({ to: "/setup" });
  }, [status, navigate]);

  const enterPos = () => {
    resetLaunchIntro();
    navigate({ to: "/sell" });
  };

  const handleInstall = async () => {
    if (!hasNativePrompt) {
      toast.info("Open your browser menu and choose Install App or Add to Home Screen.");
      enterPos();
      return;
    }
    const outcome = await triggerInstall();
    if (outcome !== "dismissed") enterPos();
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
            {hasNativePrompt ? "Install PettiPOS" : "Open App & Enter POS"}
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="xl"
            onClick={() => {
              dismissLater();
              enterPos();
            }}
            className="w-full h-12 rounded-xl text-purple-100 hover:text-white hover:bg-white/10"
          >
            <Globe className="size-4" />
            Later (Continue in Browser)
          </Button>
        </div>
      </div>
    </div>
  );
}

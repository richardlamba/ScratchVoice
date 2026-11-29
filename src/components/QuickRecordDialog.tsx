import { useEffect, useState } from "react";
import { Keyboard, Radio, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import {
  DEFAULT_SHORTCUT,
  formatShortcut,
  type ShortcutConfig,
} from "@/hooks/use-quick-capture";

interface QuickRecordDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shortcut: ShortcutConfig;
  onUpdateShortcut: (next: ShortcutConfig) => void;
  shakeEnabled: boolean;
  onToggleShake: (enable: boolean) => Promise<{ ok: boolean; message?: string }>;
  motionSupported: boolean;
  onCaptureKeyStateChange: (capturing: boolean) => void;
  onTestTrigger: () => void;
}

const IGNORED_KEYS = new Set(["Control", "Alt", "Shift", "Meta", "Tab", "Escape"]);

export function QuickRecordDialog({
  open,
  onOpenChange,
  shortcut,
  onUpdateShortcut,
  shakeEnabled,
  onToggleShake,
  motionSupported,
  onCaptureKeyStateChange,
  onTestTrigger,
}: QuickRecordDialogProps) {
  const [capturing, setCapturing] = useState(false);

  useEffect(() => {
    onCaptureKeyStateChange(capturing);
  }, [capturing, onCaptureKeyStateChange]);

  useEffect(() => {
    if (!open) setCapturing(false);
  }, [open]);

  useEffect(() => {
    if (!capturing) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.key === "Escape") {
        setCapturing(false);
        return;
      }
      if (IGNORED_KEYS.has(ev.key)) return;
      const next: ShortcutConfig = {
        ctrl: ev.ctrlKey,
        alt: ev.altKey,
        shift: ev.shiftKey,
        meta: ev.metaKey,
        key: ev.key.toLowerCase(),
      };
      onUpdateShortcut(next);
      setCapturing(false);
      toast.success(`Shortcut set to ${formatShortcut(next)}`);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [capturing, onUpdateShortcut]);

  const handleShakeSwitch = async (checked: boolean) => {
    const res = await onToggleShake(checked);
    if (!res.ok) {
      toast.error(res.message ?? "Could not enable shake detection.");
      return;
    }
    toast.success(checked ? "Shake to record enabled" : "Shake to record turned off");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Radio className="size-5 text-primary" />
            Background Voice &amp; Triggers
          </DialogTitle>
          <DialogDescription>
            Start recording without leaving your screen using shortcut keys, a phone shake, or your
            home-screen icon.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-1">
          {/* Shortcut key setting */}
          <div className="rounded-xl border bg-muted/35 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Keyboard className="size-4 text-primary" />
                <span className="text-sm font-semibold">Shortcut Keys</span>
              </div>
              <kbd className="rounded-md border bg-background px-2.5 py-1 font-mono text-xs font-semibold">
                {capturing ? "Press keys..." : formatShortcut(shortcut)}
              </kbd>
            </div>
            <p className="text-xs text-muted-foreground">
              Press your shortcut anytime while ScratchVoice is open to start or stop background
              recording.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant={capturing ? "default" : "outline"}
                onClick={() => setCapturing((c) => !c)}
              >
                {capturing ? "Cancel key capture" : "Change shortcut"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  onUpdateShortcut(DEFAULT_SHORTCUT);
                  toast.success(`Reset to ${formatShortcut(DEFAULT_SHORTCUT)}`);
                }}
              >
                Reset ({formatShortcut(DEFAULT_SHORTCUT)})
              </Button>
            </div>
          </div>

          {/* Shake phone toggle */}
          <div className="rounded-xl border bg-muted/35 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Smartphone className="size-4 text-primary" />
                <span className="text-sm font-semibold">Shake Phone to Record</span>
              </div>
              <Switch
                checked={shakeEnabled}
                onCheckedChange={handleShakeSwitch}
                aria-label="Shake phone to record"
              />
            </div>
            <p className="text-xs text-muted-foreground">
              {motionSupported
                ? "Give your phone a firm shake while ScratchVoice is open to start or stop background voice capture."
                : "Motion sensor not detected on this device."}
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                onOpenChange(false);
                onTestTrigger();
              }}
            >
              Test quick trigger now
            </Button>
          </div>

          {/* Home screen note */}
          <p className="rounded-xl bg-accent/50 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
            <strong className="text-foreground">Home Screen shortcut:</strong> Add ScratchVoice to
            your phone&apos;s home screen from your browser menu, then long-press the icon and tap{" "}
            <strong>Quick Record</strong> to launch straight into recording. Web browsers do not
            allow recording or global keys when the browser is fully closed.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
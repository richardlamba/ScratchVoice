import { useCallback, useEffect, useRef, useState } from "react";

const SHORTCUT_KEY = "scratchvoice_shortcut_v1";
const SHAKE_KEY = "scratchvoice_shake_v1";

export interface ShortcutConfig {
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
  key: string;
}

export const DEFAULT_SHORTCUT: ShortcutConfig = {
  ctrl: false,
  alt: true,
  shift: false,
  meta: false,
  key: "v",
};

export function formatShortcut(s: ShortcutConfig): string {
  const parts: string[] = [];
  if (s.ctrl) parts.push("Ctrl");
  if (s.alt) parts.push("Alt");
  if (s.shift) parts.push("Shift");
  if (s.meta) parts.push("Cmd");
  parts.push(s.key.length === 1 ? s.key.toUpperCase() : s.key);
  return parts.join(" + ");
}

export function matchesShortcut(ev: KeyboardEvent, s: ShortcutConfig): boolean {
  const k = ev.key.toLowerCase();
  return (
    ev.ctrlKey === s.ctrl &&
    ev.altKey === s.alt &&
    ev.shiftKey === s.shift &&
    ev.metaKey === s.meta &&
    k === s.key.toLowerCase()
  );
}

export function loadShortcut(): ShortcutConfig {
  try {
    const raw = localStorage.getItem(SHORTCUT_KEY);
    if (!raw) return DEFAULT_SHORTCUT;
    const parsed = JSON.parse(raw) as Partial<ShortcutConfig>;
    if (typeof parsed.key === "string" && parsed.key.length > 0) {
      return {
        ctrl: Boolean(parsed.ctrl),
        alt: Boolean(parsed.alt),
        shift: Boolean(parsed.shift),
        meta: Boolean(parsed.meta),
        key: parsed.key,
      };
    }
  } catch {
    // ignore
  }
  return DEFAULT_SHORTCUT;
}

export function saveShortcut(s: ShortcutConfig): void {
  try {
    localStorage.setItem(SHORTCUT_KEY, JSON.stringify(s));
  } catch {
    // ignore
  }
}

export function useQuickCapture(onTrigger: () => void, paused = false) {
  const [shortcut, setShortcutState] = useState<ShortcutConfig>(DEFAULT_SHORTCUT);
  const [shakeEnabled, setShakeEnabledState] = useState(false);
  const [motionSupported, setMotionSupported] = useState(true);
  const lastShakeRef = useRef(0);
  const triggerRef = useRef(onTrigger);
  triggerRef.current = onTrigger;

  useEffect(() => {
    setShortcutState(loadShortcut());
    try {
      setShakeEnabledState(localStorage.getItem(SHAKE_KEY) === "1");
    } catch {
      // ignore
    }
    setMotionSupported(typeof window !== "undefined" && "DeviceMotionEvent" in window);
  }, []);

  const updateShortcut = useCallback((next: ShortcutConfig) => {
    setShortcutState(next);
    saveShortcut(next);
  }, []);

  const setShakeEnabled = useCallback(async (enable: boolean): Promise<{ ok: boolean; message?: string }> => {
    if (!enable) {
      setShakeEnabledState(false);
      try {
        localStorage.setItem(SHAKE_KEY, "0");
      } catch {
        // ignore
      }
      return { ok: true };
    }
    if (typeof window === "undefined" || !("DeviceMotionEvent" in window)) {
      return { ok: false, message: "Motion sensor is not available on this device." };
    }
    // iOS 13+ requires explicit permission on a user gesture
    const dme = window.DeviceMotionEvent as unknown as {
      requestPermission?: () => Promise<"granted" | "denied">;
    };
    if (typeof dme.requestPermission === "function") {
      try {
        const perm = await dme.requestPermission();
        if (perm !== "granted") {
          return { ok: false, message: "Motion permission was denied." };
        }
      } catch {
        return { ok: false, message: "Could not request motion permission." };
      }
    }
    setShakeEnabledState(true);
    try {
      localStorage.setItem(SHAKE_KEY, "1");
    } catch {
      // ignore
    }
    return { ok: true };
  }, []);

  // Keyboard shortcut listener
  useEffect(() => {
    if (paused) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      const inEditable =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable === true;
      const hasModifier = shortcut.ctrl || shortcut.alt || shortcut.meta;
      if (inEditable && !hasModifier) return;
      if (matchesShortcut(ev, shortcut)) {
        ev.preventDefault();
        triggerRef.current();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [shortcut, paused]);

  // Phone shake detection
  useEffect(() => {
    if (!shakeEnabled || paused) return;
    const THRESHOLD = 22; // m/s^2 combined acceleration spike
    const COOLDOWN_MS = 1600;

    const onMotion = (ev: DeviceMotionEvent) => {
      const acc = ev.accelerationIncludingGravity ?? ev.acceleration;
      if (!acc) return;
      const x = acc.x ?? 0;
      const y = acc.y ?? 0;
      const z = acc.z ?? 0;
      const magnitude = Math.sqrt(x * x + y * y + z * z);
      const now = Date.now();
      if (magnitude > THRESHOLD && now - lastShakeRef.current > COOLDOWN_MS) {
        lastShakeRef.current = now;
        if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
          navigator.vibrate(80);
        }
        triggerRef.current();
      }
    };

    window.addEventListener("devicemotion", onMotion);
    return () => window.removeEventListener("devicemotion", onMotion);
  }, [shakeEnabled, paused]);

  return {
    shortcut,
    updateShortcut,
    shakeEnabled,
    setShakeEnabled,
    motionSupported,
  };
}
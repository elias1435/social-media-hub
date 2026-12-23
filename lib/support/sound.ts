// Browser-only helpers for the new-message chime and desktop notifications.
// The choice is per user and per browser (a preference cookie), so agents can set it too.
import { setPreferenceCookie } from "@/lib/client-cookie";

export const SOUND_COOKIE = "smh_support_sound";
export const SOUND_EVENT = "support:sound-changed";

export function soundEnabled(): boolean {
  if (typeof document === "undefined") return true;
  return !document.cookie.split("; ").some((c) => c === SOUND_COOKIE + "=off");
}

export function setSoundEnabled(on: boolean) {
  setPreferenceCookie(SOUND_COOKIE, on ? "on" : "off");
  window.dispatchEvent(new CustomEvent(SOUND_EVENT, { detail: on }));
}

/** Short two-tone chime generated with Web Audio (no sound file needed). */
export function playChime(force = false) {
  if (!force && !soundEnabled()) return;
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    [880, 1175].forEach((freq, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const start = ctx.currentTime + i * 0.16;
      o.type = "sine";
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.3);
      o.connect(g);
      g.connect(ctx.destination);
      o.start(start);
      o.stop(start + 0.32);
    });
    setTimeout(() => void ctx.close(), 800);
  } catch {
    // audio is blocked until the user interacts with the page
  }
}

/** Set while the Support inbox badge is mounted, so the older WhatsApp badge stays quiet. */
export const SUPPORT_BADGE_FLAG = "__smhSupportBadge";

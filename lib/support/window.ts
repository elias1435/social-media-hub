// 24-hour customer-service window shared by Messenger, Instagram and WhatsApp.
export const WINDOW_MS = 24 * 60 * 60 * 1000;

export function windowExpiry(lastInboundAt: Date | string | null | undefined): Date | null {
  if (!lastInboundAt) return null;
  return new Date(new Date(lastInboundAt).getTime() + WINDOW_MS);
}

export function isWindowOpen(lastInboundAt: Date | string | null | undefined, now = Date.now()): boolean {
  const expiry = windowExpiry(lastInboundAt);
  return !!expiry && expiry.getTime() > now;
}

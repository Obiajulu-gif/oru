// Pure check, no fiber-js import. Chromium family + cross-origin isolation (needed for SharedArrayBuffer).
export function walletSupport(ua: string, isolated: boolean): "ok" | "unsupported" {
  const chromium = (ua.includes("Chrome/") || ua.includes("Edg/")) && !ua.includes("Firefox");
  return chromium && isolated ? "ok" : "unsupported";
}

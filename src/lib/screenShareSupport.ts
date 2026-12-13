/**
 * Returns true only when the current browser exposes `getDisplayMedia`
 * and is not running on a mobile or tablet device.
 */
export function isScreenShareSupported(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return false;
  }

  if (typeof navigator.mediaDevices?.getDisplayMedia !== "function") {
    return false;
  }

  const ua = navigator.userAgent || "";
  const isMobileUserAgent =
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  const isIPadDesktopMode =
    navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  const isCoarseNoHover =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(hover: none) and (pointer: coarse)").matches;

  return !(isMobileUserAgent || isIPadDesktopMode || isCoarseNoHover);
}

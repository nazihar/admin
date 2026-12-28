/**
 * Whether Word files can become PDFs here. Without a computer's memory or an
 * up-to-date browser, it can't work.
 */
export const canConvert = () =>
  window.crossOriginIsolated &&
  typeof DecompressionStream === "function" &&
  !window.matchMedia("(pointer: coarse) and (max-width: 1023px)").matches

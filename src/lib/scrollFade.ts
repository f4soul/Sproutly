export interface ScrollFadeState {
  isScrollable: boolean;
  showTopFade: boolean;
  showBottomFade: boolean;
}

/**
 * Computes top/bottom fade-mask visibility for a vertical scroll container.
 * Uses a small pixel tolerance (default 4px) to absorb sub-pixel DPR rounding
 * on high-DPI mobile and desktop displays.
 */
export function computeScrollFadeState(
  scrollTop: number,
  clientHeight: number,
  scrollHeight: number,
  threshold = 4
): ScrollFadeState {
  const safeClient = Math.max(0, Number.isFinite(clientHeight) ? clientHeight : 0);
  const safeScrollHeight = Math.max(0, Number.isFinite(scrollHeight) ? scrollHeight : 0);
  const safeScrollTop = Math.max(0, Number.isFinite(scrollTop) ? scrollTop : 0);
  const safeThreshold = Math.max(0, Number.isFinite(threshold) ? threshold : 0);

  const maxScroll = safeScrollHeight - safeClient;
  if (maxScroll <= safeThreshold) {
    return {
      isScrollable: false,
      showTopFade: false,
      showBottomFade: false,
    };
  }

  return {
    isScrollable: true,
    showTopFade: safeScrollTop > safeThreshold,
    showBottomFade: safeScrollTop < maxScroll - safeThreshold,
  };
}

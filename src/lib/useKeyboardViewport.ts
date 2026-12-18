import { useEffect, useState, useMemo, RefObject, CSSProperties } from 'react';

interface KeyboardViewportState {
  isKeyboardOpen: boolean;
  keyboardInset: number;
  viewportHeight: number | null;
}

const KEYBOARD_HEIGHT_THRESHOLD = 120;

function isTextInputElement(el: Element | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  if (tag === 'TEXTAREA') return true;
  if (tag === 'INPUT') {
    const type = (el as HTMLInputElement).type;
    return type !== 'checkbox' && type !== 'radio' && type !== 'button' && type !== 'submit' && type !== 'range';
  }
  return el.isContentEditable;
}

function scrollFocusedElementIntoContainer(container: HTMLElement | null) {
  if (!container || typeof document === 'undefined') return;
  const active = document.activeElement;
  if (!isTextInputElement(active) || !container.contains(active)) return;

  const containerRect = container.getBoundingClientRect();
  const fieldWrapper = active.closest('.space-y-2, .space-y-1\\.5') as HTMLElement | null;
  const targetRect = (fieldWrapper && container.contains(fieldWrapper) ? fieldWrapper : active).getBoundingClientRect();

  // Keep a comfortable vertical margin inside the scrollable body so label + input + iOS paste popover stay visible
  const topPadding = 12;
  const bottomPadding = 20;
  const isAbove = targetRect.top < containerRect.top + topPadding;
  const isBelow = targetRect.bottom > containerRect.bottom - bottomPadding;

  if (isAbove || isBelow) {
    const targetTopInScroll = targetRect.top - containerRect.top + container.scrollTop;
    const idealScrollTop = targetTopInScroll - Math.max(topPadding, (containerRect.height - targetRect.height) / 2);
    container.scrollTo({
      top: Math.max(0, idealScrollTop),
      behavior: 'smooth',
    });
  }
}

/**
 * Adapts bottom-sheet modal forms to the mobile virtual keyboard (iOS Safari / PWA & Android):
 * 1. Keeps the modal wrapper anchored to the bottom (`inset-y-0` + `paddingBottom` instead of `bottom: auto`)
 *    and bounds the panel height via `panelStyle.maxHeight` so the header never clips above the Dynamic Island
 *    and the sheet never floats in mid-air while the keyboard dismisses.
 * 2. Immediately resets keyboard mode on `focusout` (after 1 animation frame so input-to-input jumps don't flicker),
 *    preventing the iOS `visualViewport.resize` lag from leaving a gap above the closing keyboard.
 * 3. Smoothly centers the focused input inside `scrollContainerRef` so it never hides behind the modal footer.
 */
export function useKeyboardViewport(
  scrollContainerRef?: RefObject<HTMLElement | null>,
  enabled: boolean = true
) {
  const [state, setState] = useState<KeyboardViewportState>({
    isKeyboardOpen: false,
    keyboardInset: 0,
    viewportHeight: null,
  });

  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || !window.visualViewport) return;

    const vv = window.visualViewport;
    let baselineHeight = Math.max(window.innerHeight, vv.height);
    let scrollTimer: number | null = null;
    let focusOutRaf: number | null = null;

    const resetState = () => {
      setState((prev) =>
        prev.isKeyboardOpen || prev.keyboardInset !== 0 || prev.viewportHeight !== null
          ? { isKeyboardOpen: false, keyboardInset: 0, viewportHeight: null }
          : prev
      );
    };

    const scheduleCenterFocused = (delayMs: number = 60) => {
      if (scrollTimer !== null) window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(() => {
        scrollFocusedElementIntoContainer(scrollContainerRef?.current ?? null);
      }, delayMs);
    };

    const syncViewport = () => {
      // Only treat virtual keyboard resizing on narrow/touch viewports
      const isNarrowViewport = window.innerWidth < 640 || window.matchMedia('(pointer: coarse)').matches;
      if (!isNarrowViewport) {
        resetState();
        return;
      }

      if (vv.height > baselineHeight) {
        baselineHeight = vv.height;
      }

      const activeIsInput = isTextInputElement(document.activeElement);
      if (!activeIsInput) {
        // Never keep keyboard mode active once focus leaves text inputs —
        // prevents the sheet from hovering above the keyboard while iOS animates dismissal.
        resetState();
        return;
      }

      const referenceHeight = Math.max(window.innerHeight, baselineHeight);
      const heightDelta = referenceHeight - vv.height;
      const keyboardOpen = heightDelta > KEYBOARD_HEIGHT_THRESHOLD;

      if (keyboardOpen) {
        const nextHeight = Math.round(vv.height);
        // Distance between layout viewport bottom and visual viewport bottom:
        // - On iOS (layout viewport stays tall): equals exact keyboard height minus any visualViewport pan.
        // - On Android (layout viewport resizes with keyboard): equals 0, avoiding double bottom padding.
        const nextInset = Math.max(0, Math.round(window.innerHeight - (vv.offsetTop + vv.height)));

        setState((prev) => {
          if (
            prev.isKeyboardOpen &&
            prev.keyboardInset === nextInset &&
            prev.viewportHeight === nextHeight
          ) {
            return prev;
          }
          return {
            isKeyboardOpen: true,
            keyboardInset: nextInset,
            viewportHeight: nextHeight,
          };
        });
        scheduleCenterFocused(80);
      } else {
        resetState();
      }
    };

    const handleFocusIn = (e: FocusEvent) => {
      if (focusOutRaf !== null) {
        window.cancelAnimationFrame(focusOutRaf);
        focusOutRaf = null;
      }
      const container = scrollContainerRef?.current;
      if (!container || !(e.target instanceof Node) || !container.contains(e.target)) return;
      if (isTextInputElement(e.target as Element)) {
        // Delay slightly so iOS keyboard animation / visualViewport resize can settle first
        scheduleCenterFocused(180);
      }
    };

    const handleFocusOut = (e: FocusEvent) => {
      // If focus is moving directly to another text input, keep keyboard mode seamless
      if (isTextInputElement(e.relatedTarget as Element | null)) return;

      if (focusOutRaf !== null) window.cancelAnimationFrame(focusOutRaf);
      focusOutRaf = window.requestAnimationFrame(() => {
        focusOutRaf = null;
        if (!isTextInputElement(document.activeElement)) {
          resetState();
          // Nudge iOS WebKit to clear any residual visualViewport pan without changing page scrollY
          if (vv.offsetTop > 0) {
            window.scrollTo(window.scrollX, window.scrollY);
          }
        }
      });
    };

    vv.addEventListener('resize', syncViewport);
    vv.addEventListener('scroll', syncViewport);
    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('focusout', handleFocusOut);
    syncViewport();

    return () => {
      if (scrollTimer !== null) window.clearTimeout(scrollTimer);
      if (focusOutRaf !== null) window.cancelAnimationFrame(focusOutRaf);
      vv.removeEventListener('resize', syncViewport);
      vv.removeEventListener('scroll', syncViewport);
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('focusout', handleFocusOut);
    };
  }, [enabled, scrollContainerRef]);

  const containerStyle = useMemo<CSSProperties | undefined>(() => {
    if (!state.isKeyboardOpen || state.keyboardInset <= 0) return undefined;
    return {
      paddingBottom: `${state.keyboardInset}px`,
    };
  }, [state.isKeyboardOpen, state.keyboardInset]);

  const panelStyle = useMemo<CSSProperties | undefined>(() => {
    if (!state.isKeyboardOpen || state.viewportHeight === null) return undefined;
    return {
      maxHeight: `calc(${state.viewportHeight}px - env(safe-area-inset-top, 0px) - 8px)`,
    };
  }, [state.isKeyboardOpen, state.viewportHeight]);

  return {
    isKeyboardOpen: state.isKeyboardOpen,
    containerStyle,
    panelStyle,
  };
}

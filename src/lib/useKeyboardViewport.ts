import { useEffect, useState, useMemo, RefObject, CSSProperties } from 'react';

interface KeyboardViewportState {
  isKeyboardOpen: boolean;
  viewportHeight: number | null;
  viewportOffsetTop: number;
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
  const topPadding = 16;
  const bottomPadding = 24;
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
 * 1. Tracks `window.visualViewport` height & offsetTop so the modal stays strictly inside the visible area above the keyboard.
 * 2. Signals `isKeyboardOpen` so headers and footers can compact and drop redundant safe-area-bottom padding while typing.
 * 3. Smoothly centers the focused input inside `scrollContainerRef` so it never hides behind the modal footer.
 */
export function useKeyboardViewport(
  scrollContainerRef?: RefObject<HTMLElement | null>,
  enabled: boolean = true
) {
  const [state, setState] = useState<KeyboardViewportState>({
    isKeyboardOpen: false,
    viewportHeight: null,
    viewportOffsetTop: 0,
  });

  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || !window.visualViewport) return;

    const vv = window.visualViewport;
    let baselineHeight = Math.max(window.innerHeight, vv.height);
    let scrollTimer: number | null = null;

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
        setState((prev) =>
          prev.isKeyboardOpen ? { isKeyboardOpen: false, viewportHeight: null, viewportOffsetTop: 0 } : prev
        );
        return;
      }

      if (vv.height > baselineHeight) {
        baselineHeight = vv.height;
      }

      const referenceHeight = Math.max(window.innerHeight, baselineHeight);
      const heightDelta = referenceHeight - vv.height;
      const activeIsInput = isTextInputElement(document.activeElement);
      const keyboardOpen = heightDelta > KEYBOARD_HEIGHT_THRESHOLD && (activeIsInput || heightDelta > 180);

      if (keyboardOpen) {
        const nextHeight = Math.round(vv.height);
        const nextOffsetTop = Math.max(0, Math.round(vv.offsetTop));
        setState((prev) => {
          if (
            prev.isKeyboardOpen &&
            prev.viewportHeight === nextHeight &&
            prev.viewportOffsetTop === nextOffsetTop
          ) {
            return prev;
          }
          return {
            isKeyboardOpen: true,
            viewportHeight: nextHeight,
            viewportOffsetTop: nextOffsetTop,
          };
        });
        scheduleCenterFocused(80);
      } else {
        setState((prev) =>
          prev.isKeyboardOpen ? { isKeyboardOpen: false, viewportHeight: null, viewportOffsetTop: 0 } : prev
        );
      }
    };

    const handleFocusIn = (e: FocusEvent) => {
      const container = scrollContainerRef?.current;
      if (!container || !(e.target instanceof Node) || !container.contains(e.target)) return;
      if (isTextInputElement(e.target as Element)) {
        // Delay slightly so iOS keyboard animation / visualViewport resize can settle first
        scheduleCenterFocused(180);
      }
    };

    const handleFocusOut = () => {
      window.setTimeout(syncViewport, 120);
    };

    vv.addEventListener('resize', syncViewport);
    vv.addEventListener('scroll', syncViewport);
    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('focusout', handleFocusOut);
    syncViewport();

    return () => {
      if (scrollTimer !== null) window.clearTimeout(scrollTimer);
      vv.removeEventListener('resize', syncViewport);
      vv.removeEventListener('scroll', syncViewport);
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('focusout', handleFocusOut);
    };
  }, [enabled, scrollContainerRef]);

  const containerStyle = useMemo<CSSProperties | undefined>(() => {
    if (!state.isKeyboardOpen || state.viewportHeight === null) return undefined;
    return {
      top: `${state.viewportOffsetTop}px`,
      height: `${state.viewportHeight}px`,
      bottom: 'auto',
    };
  }, [state.isKeyboardOpen, state.viewportHeight, state.viewportOffsetTop]);

  return {
    isKeyboardOpen: state.isKeyboardOpen,
    containerStyle,
  };
}

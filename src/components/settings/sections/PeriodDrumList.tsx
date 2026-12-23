import React, { useRef, useState, useEffect, useCallback, useImperativeHandle, forwardRef } from 'react';
import { computeScrollFadeState, ScrollFadeState } from '../../../lib/scrollFade';
import { cn } from '../../../lib/utils';

export interface PeriodDrumListHandle {
  scrollToTop: () => void;
}

interface PeriodDrumListProps {
  itemCount: number;
  visibleLimit?: number;
  children: React.ReactNode;
  className?: string;
}

/**
 * Concept 1 · Elastic Snap Drum with Peek Edge.
 *
 * - When `itemCount <= visibleLimit` (default 3): renders naturally with NO nested scroll
 *   container so touch scrolling is never intercepted unnecessarily.
 * - When `itemCount > visibleLimit`: locks viewport to 3 full rows + a clear peek of the 4th
 *   (`h-[268px]`), enables gentle `snap-y snap-proximity` + native touch momentum (`touch-pan-y`,
 *   default scroll chaining so mobile users never get stuck in a scroll jail), hides system
 *   scrollbars per AGENTS.md §6, and dynamically fades only the active scrollable edges.
 */
export const PeriodDrumList = forwardRef<PeriodDrumListHandle, PeriodDrumListProps>(
  function PeriodDrumList({ itemCount, visibleLimit = 3, children, className }, ref) {
    const scrollRef = useRef<HTMLDivElement>(null);
    const shouldScroll = itemCount > visibleLimit;

    const [fade, setFade] = useState<ScrollFadeState>({
      isScrollable: shouldScroll,
      showTopFade: false,
      showBottomFade: shouldScroll,
    });

    const updateFade = useCallback(() => {
      const el = scrollRef.current;
      if (!el || !shouldScroll) {
        setFade({ isScrollable: false, showTopFade: false, showBottomFade: false });
        return;
      }
      const next = computeScrollFadeState(el.scrollTop, el.clientHeight, el.scrollHeight);
      setFade((prev) =>
        prev.isScrollable === next.isScrollable &&
        prev.showTopFade === next.showTopFade &&
        prev.showBottomFade === next.showBottomFade
          ? prev
          : next
      );
    }, [shouldScroll]);

    useImperativeHandle(
      ref,
      () => ({
        scrollToTop: () => {
          const el = scrollRef.current;
          if (!el) return;
          el.scrollTo({ top: 0, behavior: 'smooth' });
        },
      }),
      []
    );

    useEffect(() => {
      updateFade();
      const el = scrollRef.current;
      if (!el || !shouldScroll) return;

      const ro = new ResizeObserver(() => updateFade());
      ro.observe(el);
      return () => ro.disconnect();
    }, [itemCount, shouldScroll, updateFade]);

    if (!shouldScroll) {
      return <div className={cn('space-y-3', className)}>{children}</div>;
    }

    return (
      <div className="relative">
        <div
          ref={scrollRef}
          onScroll={updateFade}
          data-period-drum="true"
          className={cn(
            'h-[268px] overflow-y-auto snap-y snap-proximity scroll-pt-0 touch-pan-y [-webkit-overflow-scrolling:touch] space-y-3 pb-7 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]',
            className
          )}
        >
          {children}
        </div>

        {/* Dynamic top edge fade when scrolled down */}
        <div
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute inset-x-0 top-0 h-7 bg-gradient-to-b from-white via-white/60 to-transparent dark:from-slate-950 dark:via-slate-950/60 dark:to-transparent transition-opacity duration-200',
            fade.showTopFade ? 'opacity-100' : 'opacity-0'
          )}
        />

        {/* Dynamic bottom peek fade when more periods exist below */}
        <div
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-white via-white/55 to-transparent dark:from-slate-950 dark:via-slate-950/55 dark:to-transparent transition-opacity duration-200',
            fade.showBottomFade ? 'opacity-100' : 'opacity-0'
          )}
        />
      </div>
    );
  }
);

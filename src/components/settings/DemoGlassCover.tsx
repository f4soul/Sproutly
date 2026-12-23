import React from 'react';
import { cn } from '../../lib/utils';

interface DemoGlassCoverProps {
  isDemo: boolean;
  label?: string;
  sectionClassName?: string;
  contentClassName?: string;
  children: React.ReactNode;
}

/**
 * Wraps a Settings card in a single monolithic frosted glass coverslip in Demo Mode,
 * fusing the top etched status strip ("Недоступно в демо-режиме") and the glass cover
 * over the card into one seamless piece without any seam or separate tab behind the card.
 *
 * In live mode (`!isDemo`), renders a plain `.apple-card` section with zero extra chrome.
 */
export function DemoGlassCover({
  isDemo,
  label = 'Недоступно в демо-режиме',
  sectionClassName,
  contentClassName,
  children,
}: DemoGlassCoverProps) {
  if (!isDemo) {
    return (
      <div className="flex flex-col h-full">
        <section className={cn('apple-card relative flex-1 flex flex-col p-4 sm:p-5 xl:p-6', sectionClassName)}>
          <div className={cn('flex-1 flex flex-col', contentClassName)}>{children}</div>
        </section>
      </div>
    );
  }

  return (
    <div className="relative flex flex-col h-full rounded-card overflow-hidden border border-primary-500/30 dark:border-primary-400/30 bg-white dark:bg-slate-950 shadow-card dark:shadow-card-dark">
      {/* Top breathing space matching the monolithic glass sheet's etched label zone */}
      <div aria-hidden="true" className="h-[28px] shrink-0" />

      {/* Underlying specimen content recessed gently beneath the continuous glass sheet */}
      <section
        className={cn(
          'relative flex-1 flex flex-col p-4 sm:p-5 xl:p-6 pt-3 sm:pt-3.5 xl:pt-4',
          sectionClassName
        )}
      >
        <div
          className={cn(
            'flex-1 flex flex-col opacity-55 saturate-50 blur-[0.75px] select-none pointer-events-none',
            contentClassName
          )}
        >
          {children}
        </div>
      </section>

      {/* Monolithic frosted coverslip: single continuous glass sheet with etched label */}
      <div className="pointer-events-none absolute inset-0 z-20 flex flex-col bg-primary-500/[0.04] dark:bg-[#0c1a38]/42">
        {/* Continuous diagonal glass specular sheen across the entire plate */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[linear-gradient(128deg,rgba(255,255,255,0.45)_0%,rgba(255,255,255,0.12)_30%,rgba(255,255,255,0)_58%)] dark:bg-[linear-gradient(128deg,rgba(255,255,255,0.09)_0%,rgba(255,255,255,0.03)_30%,rgba(255,255,255,0)_58%)]"
        />

        {/* Subtle specular top edge of the glass coverslip */}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-px bg-white/80 dark:bg-white/20"
        />

        {/* Calm laser-etched status text fused directly into the top of the glass */}
        <div className="relative z-10 h-[28px] pt-1 shrink-0 px-5 flex items-center justify-center text-center text-[9px] leading-none font-bold uppercase tracking-[0.16em] text-primary-700/65 dark:text-primary-200/50">
          <span>{label}</span>
        </div>
      </div>
    </div>
  );
}

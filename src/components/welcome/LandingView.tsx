import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ShieldCheck,
  Layers,
  Calculator,
  ChevronRight,
  FlaskConical,
  Sun,
  Moon,
} from 'lucide-react';
import { SproutlyLogo } from '../ui/SproutlyLogo';

interface LandingViewProps {
  onStart: () => void;
  onStartDemo?: () => void;
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
}

const capabilities = [
  {
    index: '01',
    icon: ShieldCheck,
    iconColor: 'text-deposit-600 dark:text-deposit-400',
    iconBg: 'bg-deposit-500/10 dark:bg-deposit-500/15 border-deposit-500/20',
    title: 'Данные под вашим контролем',
    desc: 'Локальное хранение и облачная синхронизация по выбору.',
  },
  {
    index: '02',
    icon: Layers,
    iconColor: 'text-primary-600 dark:text-primary-400',
    iconBg: 'bg-primary-500/10 dark:bg-primary-500/15 border-primary-500/20',
    title: 'Единая картина финансов',
    desc: 'Вклады, счета, наличные, инвестиции и криптоактивы с аналитикой.',
  },
  {
    index: '03',
    icon: Calculator,
    iconColor: 'text-invest-600 dark:text-invest-400',
    iconBg: 'bg-invest-500/10 dark:bg-invest-500/15 border-invest-500/20',
    title: 'Доходы и налоговая аналитика',
    desc: 'Расчёт НДФЛ и прогнозы выплат.',
  },
];

export const LandingView: React.FC<LandingViewProps> = ({
  onStart,
  onStartDemo,
  theme = 'light',
  onToggleTheme,
}) => {
  const shouldReduceMotion = useReducedMotion();

  // Pure opacity fade avoids fractional transform scaling that blurs glyphs mid-animation
  const fadeTransition = shouldReduceMotion
    ? { duration: 0 }
    : { duration: 0.28, ease: [0.22, 1, 0.36, 1] as const };

  return (
    <motion.div
      initial={{ opacity: shouldReduceMotion ? 1 : 0 }}
      animate={{ opacity: 1, transition: fadeTransition }}
      exit={{
        opacity: 0,
        transition: { duration: shouldReduceMotion ? 0 : 0.16, ease: 'easeIn' },
      }}
      className="relative flex min-h-[100svh] w-full flex-col bg-slate-50 font-sans text-slate-900 antialiased selection:bg-deposit-500/25 dark:bg-[#0B0F19] dark:text-white"
    >
      {/* Static ambient gradients — zero GPU blur repainting, consistent glass tinting */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(60%_50%_at_12%_10%,rgba(20,184,166,0.09),transparent_70%),radial-gradient(50%_45%_at_88%_14%,rgba(59,130,246,0.09),transparent_70%)] dark:bg-[radial-gradient(60%_50%_at_12%_10%,rgba(20,184,166,0.12),transparent_70%),radial-gradient(50%_45%_at_88%_14%,rgba(59,130,246,0.12),transparent_70%)]"
      />

      {/* Quiet top bar matching app brand lockup */}
      <header className="relative mx-auto flex w-full max-w-6xl items-center justify-between px-5 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-4 sm:px-8 sm:pt-7">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200/50 bg-white/60 shadow-lg shadow-primary-500/10 backdrop-blur-md dark:border-white/10 dark:bg-slate-950/60 sm:h-10 sm:w-10">
            <SproutlyLogo className="h-5 w-5 text-primary-500 drop-shadow-[0_0_8px_rgba(var(--rgb-primary),0.4)] dark:text-primary-400 sm:h-6 sm:w-6" />
          </div>
          <span className="block font-mono text-lg font-black leading-tight tracking-tighter text-slate-950 uppercase whitespace-nowrap dark:text-white">
            SPROUTLY
            <span className="mx-0.5 inline-block h-1 w-1 rounded-full bg-primary-500 animate-pulse" />
            <span className="text-primary-500 dark:text-primary-400">PRO</span>
          </span>
        </div>

        {onToggleTheme && (
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'light' ? 'Включить тёмную тему' : 'Включить светлую тему'}
            title={theme === 'light' ? 'Включить тёмную тему' : 'Включить светлую тему'}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200/70 bg-white/80 text-slate-600 shadow-sm transition-[color,background-color,border-color] duration-200 hover:border-slate-300 hover:bg-white hover:text-slate-900 dark:border-white/[0.08] dark:bg-slate-900/80 dark:text-slate-300 dark:hover:border-white/20 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
          >
            {theme === 'light' ? (
              <Moon className="h-4 w-4 stroke-[1.75px]" />
            ) : (
              <Sun className="h-4 w-4 stroke-[1.75px]" />
            )}
          </button>
        )}
      </header>

      {/* Main layout: mobile & portrait tablet center Hero -> Capabilities -> CTAs in a cohesive column; lg+ splits Left (Hero + CTAs) / Right (Capabilities) */}
      <main className="relative mx-auto flex w-full max-w-6xl flex-1 items-center px-5 py-6 sm:px-8 sm:py-10 lg:py-14">
        <div className="mx-auto grid w-full max-w-xl grid-cols-1 gap-y-7 md:gap-y-9 lg:max-w-none lg:grid-cols-12 lg:gap-x-12 lg:gap-y-7">
          {/* 1. Hero copy */}
          <section className="flex flex-col items-center text-center lg:col-span-7 lg:col-start-1 lg:row-start-1 lg:items-start lg:self-end lg:text-left">
            <p className="mb-3.5 text-[11px] font-bold tracking-[0.16em] text-slate-500 uppercase dark:text-slate-400">
              Аналитика и планирование
            </p>

            <h1 className="text-[2.125rem] font-bold leading-[1.08] tracking-[-0.03em] text-slate-900 dark:text-white sm:text-[2.5rem] md:text-[2.85rem] lg:text-[3.125rem] xl:text-[3.5rem]">
              Полная картина
              <span className="block">
                ваших{' '}
                <span className="text-deposit-600 dark:text-deposit-400">
                  финансов
                </span>
              </span>
            </h1>

            <p className="mt-4 max-w-[30rem] text-[15px] font-normal leading-[1.55] text-slate-600 dark:text-slate-300 sm:mt-5 sm:text-base md:text-[17px] lg:max-w-[35rem] lg:text-lg xl:text-[19px]">
              Вклады, накопления, инвестиции и&nbsp;налоги в&nbsp;единой системе&nbsp;учёта.
            </p>
          </section>

          {/* 2. Capabilities card (second on mobile/portrait tablet, right column on lg+) */}
          <aside className="lg:col-span-5 lg:col-start-8 lg:row-start-1 lg:row-span-2 lg:self-center">
            <div className="overflow-hidden rounded-[1.75rem] border border-slate-200/80 bg-white/90 shadow-sm dark:border-white/[0.08] dark:bg-slate-900/80 dark:shadow-none">
              <div className="flex items-center justify-between border-b border-slate-200/70 px-5 py-3.5 dark:border-white/[0.06] sm:px-6 md:px-7 lg:px-6">
                <span className="text-[10px] font-bold tracking-widest text-slate-500 uppercase dark:text-slate-400">
                  Возможности Sproutly
                </span>
                <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                  01 — 03
                </span>
              </div>

              <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06]">
                {capabilities.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.index}
                      className="flex items-start gap-4 px-5 py-4 text-left sm:px-6 sm:py-5 md:px-7 md:py-5.5 lg:px-6 lg:py-5"
                    >
                      <div
                        className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${item.iconBg}`}
                      >
                        <Icon className={`h-[18px] w-[18px] stroke-[1.9px] ${item.iconColor}`} />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <h2 className="text-[15px] font-bold leading-snug text-slate-900 dark:text-white">
                            {item.title}
                          </h2>
                          <span className="font-mono text-[11px] font-medium tabular-nums text-slate-400 dark:text-slate-500">
                            {item.index}
                          </span>
                        </div>
                        <p className="mt-1 text-[13px] font-normal leading-[1.5] text-slate-600 dark:text-slate-400 md:text-[14px] lg:text-[13px]">
                          {item.desc}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </aside>

          {/* 3. Primary & Demo CTAs (bottom on mobile/portrait tablet, under hero copy on lg+) */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-center lg:col-span-7 lg:col-start-1 lg:row-start-2 lg:justify-start lg:self-start">
            <button
              type="button"
              onClick={onStart}
              className="group inline-flex min-h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-2xl bg-deposit-600 px-7 text-sm font-bold text-white shadow-sm transition-[background-color,box-shadow] duration-200 hover:bg-deposit-700 hover:shadow-md active:bg-deposit-800 dark:bg-deposit-500 dark:text-slate-950 dark:hover:bg-deposit-400 sm:min-h-[54px] sm:min-w-[216px] sm:w-auto sm:px-8 sm:text-[15px] lg:min-w-0 cursor-pointer"
            >
              <span>Начать работу</span>
              <ChevronRight className="h-4 w-4 shrink-0 stroke-[2.25px] transition-transform duration-200 group-hover:translate-x-0.5" />
            </button>

            {onStartDemo && (
              <button
                type="button"
                onClick={onStartDemo}
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-2xl border border-primary-500/30 bg-primary-500/10 px-7 text-sm font-bold text-primary-700 shadow-sm backdrop-blur-xl transition-[color,background-color,border-color] duration-200 hover:border-primary-500/50 hover:bg-primary-500/15 dark:border-primary-400/30 dark:bg-[#0a1633]/90 dark:text-primary-300 dark:hover:border-primary-400/50 dark:hover:bg-[#0e1f47] sm:min-h-[54px] sm:min-w-[216px] sm:w-auto sm:px-8 sm:text-[15px] lg:min-w-0 cursor-pointer"
              >
                <FlaskConical className="h-4 w-4 shrink-0 stroke-[2px]" />
                <span>Посмотреть демо</span>
              </button>
            )}
          </div>
        </div>
      </main>

      {/* Quiet footer */}
      <footer className="relative mx-auto flex w-full max-w-6xl items-center justify-center border-t border-slate-200/60 px-5 pt-4 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] text-xs text-slate-500 dark:border-white/[0.06] dark:text-slate-400 sm:px-8 sm:pb-6 lg:justify-start">
        <span>Sproutly.Pro — персональный учёт финансов</span>
      </footer>
    </motion.div>
  );
};
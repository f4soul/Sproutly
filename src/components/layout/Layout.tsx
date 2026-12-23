import { logger } from '../../lib/logger';
import React, { useState, useEffect, useRef, Fragment } from 'react';
import { LayoutDashboard, Settings as SettingsIcon, Moon, Sun, User, LogOut, Landmark, HandCoins, CalendarDays, CheckCircle2, AlertTriangle, Sparkles, Map, FlaskConical, RotateCcw } from 'lucide-react';
import { cn } from '../../lib/utils';
import { auth, signInWithGoogle, logout } from '../../config/firebase';
import { useAuthState } from 'react-firebase-hooks/auth';
import { DEMO_USER_ID, getDataMode, getDbForMode, isDemoMode, liveDb, syncWithFirebase, trackModeOperation } from '../../config/db';
import { showToast } from '../../lib/toast';
import { motion, AnimatePresence, useScroll, useMotionValueEvent, LayoutGroup } from 'motion/react';
import { Menu, Transition, Dialog } from '@headlessui/react';
import { useSettings } from '../../context/SettingsContext';
import { useDataMode } from '../../context/DataModeContext';
import { SproutlyLogo } from '../ui/SproutlyLogo';
import { ReleaseNotesDialog } from '../ui/ReleaseNotesDialog';
import { EnterDemoConfirmModal, ResetDemoConfirmModal } from '../ui/DemoModeModals';
import { applyThemeToDom } from '../../lib/theme';

interface LayoutProps {
  children: React.ReactNode;
  activeTab: 'dashboard' | 'deposits' | 'ndfl' | 'settings' | 'calendar';
  onTabChange: (tab: 'dashboard' | 'deposits' | 'ndfl' | 'settings' | 'calendar') => void;
  theme: 'light' | 'dark';
  isLocked?: boolean;
}

function AnimatedCloudSync({ className }: { className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      {/* Cloud outline */}
      <path d="M20.996 15.251C21.5072 14.5894 21.824 13.7984 21.9108 12.9668C21.9976 12.1353 21.851 11.2959 21.4875 10.543C21.124 9.79006 20.5578 9.1533 19.8526 8.70412C19.1474 8.25495 18.331 8.01113 17.495 8H15.705C15.4205 7.04873 14.937 6.16887 14.2864 5.41882C13.6358 4.66877 12.8331 4.06571 11.9316 3.64967C11.03 3.23363 10.0503 3.01414 9.05747 3.00577C8.06461 2.9974 7.08134 3.20034 6.17293 3.60111C5.26452 4.00189 4.45176 4.59133 3.78862 5.3303C3.12548 6.06927 2.62713 6.94086 2.32666 7.88719C2.02619 8.83353 1.93048 9.83296 2.04589 10.8191C2.16129 11.8053 2.48516 12.7556 2.996 13.607" />
      {/* Sync arrows */}
      <g className="animate-spin-slow" style={{ transformOrigin: "12px 17px" }}>
        <path d="M7.465 19L9 20.605C9.57404 21.1567 10.2715 21.5633 11.0344 21.7911C11.7973 22.0188 12.6036 22.0611 13.3861 21.9144C14.1687 21.7676 14.9049 21.4362 15.5334 20.9475C16.162 20.4589 16.6648 19.8272 17 19.105" />
        <path d="M7.465 23V19H11.465" />
        <path d="M16.535 11V15H12.535" />
        <path d="M16.535 15L15 13.395C14.426 12.8433 13.7285 12.4367 12.9656 12.2089C12.2027 11.9812 11.3964 11.9389 10.6139 12.0856C9.83133 12.2323 9.09515 12.5638 8.46657 13.0525C7.83799 13.5411 7.33519 14.1728 7 14.895" />
      </g>
    </svg>
  );
}

function SyncStatusCircle({
  syncStatus,
  onRetry,
  className,
}: {
  syncStatus: 'idle' | 'syncing' | 'success' | 'error';
  onRetry: (e: React.MouseEvent) => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={(e) => onRetry(e)}
      className={cn(
        "w-9 h-9 p-0 rounded-full flex items-center justify-center border shrink-0 outline-none transition-all duration-300 relative select-none active:scale-95 after:content-[''] after:absolute after:-inset-1.5",
        syncStatus === 'error'
          ? "cursor-pointer bg-rose-50/80 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-200/50 dark:border-rose-500/20 hover:bg-rose-100/90 dark:hover:bg-rose-500/20 shadow-sm"
          : "bg-primary-50/80 dark:bg-primary-500/10 text-primary-600 dark:text-primary-400 border-primary-200/50 dark:border-primary-500/20 shadow-sm",
        className
      )}
      title={
        syncStatus === 'error'
          ? "Ошибка синхронизации. Нажмите для повторной попытки."
          : syncStatus === 'syncing'
            ? "Синхронизация..."
            : "Синхронизировано"
      }
      aria-label={
        syncStatus === 'error'
          ? "Ошибка синхронизации. Нажмите для повторной попытки."
          : syncStatus === 'syncing'
            ? "Синхронизация..."
            : "Синхронизировано"
      }
    >
      <div className="w-4 h-4 flex items-center justify-center shrink-0 pointer-events-none">
        <AnimatePresence mode="wait">
          {syncStatus === 'syncing' && (
            <motion.div
              key="syncing"
              initial={{ scale: 0.5, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.5, opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="w-4 h-4 flex items-center justify-center shrink-0"
            >
              <AnimatedCloudSync className="w-4 h-4 block" />
            </motion.div>
          )}
          {syncStatus === 'success' && (
            <motion.div
              key="success"
              initial={{ scale: 0.5, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.5, opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="w-4 h-4 flex items-center justify-center shrink-0"
            >
              <CheckCircle2 className="w-4 h-4 block stroke-[2px]" />
            </motion.div>
          )}
          {syncStatus === 'error' && (
            <motion.div
              key="error"
              initial={{ scale: 0.5, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.5, opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="w-4 h-4 flex items-center justify-center shrink-0 text-rose-600 dark:text-rose-400"
            >
              <AlertTriangle className="w-4 h-4 block stroke-[2px]" />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </button>
  );
}

export function Layout({ children, activeTab, onTabChange, theme, isLocked = false }: LayoutProps) {
  const [user] = useAuthState(auth);
  const { isDemo, isSwitching, enterDemo, resetDemo, exitDemo } = useDataMode();
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'success' | 'error'>('idle');
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [showEnterDemoConfirm, setShowEnterDemoConfirm] = useState(false);
  const [showResetDemoConfirm, setShowResetDemoConfirm] = useState(false);
  const cancelLogoutRef = useRef<HTMLButtonElement>(null);
  const { appSettings } = useSettings();
  const [isMobileHeaderHidden, setIsMobileHeaderHidden] = useState(false);
  const { scrollY } = useScroll();

  useMotionValueEvent(scrollY, "change", (latest) => {
    if (typeof document !== "undefined" && document.querySelector('[role="dialog"]')) {
      return;
    }
    const previous = scrollY.getPrevious() ?? 0;
    const diff = latest - previous;
    if (diff > 6 && latest > 100) {
      setIsMobileHeaderHidden((prev) => (prev ? prev : true));
    } else if (diff < -6 || latest <= 20) {
      setIsMobileHeaderHidden((prev) => (prev ? false : prev));
    }
  });

  useEffect(() => {
    let timeoutId: NodeJS.Timeout;

    const handleSync = (e: Event) => {
      const customEvent = e as CustomEvent<{ status: 'syncing' | 'success' | 'error'; error?: any }>;
      setSyncStatus(customEvent.detail.status);

      clearTimeout(timeoutId);

      if (customEvent.detail.status === 'success') {
        timeoutId = setTimeout(() => {
          setSyncStatus('idle');
        }, 1500);
      } else if (customEvent.detail.status === 'error') {
        const error = customEvent.detail.error;
        let errMsg = 'Ошибка при синхронизации данных';

        if (error) {
          const rawMessage = error instanceof Error ? error.message : String(error);
          try {
            if (rawMessage.startsWith('{') && rawMessage.endsWith('}')) {
              const parsed = JSON.parse(rawMessage);
              const errText = parsed.error || '';
              if (errText.includes('permission') || errText.includes('insufficient')) {
                errMsg = 'Ошибка синхронизации: недостаточный уровень доступа (проверьте авторизацию)';
              } else {
                errMsg = `Ошибка синхронизации: ${errText}`;
              }
            } else if (rawMessage.includes('permission') || rawMessage.includes('insufficient')) {
              errMsg = 'Ошибка синхронизации: недостаточный уровень доступа или сессия истекла';
            } else {
              errMsg = `Ошибка синхронизации: ${rawMessage}`;
            }
          } catch (err) {
            errMsg = `Ошибка синхронизации: ${rawMessage}`;
          }
        }

        showToast(errMsg, 'error', { duration: 6000 });
      } else if (customEvent.detail.status === 'syncing') {
        // useAppState handles this
      }
    };

    window.addEventListener('app:sync', handleSync);
    return () => {
      window.removeEventListener('app:sync', handleSync);
      clearTimeout(timeoutId);
    };
  }, []);

  const handleRetrySync = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isDemoMode()) return;
    if (syncStatus === 'error') {
      showToast('Запуск принудительной синхронизации...', 'info');
      setSyncStatus('syncing');
      syncWithFirebase().catch(err => {
        logger.error('Manual retry sync failed:', err);
      });
    }
  };

  const toggleTheme = (e?: React.MouseEvent) => {
    if (e) e.preventDefault();
    const activeMode = getDataMode();
    const targetDb = getDbForMode(activeMode);
    const nextTheme: 'light' | 'dark' = theme === 'light' ? 'dark' : 'light';
    // Synchronously apply theme to DOM immediately before async DB or React operations
    applyThemeToDom(nextTheme, { persist: activeMode === 'live' });
    trackModeOperation(
      activeMode,
      targetDb.appSettings.update('main', { theme: nextTheme, themeSource: 'manual', updatedAt: Date.now() })
    ).catch(err => {
      logger.error('Failed to update theme setting:', err);
    });
  };

  const handleToggleTourHints = async (nextVal: boolean) => {
    const activeMode = getDataMode();
    const targetDb = getDbForMode(activeMode);
    try {
      const settings = await targetDb.appSettings.get('main');
      if (settings) {
        await trackModeOperation(
          activeMode,
          targetDb.appSettings.put({
            ...settings,
            tourCompleted: !nextVal,
            tourCompletedAssets: !nextVal,
            tourCompletedIncome: !nextVal,
            updatedAt: Date.now(),
            userId: activeMode === 'demo' ? DEMO_USER_ID : (auth.currentUser?.uid || 'guest')
          })
        );
        if (activeMode === 'live') {
          syncWithFirebase().catch(logger.error);
        }
        showToast(nextVal ? 'Подсказки включены для всех разделов' : 'Подсказки отключены');
      }
    } catch (e) {
      logger.error(e);
    }
  };

  const handleConfirmEnterDemo = async () => {
    setShowEnterDemoConfirm(false);
    await enterDemo();
    onTabChange('dashboard');
  };

  const handleConfirmResetDemo = async () => {
    setShowResetDemoConfirm(false);
    await resetDemo();
  };

  const handleExitDemo = async () => {
    await exitDemo();
    onTabChange('dashboard');
  };

  return (
    <div className={cn(
      "min-h-[100dvh] flex flex-col md:flex-row",
      theme === 'dark' ? "bg-slate-950 text-white" : "bg-slate-50 text-slate-950"
    )}>
      {/* Sidebar for Desktop */}
      <aside 
        className="hidden md:flex flex-col w-68 bg-white dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800 px-5 lg:px-8 fixed h-full z-40 transition-shadow duration-300 overflow-y-auto scrollbar-hide shadow-[8px_0_32px_rgba(0,0,0,0.02)] dark:shadow-[8px_0_48px_rgba(0,0,0,0.5)]"
        style={{
          paddingTop: 'calc(env(safe-area-inset-top, 0px) + 2rem)',
          paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 2rem)'
        }}
      >
        <div className="flex flex-col gap-6 mb-8 lg:mb-12">
          <div 
            className="flex items-center gap-2.5 group cursor-pointer px-0" 
            onClick={() => onTabChange('dashboard')}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onTabChange('dashboard');
              }
            }}
          >
            <div className="bg-white/60 dark:bg-slate-950/60 backdrop-blur-md border border-slate-200/50 dark:border-white/10 w-10 h-10 flex items-center justify-center rounded-xl shadow-lg shadow-primary-500/10 transition-all group-hover:scale-105 active:scale-95 mx-0 shrink-0">
              <SproutlyLogo className="w-6 h-6 text-primary-500 dark:text-primary-400 drop-shadow-[0_0_8px_rgba(var(--rgb-primary),0.4)]" />
            </div>
            <div className="min-w-0 flex flex-col justify-center gap-0.5">
              <span className="block font-black text-lg tracking-tighter text-slate-950 dark:text-white font-mono uppercase whitespace-nowrap leading-tight">
                SPROUTLY<span className="inline-block w-1 h-1 bg-primary-500 rounded-full animate-pulse mx-0.5" /><span className="text-primary-500 dark:text-primary-400">PRO</span>
              </span>
              {isDemo && (
                <span className="self-start inline-flex items-center text-[8px] font-black uppercase tracking-widest leading-none shrink-0 text-primary-600 dark:text-primary-400 whitespace-nowrap max-w-fit">
                  Демо
                </span>
              )}
            </div>
          </div>
        </div>

        <nav className="flex flex-col gap-2">
          <LayoutGroup id="desktop-nav">
            <NavItem
              active={activeTab === 'dashboard'}
              onClick={() => onTabChange('dashboard')}
              icon={<LayoutDashboard className="w-5 h-5 stroke-[1.5px]" />}
              label="Дашборд"
            />
            <NavItem
              active={activeTab === 'deposits'}
              onClick={() => onTabChange('deposits')}
              icon={<Landmark className="w-5 h-5 stroke-[1.5px]" />}
              label="Активы"
            />
            <NavItem
              active={activeTab === 'calendar'}
              onClick={() => onTabChange('calendar')}
              icon={<CalendarDays className="w-5 h-5 stroke-[1.5px]" />}
              label="График"
            />
            <NavItem
              active={activeTab === 'ndfl'}
              onClick={() => onTabChange('ndfl')}
              icon={<HandCoins className="w-5 h-5 stroke-[1.5px]" />}
              label="Доходы"
            />
            <NavItem
              active={activeTab === 'settings'}
              onClick={() => onTabChange('settings')}
              icon={<SettingsIcon className="w-5 h-5 stroke-[1.5px]" />}
              label="Настройки"
            />
          </LayoutGroup>
        </nav>

        <div className="mt-auto flex flex-col gap-2">
          {/* Sync Indicator Desktop */}
          {!isDemo && (
            <motion.div
              initial={false}
              animate={{
                opacity: syncStatus !== 'idle' ? 1 : 0,
                height: syncStatus !== 'idle' ? 'auto' : 0,
                y: syncStatus !== 'idle' ? 0 : 10,
                pointerEvents: syncStatus !== 'idle' ? 'auto' : 'none'
              }}
              transition={{ duration: 0.3, ease: "easeInOut" }}
              className="overflow-hidden flex items-center justify-start"
            >
              <SyncStatusCircle syncStatus={syncStatus} onRetry={handleRetrySync} />
            </motion.div>
          )}

          <div className="flex items-center bg-slate-50/80 dark:bg-slate-900/60 rounded-2xl border border-slate-200/50 dark:border-white/[0.06] p-1 gap-1 shadow-sm">
            <Menu as="div" className="relative flex-1 min-w-0">
              {isDemo ? (
                <Menu.Button className="w-full h-10 flex items-center gap-2.5 px-2 bg-transparent hover:bg-white dark:hover:bg-slate-800/50 rounded-xl transition-colors duration-150 active:scale-100 cursor-pointer outline-none focus:outline-none focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 text-left">
                  <div className="relative shrink-0 flex items-center">
                    <div className="w-7 h-7 rounded-lg bg-primary-500/15 dark:bg-primary-500/20 border border-primary-500/30 dark:border-primary-400/30 flex items-center justify-center text-primary-600 dark:text-primary-400 shadow-sm">
                      <FlaskConical className="w-4 h-4 stroke-[2px]" />
                    </div>
                  </div>
                  <div className="flex flex-col min-w-0 flex-1 justify-center">
                    <div className="truncate text-[11px] font-black leading-tight text-slate-900 dark:text-white uppercase tracking-wider">
                      Демо-режим
                    </div>
                    <div className="text-[8px] font-bold text-primary-600 dark:text-primary-400 uppercase tracking-widest leading-none mt-0.5">
                      Песочница
                    </div>
                  </div>
                </Menu.Button>
              ) : user ? (
                <Menu.Button className="w-full h-10 flex items-center gap-2.5 px-2 bg-transparent hover:bg-white dark:hover:bg-slate-800/50 rounded-xl transition-colors duration-150 active:scale-100 cursor-pointer outline-none focus:outline-none focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0">
                  <div className="relative shrink-0 flex items-center">
                    <img src={user.photoURL || undefined} alt="" className="w-7 h-7 rounded-lg border border-slate-200 dark:border-slate-600 shadow-[0_2px_8px_rgba(0,0,0,0.1)] dark:shadow-[0_2px_8px_rgba(0,0,0,0.4)]" referrerPolicy="no-referrer" />
                  </div>
                  <div className="flex flex-col min-w-0 flex-1 text-left justify-center">
                    <div className="truncate text-[12px] font-black leading-tight text-slate-950 dark:text-white">
                      {user.displayName ? (user.displayName.split(' ').length > 1 ? `${user.displayName.split(' ')[0][0].toUpperCase()}. ${user.displayName.split(' ').slice(1).join(' ')}` : user.displayName) : user.email?.split('@')[0]}
                    </div>
                    {user.displayName && (
                      <div className="text-[8px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                        {user.email}
                      </div>
                    )}
                  </div>
                </Menu.Button>
              ) : (
                <Menu.Button className="w-full h-10 flex items-center gap-2.5 px-2 bg-transparent hover:bg-white dark:hover:bg-slate-800/50 rounded-xl transition-colors duration-150 active:scale-100 cursor-pointer outline-none focus:outline-none focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 text-left">
                  <div className="relative shrink-0 flex items-center">
                    <div className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 dark:text-slate-400 shadow-sm">
                      <User className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="flex flex-col min-w-0 flex-1 justify-center">
                    <div className="truncate text-[11px] font-black leading-tight text-slate-900 dark:text-white uppercase tracking-wider">
                      Гость
                    </div>
                    <div className="text-[8px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest leading-none mt-0.5">
                      Настройки
                    </div>
                  </div>
                </Menu.Button>
              )}
              <Transition
                as={Fragment}
                enter="transition ease-out duration-100"
                enterFrom="transform opacity-0 scale-95 translate-y-2"
                enterTo="transform opacity-100 scale-100 translate-y-0"
                leave="transition ease-in duration-75"
                leaveFrom="transform opacity-100 scale-100 translate-y-0"
                leaveTo="transform opacity-0 scale-95 translate-y-2"
              >
                <Menu.Items className="absolute bottom-full mb-2 left-0 min-w-[220px] w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-[0_16px_40px_rgba(0,0,0,0.1)] dark:shadow-[0_16px_40px_rgba(0,0,0,0.5)] z-50 overflow-hidden outline-none p-2 flex flex-col gap-0.5">
                  {!isDemo && !user && (
                    <>
                      <Menu.Item>
                        {() => (
                          <button
                            onClick={signInWithGoogle}
                            className={cn(
                              "w-full flex items-center justify-center gap-3 px-3 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-colors duration-150 text-white bg-primary-600 hover:bg-primary-500 active:scale-[0.99] shadow-md shadow-primary-500/10 cursor-pointer"
                            )}
                          >
                            <User className="w-4 h-4 shrink-0 text-white" />
                            <span>Войти в аккаунт</span>
                          </button>
                        )}
                      </Menu.Item>
                      <div className="h-px bg-slate-200/60 dark:bg-slate-800/70 my-1.5 mx-1" />
                    </>
                  )}

                  <Menu.Item>
                    {({ active }) => (
                      <button
                        onClick={() => {
                          setTimeout(() => window.dispatchEvent(new Event('app:show_release_notes')), 150);
                        }}
                        className={cn(
                          "w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-colors whitespace-nowrap cursor-pointer",
                          active ? "bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-500" : "text-slate-600 dark:text-slate-300"
                        )}
                      >
                        <Sparkles className="w-5 h-5 shrink-0" />
                        <span>Что нового?</span>
                      </button>
                    )}
                  </Menu.Item>

                  <Menu.Item>
                    {({ close }) => {
                      const showTourHints = appSettings
                        ? !(appSettings.tourCompleted && appSettings.tourCompletedAssets && appSettings.tourCompletedIncome)
                        : false;
                      return (
                        <div className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300">
                          <div className="flex items-center gap-3">
                            <Map className="w-5 h-5 shrink-0" />
                            <span>Подсказки</span>
                          </div>
                          <button
                            onClick={async () => {
                              await handleToggleTourHints(!showTourHints);
                              close();
                            }}
                            className={cn(
                              "relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none after:content-[''] after:absolute after:-inset-y-3 after:-inset-x-2",
                              showTourHints ? "bg-teal-500 shadow-[0_0_10px_rgba(20,184,166,0.3)]" : "bg-slate-200 dark:bg-slate-800"
                            )}
                            role="switch"
                            aria-checked={showTourHints}
                            aria-label="Переключить подсказки"
                          >
                            <span
                              className={cn(
                                "pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-md transition duration-200 ease-in-out",
                                showTourHints ? "translate-x-4" : "translate-x-0"
                              )}
                            />
                          </button>
                        </div>
                      );
                    }}
                  </Menu.Item>

                  {!isDemo && (
                    <Menu.Item>
                      {({ active }) => (
                        <button
                          onClick={() => setShowEnterDemoConfirm(true)}
                          className={cn(
                            "w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-colors whitespace-nowrap cursor-pointer",
                            active ? "bg-primary-50 dark:bg-primary-500/10 text-primary-600 dark:text-primary-400" : "text-slate-600 dark:text-slate-300"
                          )}
                        >
                          <FlaskConical className="w-5 h-5 shrink-0" />
                          <span>Демо-режим</span>
                        </button>
                      )}
                    </Menu.Item>
                  )}

                  {isDemo && (
                    <>
                      <div className="h-px bg-slate-200/60 dark:bg-slate-800/70 my-1.5 mx-1" />
                      <Menu.Item>
                        {({ active }) => (
                          <button
                            onClick={() => setShowResetDemoConfirm(true)}
                            className={cn(
                              "w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-colors whitespace-nowrap cursor-pointer",
                              active ? "bg-primary-50 dark:bg-primary-500/10 text-primary-600 dark:text-primary-400" : "text-slate-600 dark:text-slate-300"
                            )}
                          >
                            <RotateCcw className="w-5 h-5 shrink-0" />
                            <span>Сбросить песочницу</span>
                          </button>
                        )}
                      </Menu.Item>
                      <Menu.Item>
                        {({ active }) => (
                          <button
                            onClick={handleExitDemo}
                            className={cn(
                              "w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-colors whitespace-nowrap cursor-pointer",
                              active ? "bg-rose-50 dark:bg-rose-500/10 text-rose-600" : "text-rose-500"
                            )}
                          >
                            <LogOut className="w-5 h-5 shrink-0" />
                            <span>Выйти из демо</span>
                          </button>
                        )}
                      </Menu.Item>
                    </>
                  )}

                  {!isDemo && user && (
                    <>
                      <div className="h-px bg-slate-200/60 dark:bg-slate-800/70 my-1.5 mx-1" />
                      <Menu.Item>
                        {({ active }) => (
                          <button
                            onClick={() => setShowLogoutConfirm(true)}
                            className={cn(
                              "w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-colors whitespace-nowrap cursor-pointer",
                              active ? "bg-rose-50 dark:bg-rose-500/10 text-rose-600" : "text-rose-500"
                            )}
                          >
                            <LogOut className="w-5 h-5 shrink-0" />
                            <span>Выйти из аккаунта</span>
                          </button>
                        )}
                      </Menu.Item>
                    </>
                  )}
                </Menu.Items>
              </Transition>
            </Menu>

            <div className="w-px h-5 shrink-0 bg-slate-200/80 dark:bg-white/[0.08]" />

            <button
              onClick={toggleTheme}
              className="w-9 h-9 flex items-center justify-center rounded-xl bg-transparent text-slate-500 dark:text-slate-400 transition-colors duration-150 hover:bg-white dark:hover:bg-slate-800/60 hover:text-slate-800 dark:hover:text-slate-200 active:scale-100 focus:outline-none focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 shrink-0"
              title={theme === 'light' ? 'Включить темную тему' : 'Включить светлую тему'}
            >
              {theme === 'light' ? <Moon className="w-5 h-5 stroke-[1.5px]" /> : <Sun className="w-5 h-5 stroke-[1.5px]" />}
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Status Bar Shield: prevents scrolled page content from colliding with iOS clock, battery, and Dynamic Island */}
      <div
        className={cn(
          "md:hidden fixed top-0 inset-x-0 z-[55] pointer-events-none transition-colors duration-200",
          theme === 'dark' ? "bg-slate-950" : "bg-slate-50"
        )}
        style={{ height: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}
        aria-hidden="true"
      />

      {/* Header for Mobile */}
      <div className="md:hidden">
        <motion.header
          initial={false}
          animate={{ y: isMobileHeaderHidden ? -100 : 0, opacity: isMobileHeaderHidden ? 0 : 1 }}
          transition={{ type: "spring", stiffness: 300, damping: 30 }}
          className="md:hidden fixed z-[60] left-2 right-2 h-16 px-4 flex items-center justify-between bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-panel shadow-panel dark:shadow-panel-dark"
          style={{ top: 'calc(env(safe-area-inset-top) + 16px)' }}
        >
          <div 
            className="flex items-center gap-2 active:scale-95 transition-transform cursor-pointer" 
            onClick={() => onTabChange('dashboard')}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onTabChange('dashboard');
              }
            }}
          >
            <div className="bg-white/60 dark:bg-slate-950/60 backdrop-blur-md border border-slate-200/50 dark:border-white/10 w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center rounded-xl shadow-lg shadow-primary-500/10 shrink-0">
              <SproutlyLogo className="w-5 h-5 sm:w-6 sm:h-6 text-primary-500 dark:text-primary-400 drop-shadow-[0_0_8px_rgba(var(--rgb-primary),0.4)]" />
            </div>
            <div className="min-w-0 flex flex-col justify-center gap-0.5">
              <span className="font-black text-lg tracking-tighter text-slate-950 dark:text-white font-mono uppercase whitespace-nowrap leading-tight">
                SPROUTLY<span className="inline-block w-1 h-1 bg-primary-500 rounded-full animate-pulse mx-0.5" /><span className="text-primary-500 dark:text-primary-400">PRO</span>
              </span>
              {isDemo && (
                <span className="self-start inline-flex items-center text-[8px] font-black uppercase tracking-widest leading-none shrink-0 text-primary-600 dark:text-primary-400 whitespace-nowrap max-w-fit">
                  Демо
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Mobile Quick Exit Demo Button */}
            {isDemo && (
              <button
                type="button"
                disabled={isSwitching}
                onClick={handleExitDemo}
                className="w-9 h-9 rounded-xl border border-primary-500/30 dark:border-primary-400/30 bg-primary-500/10 dark:bg-[#0a1633]/90 backdrop-blur-xl text-primary-700 dark:text-primary-300 flex items-center justify-center shadow-sm active:scale-95 transition-all disabled:opacity-50 shrink-0 cursor-pointer"
                title="Выйти из демо"
                aria-label="Выйти из демо"
              >
                <LogOut className="w-4 h-4 stroke-[2px]" />
              </button>
            )}

            {/* Mobile Sync Status Circle - slides out smoothly from behind burger menu */}
            <AnimatePresence>
              {!isDemo && syncStatus !== 'idle' && (
                <motion.div
                  key="mobile-header-sync"
                  initial={{ width: 0, opacity: 0, x: 20, scale: 0.85, marginRight: 0 }}
                  animate={{ width: 36, opacity: 1, x: 0, scale: 1, marginRight: 2 }}
                  exit={{ width: 0, opacity: 0, x: 20, scale: 0.85, marginRight: 0 }}
                  transition={{ type: "spring", stiffness: 420, damping: 28 }}
                  className="overflow-hidden flex items-center justify-end shrink-0"
                >
                  <SyncStatusCircle syncStatus={syncStatus} onRetry={handleRetrySync} />
                </motion.div>
              )}
            </AnimatePresence>

            <Menu as="div" className="relative">
              {({ open }) => (
                <>
                  <Menu.Button
                    className={cn(
                      "w-10 h-10 flex items-center justify-center relative rounded-xl border shrink-0 outline-none",
                      "transition-all duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] active:scale-95",
                      open
                        ? "bg-white dark:bg-slate-800 text-slate-800 dark:text-white border-slate-300 dark:border-slate-700 shadow-md"
                        : "bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-800/50 hover:bg-white dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 shadow-sm"
                    )}
                    aria-label={open ? "Закрыть меню" : "Открыть меню"}
                  >
                    <div className="w-5 h-5 flex flex-col justify-center items-center relative text-current select-none pointer-events-none">
                      <span className={cn(
                        "absolute h-[1.5px] rounded-full bg-current transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]",
                        open ? "w-5 rotate-45 translate-y-0" : "w-4 -translate-y-1"
                      )} />
                      <span className={cn(
                        "absolute h-[1.5px] rounded-full bg-current transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]",
                        open ? "w-5 -rotate-45 translate-y-0" : "w-4 translate-y-1"
                      )} />
                    </div>
                  </Menu.Button>
                  <Transition
                    as={Fragment}
                    enter="transition ease-out duration-100"
                    enterFrom="transform opacity-0 scale-95 translate-y-2"
                    enterTo="transform opacity-100 scale-100 translate-y-0"
                    leave="transition ease-in duration-75"
                    leaveFrom="transform opacity-100 scale-100 translate-y-0"
                    leaveTo="transform opacity-0 scale-95 translate-y-2"
                  >
                    <Menu.Items className="absolute right-0 mt-2 min-w-[240px] w-max bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-panel shadow-panel dark:shadow-panel-dark z-50 overflow-hidden outline-none p-1.5 flex flex-col gap-1">
                      {isDemo ? (
                        <div className="flex items-center gap-3 px-3 py-3 border-b border-slate-100 dark:border-slate-800/50 mb-1.5">
                          <div className="w-10 h-10 rounded-xl bg-primary-500/15 dark:bg-primary-500/20 border border-primary-500/30 dark:border-primary-400/30 flex items-center justify-center text-primary-600 dark:text-primary-400 shrink-0 shadow-sm">
                            <FlaskConical className="w-5 h-5 stroke-[2px]" />
                          </div>
                          <div className="flex flex-col min-w-0">
                            <div className="truncate text-[14px] font-black leading-tight text-slate-950 dark:text-white">
                              Демо-режим
                            </div>
                            <div className="text-[11px] text-primary-600 dark:text-primary-400 font-medium truncate mt-[1px]">
                              Песочница
                            </div>
                          </div>
                        </div>
                      ) : user ? (
                        <div className="flex items-center gap-3 px-3 py-3 border-b border-slate-100 dark:border-slate-800/50 mb-1.5">
                          <img src={user.photoURL || undefined} alt="" className="w-10 h-10 rounded-xl object-cover shrink-0 border border-slate-200 dark:border-slate-700 shadow-sm" referrerPolicy="no-referrer" />
                          <div className="flex flex-col min-w-0">
                            <div className="truncate text-[14px] font-black leading-tight text-slate-950 dark:text-white">
                              {user.displayName || user.email?.split('@')[0]}
                            </div>
                            {user.displayName && (
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium truncate mt-[1px]">
                                {user.email}
                              </div>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="px-1 py-1 mb-1.5 border-b border-slate-100 dark:border-slate-800/50">
                          <button
                            onClick={() => { signInWithGoogle(); }}
                            className="w-full h-10 flex items-center justify-center gap-3 bg-primary-500 hover:bg-primary-600 text-white font-bold text-sm rounded-xl shadow-lg shadow-primary-500/20 active:scale-95 transition-all"
                          >
                            <User className="w-4 h-4 stroke-[2px]" />
                            Войти
                          </button>
                        </div>
                      )}

                      <Menu.Item>
                        {({ active }) => (
                          <button
                            onClick={(e) => { e.preventDefault(); toggleTheme(); }}
                            className={cn(
                              "w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap",
                              active ? "bg-slate-50 dark:bg-slate-800/50 text-slate-950 dark:text-white" : "text-slate-600 dark:text-slate-300"
                            )}
                          >
                            <div className="flex items-center gap-3">
                              {theme === 'light' ? <Moon className="w-5 h-5 shrink-0" /> : <Sun className="w-5 h-5 shrink-0" />}
                              <span>{theme === 'light' ? 'Темная тема' : 'Светлая тема'}</span>
                            </div>
                          </button>
                        )}
                      </Menu.Item>

                      <Menu.Item>
                        {({ active }) => (
                          <button
                            onClick={() => {
                              setTimeout(() => window.dispatchEvent(new Event('app:show_release_notes')), 150);
                            }}
                            className={cn(
                              "w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap",
                              active ? "bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-500" : "text-slate-600 dark:text-slate-300"
                            )}
                          >
                            <div className="flex items-center gap-3">
                              <Sparkles className="w-5 h-5 shrink-0" />
                              <span>Что нового?</span>
                            </div>
                          </button>
                        )}
                      </Menu.Item>

                      <Menu.Item>
                        {({ close }) => {
                          const showTourHints = appSettings
                            ? !(appSettings.tourCompleted && appSettings.tourCompletedAssets && appSettings.tourCompletedIncome)
                            : false;
                          return (
                            <div className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300">
                              <div className="flex items-center gap-3">
                                <Map className="w-5 h-5 shrink-0" />
                                <span>Подсказки</span>
                              </div>
                              <button
                                onClick={async () => {
                                  await handleToggleTourHints(!showTourHints);
                                  close();
                                }}
                                className={cn(
                                  "relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none after:content-[''] after:absolute after:-inset-y-3 after:-inset-x-2",
                                  showTourHints ? "bg-teal-500 shadow-[0_0_10px_rgba(20,184,166,0.3)]" : "bg-slate-200 dark:bg-slate-800"
                                )}
                                role="switch"
                                aria-checked={showTourHints}
                                aria-label="Переключить подсказки"
                              >
                                <span
                                  className={cn(
                                    "pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-md transition duration-200 ease-in-out",
                                    showTourHints ? "translate-x-4" : "translate-x-0"
                                  )}
                                />
                              </button>
                            </div>
                          );
                        }}
                      </Menu.Item>

                      {!isDemo && (
                        <Menu.Item>
                          {({ active }) => (
                            <button
                              onClick={() => setShowEnterDemoConfirm(true)}
                              className={cn(
                                "w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap",
                                active ? "bg-primary-50 dark:bg-primary-500/10 text-primary-600 dark:text-primary-400" : "text-slate-600 dark:text-slate-300"
                              )}
                            >
                              <div className="flex items-center gap-3">
                                <FlaskConical className="w-5 h-5 shrink-0" />
                                <span>Демо-режим</span>
                              </div>
                            </button>
                          )}
                        </Menu.Item>
                      )}

                      {isDemo && (
                        <>
                          <div className="h-px bg-slate-100 dark:bg-slate-800/50 my-1" />
                          <Menu.Item>
                            {({ active }) => (
                              <button
                                onClick={() => setShowResetDemoConfirm(true)}
                                className={cn(
                                  "w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap",
                                  active ? "bg-primary-50 dark:bg-primary-500/10 text-primary-600 dark:text-primary-400" : "text-slate-600 dark:text-slate-300"
                                )}
                              >
                                <RotateCcw className="w-5 h-5 shrink-0" />
                                <span>Сбросить песочницу</span>
                              </button>
                            )}
                          </Menu.Item>
                          <Menu.Item>
                            {({ active }) => (
                              <button
                                onClick={handleExitDemo}
                                className={cn(
                                  "w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap",
                                  active ? "bg-rose-50 dark:bg-rose-500/10 text-rose-600" : "text-rose-500"
                                )}
                              >
                                <LogOut className="w-5 h-5 shrink-0" />
                                <span>Выйти из демо</span>
                              </button>
                            )}
                          </Menu.Item>
                        </>
                      )}

                      {!isDemo && user && (
                        <Menu.Item>
                          {({ active }) => (
                            <button
                              onClick={(e) => { e.preventDefault(); setShowLogoutConfirm(true); }}
                              className={cn(
                                "w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap mt-1 border-t border-slate-100 dark:border-slate-800/50 pt-2.5",
                                active ? "bg-rose-50 dark:bg-rose-500/10 text-rose-600" : "text-rose-500"
                              )}
                            >
                              <LogOut className="w-5 h-5 shrink-0" />
                              <span>Выйти из аккаунта</span>
                            </button>
                          )}
                        </Menu.Item>
                      )}
                    </Menu.Items>
                  </Transition>
                </>
              )}
            </Menu>
          </div>
        </motion.header>
      </div>

      {/* Bottom Nav for Mobile */}
      <nav
        className="md:hidden fixed inset-x-4 max-w-sm mx-auto bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex justify-around p-2 z-[60] rounded-panel shadow-panel dark:shadow-panel-dark"
        style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 10px)' }}
      >
        <LayoutGroup id="mobile-nav">
          <MobileNavItem active={activeTab === 'dashboard'} onClick={() => onTabChange('dashboard')} icon={<LayoutDashboard className="w-5 h-5 stroke-[1.5px]" />} label="Обзор" />
          <MobileNavItem active={activeTab === 'deposits'} onClick={() => onTabChange('deposits')} icon={<Landmark className="w-5 h-5 stroke-[1.5px]" />} label="Активы" />
          <MobileNavItem active={activeTab === 'calendar'} onClick={() => onTabChange('calendar')} icon={<CalendarDays className="w-5 h-5 stroke-[1.5px]" />} label="График" />
          <MobileNavItem active={activeTab === 'ndfl'} onClick={() => onTabChange('ndfl')} icon={<HandCoins className="w-5 h-5 stroke-[1.5px]" />} label="Доходы" />
          <MobileNavItem active={activeTab === 'settings'} onClick={() => onTabChange('settings')} icon={<SettingsIcon className="w-5 h-5 stroke-[1.5px]" />} label="Опции" />
        </LayoutGroup>
      </nav>

      <main className="flex-1 md:ml-68 flex flex-col min-w-0 px-2 sm:px-4 md:px-6 lg:px-8 min-h-[100dvh]">
        <AnimatePresence mode="wait" initial={false} onExitComplete={() => window.scrollTo({ top: 0, behavior: 'instant' })}>
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className={cn(
              "relative flex-1 w-full min-w-0 flex flex-col mx-auto",
              activeTab === 'calendar'
                ? "pt-[calc(env(safe-area-inset-top)+6rem)] md:pt-[calc(env(safe-area-inset-top)+1rem)] lg:pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-[calc(env(safe-area-inset-bottom,0px)+128px)] md:pb-6 lg:pb-6 max-w-[100vw] xl:max-w-screen-2xl"
                : "pt-[calc(env(safe-area-inset-top)+6rem)] md:pt-[calc(env(safe-area-inset-top)+1.5rem)] lg:pt-[calc(env(safe-area-inset-top)+2rem)] pb-44 md:pb-24 max-w-6xl space-y-8 md:space-y-12"
            )}
          >
            {children}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Logout Confirmation Dialog */}
      <AnimatePresence>
        {showLogoutConfirm && (
          <Dialog
            as="div"
            className="relative z-[9999]"
            open={true}
            onClose={() => setShowLogoutConfirm(false)}
            initialFocus={cancelLogoutRef}
            static
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 md:left-68 bg-slate-900/10 dark:bg-slate-950/80 backdrop-blur-sm"
              aria-hidden="true"
            />

            <div className="fixed inset-0 md:left-68 flex items-end sm:items-center justify-center p-0 sm:p-4 pointer-events-none">
              <Dialog.Panel as={Fragment}>
                <motion.div
                  initial={{ opacity: 0, y: 48, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 32, scale: 0.98, transition: { duration: 0.18, ease: 'easeInOut' } }}
                  transition={{ type: 'spring', stiffness: 380, damping: 32, mass: 0.8 }}
                  className="bg-white/95 dark:bg-[#0B0F19]/95 backdrop-blur-3xl rounded-t-[2rem] sm:rounded-[2.5rem] shadow-[0_24px_60px_rgba(37,99,235,0.06)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.8)] border border-slate-200/60 dark:border-white/[0.08] flex flex-col pointer-events-auto px-6 pt-6 pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] sm:p-8 max-w-sm w-full transform-gpu will-change-[transform,opacity]"
                >
                  <div className="w-12 h-12 rounded-2xl bg-rose-500/10 flex items-center justify-center mb-6 self-center">
                    <LogOut className="w-6 h-6 text-rose-500 stroke-[1.5px]" />
                  </div>
                  <h3 className="text-xl font-bold text-slate-950 dark:text-white mb-2 tracking-tight text-center">
                    Выйти из аккаунта?
                  </h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mb-8 leading-relaxed text-center">
                    Вы уверены, что хотите выйти? Локальные данные на этом устройстве будут очищены.
                  </p>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    <button
                      ref={cancelLogoutRef}
                      type="button"
                      onClick={() => setShowLogoutConfirm(false)}
                      className="flex-1 px-4 py-3 rounded-2xl bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold transition-all border border-slate-200/60 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 hover:border-slate-300 dark:hover:border-slate-600 active:scale-95 shadow-sm text-sm uppercase tracking-wide flex items-center justify-center cursor-pointer"
                    >
                      Отмена
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setShowLogoutConfirm(false);
                        await logout();
                        await liveDb.delete();
                        localStorage.clear();
                        window.location.reload();
                      }}
                      className="flex-1 px-4 py-3 rounded-2xl bg-rose-500 hover:bg-rose-600 active:scale-95 text-white font-bold transition-all shadow-[0_4px_16px_rgba(244,63,94,0.3)] hover:shadow-[0_4px_20px_rgba(244,63,94,0.4)] flex items-center justify-center text-sm uppercase tracking-wide cursor-pointer"
                    >
                      Выйти
                    </button>
                  </div>
                </motion.div>
              </Dialog.Panel>
            </div>
          </Dialog>
        )}
      </AnimatePresence>

      <EnterDemoConfirmModal
        isOpen={showEnterDemoConfirm}
        onClose={() => setShowEnterDemoConfirm(false)}
        onConfirm={handleConfirmEnterDemo}
      />

      <ResetDemoConfirmModal
        isOpen={showResetDemoConfirm}
        onClose={() => setShowResetDemoConfirm(false)}
        onConfirm={handleConfirmResetDemo}
      />

      <ReleaseNotesDialog isLocked={isLocked} />
    </div>
  );
}

const NavItem = React.memo(function NavItem({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex items-center justify-between px-4 py-3 rounded-xl transition-all duration-300 font-semibold text-sm w-full group cursor-pointer border relative overflow-hidden",
        active
          ? "bg-slate-50 dark:bg-primary-500/10 text-primary-600 dark:text-primary-400 shadow-sm border-slate-200 dark:border-primary-500/20"
          : "text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800/50 hover:text-slate-800 dark:hover:text-slate-200 border-transparent dark:border-transparent"
      )}
    >
      {active && (
        <motion.div layoutId="activeNavTabBg" layoutDependency={active} className="absolute inset-0 bg-white dark:bg-primary-500/5" transition={{ type: "spring", bounce: 0.15, duration: 0.5 }} />
      )}
      <div className="flex items-center gap-3 mx-0 relative z-10">
        <div className={cn(
          "transition-transform duration-300",
          active ? "scale-110 text-primary-600 dark:text-primary-400" : "group-hover:scale-110"
        )}>
          {icon}
        </div>
        <span className="block">{label}</span>
      </div>
      {active && (
        <motion.div layoutId="activeNavTab" layoutDependency={active} className="absolute left-0 w-1.5 h-6 bg-primary-500 rounded-r-full z-10" transition={{ type: "spring", bounce: 0.15, duration: 0.5 }} />
      )}
    </button>
  );
});

const MobileNavItem = React.memo(function MobileNavItem({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button onClick={onClick} className={cn(
      "flex flex-col items-center justify-center relative w-16 h-14 rounded-xl transition-all duration-300 cursor-pointer overflow-hidden z-10",
      active ? "text-primary-600 dark:text-primary-400" : "text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800/50 hover:text-slate-800 dark:hover:text-slate-200"
    )}>
      {active && (
        <motion.div layoutId="activeMobileNavBg" layoutDependency={active} className="absolute inset-0 bg-slate-50 dark:bg-primary-500/10 border border-slate-200 dark:border-primary-500/20 rounded-xl" transition={{ type: "spring", bounce: 0.15, duration: 0.5 }} />
      )}
      <div className={cn(
        "relative z-10 flex flex-col items-center gap-1 transition-transform duration-300",
        active ? "scale-105" : ""
      )}>
        {icon}
        <span className="text-[9px] font-bold uppercase tracking-wider">{label}</span>
      </div>
    </button>
  );
});

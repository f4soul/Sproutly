import React, { useState, useEffect, useMemo, lazy, Suspense } from 'react';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { Layout } from './components/layout/Layout';
import { GlobalToasts } from './components/ui/GlobalToasts';
import { bootstrapActiveDatabase, getDataMode, getDbForMode, trackModeOperation } from './config/db';

import { UnifiedDashboard } from './components/dashboard/UnifiedDashboard';
const AssetsView = lazy(() => import('./components/assets/AssetsView').then(m => ({ default: m.AssetsView })));
const DepositHeatmap = lazy(() => import('./components/deposits/DepositHeatmap').then(m => ({ default: m.DepositHeatmap })));
const Settings = lazy(() => import('./components/settings/Settings').then(m => ({ default: m.Settings })));
const IncomeTracker = lazy(() => import('./components/income/IncomeTracker').then(m => ({ default: m.IncomeTracker })));
import { AppTour } from './components/ui/AppTour';

import { SecurityLock } from './components/auth/SecurityLock';
import { AppProviders } from './context/AppProviders';
import { useSettings } from './context/SettingsContext';
import { useDeposits } from './context/DepositsContext';
import { useAssets } from './context/AssetsContext';
import { useIncome } from './context/IncomeContext';

import { SproutlyLogo } from './components/ui/SproutlyLogo';
import { GrainLoader } from './components/ui/GrainLoader';
import { LandingView } from './components/welcome/LandingView';
import { changelog } from './data/changelog';
import { AnimatePresence } from 'motion/react';
import { useDataMode } from './context/DataModeContext';
import { ModeSwitchOverlay } from './components/ui/DemoModeModals';
import { applyThemeToDom, getInitialTheme, hasSavedThemePreference } from './lib/theme';
import { logger } from './lib/logger';

const SplashLoader = ({ theme }: { theme: 'light' | 'dark' }) => (
  <div className={`fixed inset-0 z-[99999] flex flex-col items-center justify-center ${theme === 'dark' ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-950'}`}>
    <div className="relative flex h-24 w-24 items-center justify-center">
      <div className="absolute inset-0 bg-primary-500/20 dark:bg-primary-500/30 rounded-full blur-3xl animate-pulse scale-150" />
      <SproutlyLogo className="relative w-16 h-16 text-primary-500 drop-shadow-[0_0_12px_rgba(var(--rgb-primary),0.5)] animate-pulse" />
    </div>
  </div>
);





export default function App() {
  const [isBootstrapped, setIsBootstrapped] = useState(false);

  useEffect(() => {
    let active = true;
    bootstrapActiveDatabase()
      .catch(() => {
        // Handled and logged inside bootstrapActiveDatabase
      })
      .finally(() => {
        if (active) setIsBootstrapped(true);
      });
    return () => {
      active = false;
    };
  }, []);

  if (!isBootstrapped) {
    return <SplashLoader theme={getInitialTheme()} />;
  }

  return (
    <ErrorBoundary>
      <AppProviders>
        <AppContent />
      </AppProviders>
    </ErrorBoundary>
  );
}

function AppContent() {
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [hasCheckedLock, setHasCheckedLock] = useState(false);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'deposits' | 'ndfl' | 'settings' | 'calendar'>('dashboard');
  const [isPrivate, setIsPrivate] = useState(false);
  const [isFirstVisit, setIsFirstVisit] = useState(() => {
    return localStorage.getItem('hasOnboarded') !== 'true';
  });

  useEffect(() => {
    // Автоматическое открытие «Что нового?» при переходе из Push-уведомления (?openChangelog=true)
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('openChangelog') === 'true') {
      setTimeout(() => {
        window.dispatchEvent(new Event('app:show_release_notes'));
      }, 500);
      const newUrl = window.location.pathname;
      window.history.replaceState({}, '', newUrl);
    }
  }, []);

  const { mode, epoch, isDemo, enterDemo } = useDataMode();
  const { state, isInitialized: isIncomeInitialized } = useIncome();
  const { appSettings: _appSettings, taxSettings: _taxSettings, isSettingsLoading } = useSettings();
  const { deposits: _deposits, isDepositsLoading } = useDeposits();
  const { cashAssets: _cashAssets, investmentAssets: _investmentAssets, cryptoAssets: _cryptoAssets, isAssetsLoading } = useAssets();
  
  const isLockActive = useMemo(() => {
    if (isDemo) return false;
    return !!(_appSettings && _appSettings.privacyLock?.enabled && (_appSettings.privacyLock?.pin || _appSettings.privacyLock?.pinHash));
  }, [_appSettings, isDemo]);

  const isLocked = isLockActive && !isUnlocked;

  const checkLockStatus = () => {
    if (isDemo) {
      setIsUnlocked(true);
      setHasCheckedLock(true);
      return;
    }
    if (!_appSettings || !_appSettings.privacyLock?.enabled || !(_appSettings.privacyLock?.pin || _appSettings.privacyLock?.pinHash)) {
      setIsUnlocked(true);
      setHasCheckedLock(true);
      return;
    }

    const timeoutMinutes = _appSettings.privacyLock.timeoutMinutes ?? 0;
    const sessionUnlocked = sessionStorage.getItem('pinUnlocked') === 'true';

    // 1. If timeout is "Immediately" (0 minutes):
    if (timeoutMinutes === 0) {
      if (sessionUnlocked) {
        setIsUnlocked(true);
      } else {
        setIsUnlocked(false);
      }
      setHasCheckedLock(true);
      return;
    }

    // 2. If timeout is a specific interval (e.g., 1 min, 5 min):
    const lastActiveStr = localStorage.getItem('lockLastActive');
    if (lastActiveStr) {
      const elapsed = Date.now() - parseInt(lastActiveStr, 10);
      const isExpired = elapsed >= timeoutMinutes * 60 * 1000;

      if (isExpired) {
        setIsUnlocked(false);
        sessionStorage.removeItem('pinUnlocked');
      } else {
        // If we reach here, elapsed < timeout.
        // We only automatically grant access if the session was already unlocked, OR 
        // if we decide to share the unlock state across tabs (which this does by setting it true).
        // For maximum security, we shouldn't unlock a fresh tab if it was never unlocked.
        if (!sessionUnlocked) {
          setIsUnlocked(false);
        } else {
          setIsUnlocked(true);
        }
      }
    } else {
      setIsUnlocked(false);
      sessionStorage.removeItem('pinUnlocked');
    }
    setHasCheckedLock(true);
  };
  
  const [localTheme, setLocalTheme] = useState<'light' | 'dark'>(() => {
    return getInitialTheme();
  });

  const isManualCloudTheme = !isDemo && _appSettings?.themeSource === 'manual' && (_appSettings.theme === 'light' || _appSettings.theme === 'dark');
  const hasExplicitTheme = isDemo
    ? Boolean(_appSettings?.theme)
    : isManualCloudTheme || hasSavedThemePreference();

  const theme: 'light' | 'dark' = isDemo
    ? (_appSettings?.theme || localTheme)
    : isManualCloudTheme
      ? _appSettings!.theme
      : localTheme;

  const handleToggleThemeFromLanding = () => {
    const nextTheme: 'light' | 'dark' = theme === 'light' ? 'dark' : 'light';
    const activeMode = getDataMode();
    const targetDb = getDbForMode(activeMode);
    applyThemeToDom(nextTheme, { persist: activeMode === 'live' });
    setLocalTheme(nextTheme);
    trackModeOperation(
      activeMode,
      (async () => {
        const existing = await targetDb.appSettings.get('main');
        if (existing) {
          await targetDb.appSettings.update('main', {
            theme: nextTheme,
            themeSource: 'manual',
            updatedAt: Date.now(),
          });
        } else {
          await targetDb.appSettings.put({
            id: 'main',
            theme: nextTheme,
            themeSource: 'manual',
            defaultNdflRate: 13,
            defaultLimit2025: 210000,
            incomeCalculationMode: 'salary',
            updatedAt: Date.now(),
          });
        }
      })()
    ).catch(err => {
      logger.error('Failed to persist theme toggle from landing view:', err);
    });
  };

  useEffect(() => {
    if (isDemo && _appSettings?.theme) {
      applyThemeToDom(_appSettings.theme, { persist: false });
      setLocalTheme(_appSettings.theme);
    } else if (isManualCloudTheme && _appSettings?.theme) {
      applyThemeToDom(_appSettings.theme, { persist: true });
      setLocalTheme(_appSettings.theme);
    }

    if (_appSettings) {
      checkLockStatus();
    }
  }, [_appSettings, isDemo, isManualCloudTheme]);

  // Слушаем системное изменение темы (iOS Control Center, macOS, Windows)
  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const handleChange = (e: MediaQueryListEvent) => {
      if (isDemo) return;
      // Если пользователь не выбирал тему явно (нет в localStorage и нет manual в облаке),
      // следуем системной без фиксации в localStorage
      if (!hasSavedThemePreference() && _appSettings?.themeSource !== 'manual') {
        const nextTheme = e.matches ? 'dark' : 'light';
        applyThemeToDom(nextTheme, { persist: false });
        setLocalTheme(nextTheme);
      }
    };

    mediaQuery.addEventListener('change', handleChange);

    return () => mediaQuery.removeEventListener('change', handleChange);
  }, [isDemo, _appSettings?.themeSource]);

  // Set up visibility change, focus and inactive timers
  useEffect(() => {
    if (!isLockActive) return;

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        const timeoutMinutes = _appSettings?.privacyLock?.timeoutMinutes ?? 0;
        if (timeoutMinutes === 0) {
          // Immediately lock when tab goes hidden
          sessionStorage.removeItem('pinUnlocked');
          setIsUnlocked(false);
        } else {
          // Record background departure timestamp
          localStorage.setItem('lockLastActive', Date.now().toString());
        }
      } else if (document.visibilityState === 'visible') {
        // Return checking
        checkLockStatus();
      }
    };

    window.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', checkLockStatus);

    const interval = setInterval(() => {
      const timeoutMinutes = _appSettings?.privacyLock?.timeoutMinutes ?? 0;
      if (timeoutMinutes > 0 && isUnlocked) {
        const lastActiveStr = localStorage.getItem('lockLastActive');
        if (lastActiveStr) {
          const elapsed = Date.now() - parseInt(lastActiveStr, 10);
          if (elapsed >= timeoutMinutes * 60 * 1000) {
            setIsUnlocked(false);
            sessionStorage.removeItem('pinUnlocked');
          }
        }
      }
    }, 4000); // Check every 4 seconds

    return () => {
      window.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', checkLockStatus);
      clearInterval(interval);
    };
  }, [isLockActive, isUnlocked, _appSettings]);

  // Track user activity to update last active timestamp
  useEffect(() => {
    // ONLY track activity if the user is currently unlocked, or lock is not active at all.
    // Never touch lockLastActive while exploring the demo sandbox.
    if (isDemo || (isLockActive && !isUnlocked)) return;

    let timeout: NodeJS.Timeout;
    const trackActivity = () => {
      // Check if we ALREADY expired before updating the timestamp!
      // This prevents a race condition on iOS Safari resumed from sleep where a tap updates the timestamp
      // before the interval or visibility listener has a chance to lock the app.
      const timeoutMinutes = _appSettings?.privacyLock?.timeoutMinutes ?? 0;
      if (timeoutMinutes > 0 && isUnlocked) {
        const lastActiveStr = localStorage.getItem('lockLastActive');
        if (lastActiveStr) {
          const elapsed = Date.now() - parseInt(lastActiveStr, 10);
          if (elapsed >= timeoutMinutes * 60 * 1000) {
            setIsUnlocked(false);
            sessionStorage.removeItem('pinUnlocked');
            return; // STOP! We expired! Do not update the timer.
          }
        }
      }

      // Throttle write to localStorage
      if (!timeout) {
        timeout = setTimeout(() => {
          localStorage.setItem('lockLastActive', Date.now().toString());
          timeout = undefined as any;
        }, 2000);
      }
    };

    // Initial timestamp
    localStorage.setItem('lockLastActive', Date.now().toString());

    // We use capture phase for immediate interception if needed, though bubble is fine.
    window.addEventListener('mousemove', trackActivity);
    window.addEventListener('touchstart', trackActivity);
    window.addEventListener('keydown', trackActivity);
    window.addEventListener('click', trackActivity);

    return () => {
      window.removeEventListener('mousemove', trackActivity);
      window.removeEventListener('touchstart', trackActivity);
      window.removeEventListener('keydown', trackActivity);
      window.removeEventListener('click', trackActivity);
      if (timeout) clearTimeout(timeout);
    };
  }, [isDemo, isLockActive, isUnlocked, _appSettings]);

  // Sync theme to document element and status bar without locking system-theme users
  useEffect(() => {
    applyThemeToDom(theme, { persist: !isDemo && hasExplicitTheme });
  }, [theme, isDemo, hasExplicitTheme]);

  const deposits = _deposits || [];
  const cashAssets = _cashAssets || [];
  const taxSettings = _taxSettings || [];
  const appSettings = _appSettings;

  const isLoading = isSettingsLoading || isDepositsLoading || isAssetsLoading || !isIncomeInitialized;

  const selectedYear = state?.activeYear || new Date().getFullYear();

  const handleNavigation = (newTab: 'dashboard' | 'deposits' | 'ndfl' | 'settings' | 'calendar') => {
    if (activeTab === newTab) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    // Surgical fix: Hide floating panels instantly to prevent 1-frame micro-delay during AnimatePresence exit
    const floatingEls = document.querySelectorAll('.floating-analytics-bottom, .floating-fab-bottom-with-analytics, .floating-fab-bottom-no-analytics, .income-sticky-analytics-bottom');
    floatingEls.forEach(el => {
      if (el instanceof HTMLElement) {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        el.style.transition = 'none';
      }
    });

    setActiveTab(newTab);
  };

  const handleStart = () => {
    localStorage.setItem('hasOnboarded', 'true');
    localStorage.setItem('last_seen_version', changelog[0].version);
    setIsFirstVisit(false);
  };

  const handleStartDemoFromLanding = async () => {
    await enterDemo();
    setActiveTab('dashboard');
  };

  useEffect(() => {
    const handleTabChange = (e: Event) => {
      const customEvent = e as CustomEvent<'dashboard' | 'deposits' | 'ndfl' | 'settings' | 'calendar'>;
      handleNavigation(customEvent.detail);
    };
    window.addEventListener('app:change-tab', handleTabChange as EventListener);

    return () => {
      window.removeEventListener('app:change-tab', handleTabChange as EventListener);
    };
  }, []);

  const showLanding = isFirstVisit && !isDemo;

  if (isLoading || (isLockActive && !hasCheckedLock)) {
    return (
      <>
        <SplashLoader theme={theme} />
        <ModeSwitchOverlay />
      </>
    );
  }

  return (
    <>
      {isLocked && appSettings?.privacyLock && (
        <SecurityLock
          pin={appSettings.privacyLock.pin}
          pinHash={appSettings.privacyLock.pinHash}
          useBiometrics={appSettings.privacyLock.useBiometrics}
          credentialId={appSettings.privacyLock.credentialId}
          credentialIds={appSettings.privacyLock.credentialIds}
          onUnlock={async (migratedPinHash?: string) => {
            sessionStorage.setItem('pinUnlocked', 'true');
            // Refresh activity time when unlocking
            localStorage.setItem('lockLastActive', Date.now().toString());
            setIsUnlocked(true);
            
            // Quietly migrate if we got a new hash from legacy pin
            if (migratedPinHash && appSettings) {
              const activeMode = getDataMode();
              if (activeMode === 'live') {
                await trackModeOperation(
                  activeMode,
                  getDbForMode(activeMode).appSettings.put({
                    ...appSettings,
                    privacyLock: {
                      ...appSettings.privacyLock,
                      pinHash: migratedPinHash,
                      pin: null
                    },
                    updatedAt: Date.now()
                  })
                );
              }
            }
          }}
        />
      )}
      <div className={isLocked ? 'hidden' : 'contents'}>
        <AnimatePresence mode="wait">
          {showLanding ? (
            <LandingView
              key="landing"
              onStart={handleStart}
              onStartDemo={handleStartDemoFromLanding}
              theme={theme}
              onToggleTheme={handleToggleThemeFromLanding}
            />
          ) : (
            <Layout key={`main-layout-${mode}-${epoch}`} activeTab={activeTab} onTabChange={handleNavigation} theme={theme} isLocked={isLocked}>
              <Suspense fallback={
                <div className="absolute inset-x-0 top-[calc(env(safe-area-inset-top,0px)+5rem)] bottom-[calc(env(safe-area-inset-bottom,0px)+5.25rem)] md:inset-y-0 flex items-center justify-center pointer-events-none z-30">
                  <GrainLoader />
                </div>
              }>
                {activeTab === 'dashboard' && (
                  <UnifiedDashboard 
                    deposits={deposits} 
                    cashAssets={cashAssets}
                    investmentAssets={_investmentAssets}
                    cryptoAssets={_cryptoAssets}
                    taxSettings={taxSettings} 
                    appSettings={appSettings || { id: 'main', theme: 'light', defaultNdflRate: 13, defaultLimit2025: 210000 }} 
                    isPrivate={isPrivate}
                    setIsPrivate={setIsPrivate}
                  />
                )}
                {activeTab === 'deposits' && (
                  <AssetsView 
                    deposits={deposits} 
                    cashAssets={cashAssets}
                    investmentAssets={_investmentAssets || []}
                    cryptoAssets={_cryptoAssets || []}
                    selectedYear={selectedYear} 
                    isPrivate={isPrivate}
                  />
                )}
                {activeTab === 'calendar' && (
                  <DepositHeatmap deposits={deposits} year={selectedYear} isPrivate={isPrivate} />
                )}
                {activeTab === 'ndfl' && (
                  <IncomeTracker isPrivate={isPrivate} setIsPrivate={setIsPrivate} />
                )}
                {activeTab === 'settings' && (
                  <Settings />
                )}
              </Suspense>
              
                <>
                <AppTour activeTab={activeTab} isLocked={isLocked} />
                </>
            </Layout>
          )}
        </AnimatePresence>
      </div>
      <GlobalToasts isLocked={isLocked} hideUpdatePrompt={showLanding} />
      <ModeSwitchOverlay />
    </>
  );
}



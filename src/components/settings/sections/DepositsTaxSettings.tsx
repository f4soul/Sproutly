import React, { useState, useRef, Fragment } from 'react';
import { Dialog } from '@headlessui/react';
import { motion, AnimatePresence } from 'motion/react';
import { ReceiptRussianRuble, Plus, ChevronRight, Trash2, X, Check } from 'lucide-react';
import { useSettings } from '../../../context/SettingsContext';
import { enqueueDeletionIfLive, getDataMode, getDbForMode, syncWithFirebase, trackModeOperation } from '../../../config/db';
import { formatCurrency } from '../../../lib/taxCalculator';
import { sanitizeDecimalInput } from '../../../lib/numberInput';
import { showToast } from '../../../lib/toast';
import { useModalScrollLock } from '../../../lib/useModalScrollLock';
import { getDefaultDepositTaxLimit } from '../../../lib/constants';
import { cn } from '../../../lib/utils';
import { TaxYearSettings } from '../../../types';
import { PeriodDrumList, PeriodDrumListHandle } from './PeriodDrumList';

export function DepositsTaxSettings() {
  const { taxSettings } = useSettings();

  const [newYear, setNewYear] = useState(new Date().getFullYear() + 1);
  const [editingYear, setEditingYear] = useState<number | null>(null);
  const [yearToDelete, setYearToDelete] = useState<number | null>(null);
  const cancelDeleteRef = useRef<HTMLButtonElement>(null);
  const modalBodyRef = useRef<HTMLDivElement>(null);
  const drumRef = useRef<PeriodDrumListHandle>(null);
  useModalScrollLock(editingYear !== null || yearToDelete !== null, modalBodyRef);

  const addYear = async () => {
    const maxYear =
      taxSettings.length > 0
        ? Math.max(...taxSettings.map((s: TaxYearSettings) => s.year))
        : new Date().getFullYear();
    const nextYear = Math.max(newYear, maxYear + 1);

    if (taxSettings.find((s: TaxYearSettings) => s.year === nextYear)) {
      showToast('Этот период уже добавлен', 'info');
      return;
    }

    const activeMode = getDataMode();
    const targetDb = getDbForMode(activeMode);
    await trackModeOperation(
      activeMode,
      targetDb.taxYearSettings.put({
        year: nextYear,
        limit: getDefaultDepositTaxLimit(nextYear),
        ndflRate: 13,
        updatedAt: Date.now(),
      })
    );
    setNewYear(nextYear + 1);
    setEditingYear(nextYear);
    requestAnimationFrame(() => drumRef.current?.scrollToTop());
    showToast(`Период ${nextYear} добавлен`);
    if (activeMode === 'live') {
      syncWithFirebase();
    }
  };

  const restore2024 = async () => {
    if (taxSettings.find((s: TaxYearSettings) => s.year === 2024)) return;
    const activeMode = getDataMode();
    const targetDb = getDbForMode(activeMode);
    await trackModeOperation(
      activeMode,
      targetDb.taxYearSettings.put({
        year: 2024,
        limit: getDefaultDepositTaxLimit(2024),
        ndflRate: 13,
        updatedAt: Date.now(),
      })
    );
    showToast('Период 2024 восстановлен');
    if (activeMode === 'live') {
      syncWithFirebase();
    }
  };

  const updateYearSetting = async (year: number, field: keyof TaxYearSettings, value: number) => {
    const activeMode = getDataMode();
    const targetDb = getDbForMode(activeMode);
    await trackModeOperation(
      activeMode,
      targetDb.taxYearSettings.update(year, {
        [field]: Math.max(0, Number.isFinite(value) ? value : 0),
        updatedAt: Date.now(),
      } as Partial<TaxYearSettings>)
    );
    if (activeMode === 'live') {
      syncWithFirebase();
    }
  };

  const confirmDeleteYear = async () => {
    if (yearToDelete !== null) {
      const activeMode = getDataMode();
      const targetDb = getDbForMode(activeMode);
      const targetYear = yearToDelete;
      await trackModeOperation(
        activeMode,
        (async () => {
          await targetDb.taxYearSettings.delete(targetYear);
          if (activeMode === 'live') {
            await enqueueDeletionIfLive('taxYearSettings', targetYear);
          }
        })()
      );

      if (editingYear === targetYear) {
        setEditingYear(null);
      }
      setYearToDelete(null);
      showToast('Период удален');
      if (activeMode === 'live') {
        syncWithFirebase();
      }
    }
  };

  const editingSetting =
    editingYear !== null
      ? taxSettings.find((s: TaxYearSettings) => s.year === editingYear) || null
      : null;

  const currentYear = new Date().getFullYear();
  const sortedTaxSettings = taxSettings
    .slice()
    .sort((a: TaxYearSettings, b: TaxYearSettings) => b.year - a.year);

  return (
    <>
      <section className="apple-card p-4 sm:p-5 xl:p-6 flex flex-col gap-5">
        <div className="flex items-center justify-between gap-3 h-12">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-deposit-500/10 flex items-center justify-center shrink-0">
              <ReceiptRussianRuble className="w-6 h-6 text-deposit-600 stroke-[1.5px]" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold tracking-tight text-slate-950 dark:text-white truncate">
                Налог на вклады
              </h3>
              <p className="text-[11px] lg:text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5 truncate">
                Лимиты и ставки
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {!taxSettings.find((s: TaxYearSettings) => s.year === 2024) && (
              <button
                type="button"
                onClick={restore2024}
                className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800/50 border border-deposit-500/20 text-deposit-600 dark:text-deposit-400 text-[10px] font-bold rounded-xl hover:bg-deposit-50 dark:hover:bg-deposit-500/10 transition-colors cursor-pointer"
              >
                + 2024
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <PeriodDrumList ref={drumRef} itemCount={sortedTaxSettings.length}>
            {sortedTaxSettings.map((setting: TaxYearSettings) => {
              const isCurrentYear = setting.year === currentYear;

              return (
                <div
                  key={setting.year}
                  className={cn(
                    'snap-start rounded-2xl overflow-hidden border transition-colors shadow-sm group',
                    isCurrentYear
                      ? 'border-deposit-500/35 dark:border-deposit-400/35 hover:border-deposit-500/55'
                      : 'border-slate-200 dark:border-slate-800 hover:border-deposit-500/30'
                  )}
                >
                  <div
                    className={cn(
                      'h-16 px-4 flex items-center justify-between cursor-pointer transition-colors',
                      isCurrentYear
                        ? 'bg-deposit-50/45 dark:bg-deposit-500/[0.08] hover:bg-deposit-50/80 dark:hover:bg-deposit-500/[0.12]'
                        : 'bg-slate-50 dark:bg-slate-800/50 hover:bg-deposit-50/70 dark:hover:bg-slate-800'
                    )}
                    onClick={() => setEditingYear(setting.year)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setEditingYear(setting.year);
                      }
                    }}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <ChevronRight
                        size={18}
                        className={cn(
                          'group-hover:text-deposit-500 group-hover:translate-x-0.5 transition-all shrink-0',
                          isCurrentYear ? 'text-deposit-500/80' : 'text-slate-500'
                        )}
                      />
                      <span className="text-base font-bold text-slate-950 dark:text-white tabular-nums">
                        {setting.year}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <span className="block text-[8px] uppercase text-slate-500 font-black tracking-widest">
                          Лимит
                        </span>
                        <span className="text-sm tabular-nums font-bold text-deposit-600 dark:text-deposit-400 whitespace-nowrap">
                          {formatCurrency(setting.limit).replace(/\s?[₽|RUB]$/i, '')} ₽
                        </span>
                      </div>
                      <button
                        type="button"
                        aria-label={`Удалить период ${setting.year}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setYearToDelete(setting.year);
                        }}
                        className="relative p-1.5 text-slate-500 hover:text-rose-500 hover:bg-rose-500/10 rounded-xl transition-all cursor-pointer opacity-100 lg:opacity-40 lg:group-hover:opacity-100 after:content-[''] after:absolute after:-inset-2"
                      >
                        <Trash2 className="w-4 h-4 stroke-[2px]" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </PeriodDrumList>

          <button
            type="button"
            onClick={addYear}
            className="w-full apple-button border border-deposit-500/20 bg-white dark:bg-slate-950/50 hover:bg-deposit-50 dark:hover:bg-deposit-500/5 text-deposit-600 dark:text-deposit-400 flex items-center justify-center gap-2 py-3 transition-all shadow-sm active:scale-[0.99] group cursor-pointer"
          >
            <Plus size={16} className="stroke-[3px] group-hover:scale-110 transition-transform" />
            <span className="text-xs font-bold uppercase tracking-wider">Добавить период</span>
          </button>
        </div>
      </section>

      {/* Monolithic Spring Modal Editor for Deposit Tax Year (Assets Design Code + AGENTS.md §19) */}
      <AnimatePresence>
        {editingSetting !== null && (
          <Dialog
            key="deposit-tax-editor-dialog"
            as="div"
            className="fixed inset-0 z-[100] pointer-events-none"
            open={true}
            onClose={() => {
              if (yearToDelete === null) setEditingYear(null);
            }}
            static
            __demoMode
          >
            <motion.div
              key="edit-deposit-tax-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => {
                if (yearToDelete === null) setEditingYear(null);
              }}
              className="fixed inset-y-0 right-0 left-0 md:left-68 bg-slate-950/60 dark:bg-slate-950/90 pointer-events-auto cursor-pointer"
              aria-hidden="true"
            />
            <div className="fixed inset-y-0 right-0 left-0 md:left-68 flex items-end sm:items-center justify-center p-0 sm:p-4 pointer-events-none z-10">
              <Dialog.Panel as={Fragment}>
                <motion.div
                  initial={{ opacity: 0, y: 48, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{
                    opacity: 0,
                    y: 32,
                    scale: 0.98,
                    transition: { duration: 0.18, ease: 'easeInOut' },
                  }}
                  transition={{ type: 'spring', stiffness: 380, damping: 32, mass: 0.8 }}
                  className="w-full max-w-md pointer-events-auto bg-white dark:bg-slate-950 rounded-t-[32px] sm:rounded-[32px] shadow-2xl overflow-hidden border border-slate-200 dark:border-slate-800/50 flex flex-col h-auto max-h-[90dvh] sm:max-h-[90vh] relative transform-gpu will-change-[transform,opacity]"
                >
                  {/* Header — Assets reference anatomy */}
                  <div className="px-5 py-4 sm:px-7 sm:py-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-white dark:bg-slate-950">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-deposit-100 dark:bg-deposit-500/15 flex items-center justify-center text-deposit-600 dark:text-deposit-400 shrink-0">
                        <ReceiptRussianRuble className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2px]" />
                      </div>
                      <div className="flex flex-col justify-center min-w-0">
                        <Dialog.Title
                          as="h3"
                          className="text-lg sm:text-xl font-bold tracking-tight text-slate-950 dark:text-white leading-tight truncate"
                        >
                          Налог на вклады · {editingSetting.year}
                        </Dialog.Title>
                        <p className="text-slate-500 dark:text-slate-400 text-[11px] sm:text-xs font-medium leading-tight mt-0.5 truncate">
                          Необлагаемый лимит и ставка {editingSetting.ndflRate}%
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Закрыть"
                      onClick={() => setEditingYear(null)}
                      className="w-9 h-9 shrink-0 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-white/5 rounded-full transition-colors active:scale-90 cursor-pointer relative after:content-[''] after:absolute after:-inset-1.5"
                    >
                      <X className="w-5 h-5 text-slate-500" />
                    </button>
                  </div>

                  {/* Body */}
                  <div
                    ref={modalBodyRef}
                    className="shrink min-h-0 overflow-y-auto overscroll-contain [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
                  >
                    <div className="p-6 sm:p-8 flex flex-col gap-6">
                      <div className="space-y-2">
                        <label
                          htmlFor="deposit-tax-limit"
                          className="h-6 flex items-center text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest"
                        >
                          Необлагаемый лимит (₽)
                        </label>
                        <div className="relative">
                          <input
                            id="deposit-tax-limit"
                            type="text"
                            inputMode="decimal"
                            value={editingSetting.limit === 0 ? '' : String(editingSetting.limit)}
                            placeholder="0"
                            onChange={(e) => {
                              const res = sanitizeDecimalInput(e.target.value);
                              if (res) {
                                updateYearSetting(editingSetting.year, 'limit', Math.max(0, res.value ?? 0));
                              }
                            }}
                            className="apple-input w-full pr-10 font-bold tabular-nums focus:border-deposit-500 focus:ring-deposit-500/20"
                          />
                          <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs text-slate-400 font-bold pointer-events-none">
                            ₽
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                          {editingSetting.year >= 2027
                            ? `1 млн ₽ × максимальная ключевая ставка ЦБ на 1-е число месяцев предыдущего ${editingSetting.year - 1} года (ФЗ № 363-ФЗ).`
                            : `1 млн ₽ × максимальная ключевая ставка ЦБ на 1-е число месяца за ${editingSetting.year} год.`}
                        </p>
                      </div>

                      <div className="space-y-2">
                        <label
                          htmlFor="deposit-tax-rate"
                          className="h-6 flex items-center text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest"
                        >
                          Базовая ставка НДФЛ (%)
                        </label>
                        <div className="relative">
                          <input
                            id="deposit-tax-rate"
                            type="text"
                            inputMode="decimal"
                            value={editingSetting.ndflRate === 0 ? '' : String(editingSetting.ndflRate)}
                            placeholder="0"
                            onChange={(e) => {
                              const res = sanitizeDecimalInput(e.target.value);
                              if (res) {
                                updateYearSetting(
                                  editingSetting.year,
                                  'ndflRate',
                                  Math.min(100, Math.max(0, res.value ?? 0))
                                );
                              }
                            }}
                            className="apple-input w-full pr-10 font-bold tabular-nums text-deposit-600 dark:text-deposit-400 focus:border-deposit-500 focus:ring-deposit-500/20"
                          />
                          <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs text-slate-400 font-bold pointer-events-none">
                            %
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                          {editingSetting.year >= 2027
                            ? 'С 2027 года (ФЗ № 363-ФЗ): банки удерживают 13% при выплате сверх лимита, а по итогам года ФНС объединяет облагаемые проценты с зарплатой в единую шкалу 13%–22%. Ставку выше 13% указывайте только для нерезидентов (30%).'
                            : editingSetting.year >= 2025
                              ? 'По п. 1.1 ст. 224 НК РФ: 13% на доходы по вкладам сверх лимита до 2,4 млн ₽ и 15% свыше (отдельно от зарплаты).'
                              : 'По ст. 224 НК РФ: 13% на доходы по вкладам сверх лимита до 5 млн ₽ и 15% свыше (отдельно от зарплаты).'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Footer — Assets reference anatomy */}
                  <div className="shrink-0 px-5 sm:px-6 pt-5 pb-[calc(env(safe-area-inset-bottom,0px)+20px)] sm:pb-6 flex gap-3 sm:gap-2 justify-end border-t border-slate-200/50 dark:border-slate-800/50 bg-slate-50 dark:bg-slate-950 z-20">
                    <button
                      type="button"
                      onClick={() => setEditingYear(null)}
                      className="flex-1 sm:flex-none sm:w-auto py-3.5 sm:py-2 sm:px-6 flex items-center justify-center gap-2 text-sm sm:text-xs font-bold uppercase tracking-wide text-white bg-deposit-500 hover:bg-deposit-600 sm:hover:scale-[1.02] rounded-xl transition-[background-color,box-shadow,transform] shadow-[0_4px_16px_rgba(20,184,166,0.3)] hover:shadow-[0_4px_20px_rgba(20,184,166,0.4)] active:scale-95 cursor-pointer"
                    >
                      <Check className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2px]" />
                      Готово
                    </button>
                  </div>
                </motion.div>
              </Dialog.Panel>
            </div>
          </Dialog>
        )}
      </AnimatePresence>

      {/* Delete Confirmation Dialog (z-[110], ConfirmActionModal parity) */}
      <AnimatePresence>
        {yearToDelete !== null && (
          <Dialog
            key="delete-deposit-tax-year-dialog"
            as="div"
            className="relative z-[110]"
            open={true}
            onClose={() => setYearToDelete(null)}
            initialFocus={cancelDeleteRef}
            static
            __demoMode
          >
            <motion.div
              key="delete-year-modal-settings"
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
                  className="bg-white/95 dark:bg-[#0B0F19]/95 backdrop-blur-3xl rounded-t-[2rem] sm:rounded-[2.5rem] shadow-[0_24px_60px_rgba(37,99,235,0.06)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.8)] border border-slate-200/60 dark:border-white/[0.08] flex flex-col pointer-events-auto px-6 pt-6 pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] sm:p-8 max-w-sm w-full h-auto transform-gpu will-change-[transform,opacity]"
                >
                  <div className="w-12 h-12 rounded-2xl bg-rose-500/10 flex items-center justify-center mb-6 self-center">
                    <Trash2 className="w-6 h-6 text-rose-500 stroke-[1.5px]" />
                  </div>
                  <h3 className="text-xl font-bold text-slate-950 dark:text-white mb-2 tracking-tight text-center">
                    Удалить период?
                  </h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mb-8 leading-relaxed text-center">
                    Вы уверены, что хотите удалить настройки налога на вклады для{' '}
                    <strong className="text-slate-950 dark:text-white">{yearToDelete}</strong> года? Это
                    действие нельзя отменить.
                  </p>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    <button
                      ref={cancelDeleteRef}
                      type="button"
                      onClick={() => setYearToDelete(null)}
                      className="flex-1 px-4 py-3 rounded-2xl bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold transition-[color,background-color,border-color,transform] border border-slate-200/60 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 hover:border-slate-300 dark:hover:border-slate-600 active:scale-95 shadow-sm text-sm uppercase tracking-wide flex items-center justify-center cursor-pointer"
                    >
                      Отмена
                    </button>
                    <button
                      type="button"
                      onClick={confirmDeleteYear}
                      className="flex-1 px-4 py-3 rounded-2xl bg-rose-500 hover:bg-rose-600 active:scale-95 text-white font-bold transition-[background-color,box-shadow,transform] shadow-[0_4px_16px_rgba(244,63,94,0.3)] hover:shadow-[0_4px_20px_rgba(244,63,94,0.4)] flex items-center justify-center text-sm uppercase tracking-wide cursor-pointer"
                    >
                      Удалить
                    </button>
                  </div>
                </motion.div>
              </Dialog.Panel>
            </div>
          </Dialog>
        )}
      </AnimatePresence>
    </>
  );
}

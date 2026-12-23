import { logger } from '../../lib/logger';
import React, { useState, Fragment, useEffect, useRef, useId } from "react";
import { Dialog, Listbox } from "@headlessui/react";
import { Vault, ChevronDown, X, Calendar as CalendarIcon, Save, Wallet, TrendingUp, Info } from "lucide-react";
import { CashAsset } from "../../types";
import { db, emitSyncEvent, syncWithFirebase } from "../../config/db";
import { cn, maskDateInput, toISOLocalDate, parseISOLocalDate } from "../../lib/utils";
import { sanitizeDecimalInput } from "../../lib/numberInput";
import { auth } from "../../config/firebase";
import { motion, AnimatePresence } from "motion/react";
import { getExchangeRates, getCachedExchangeRates, convertToRub, CurrencyRates } from "../../services/currency";
import { formatCurrency } from "../../lib/taxCalculator";
import DatePicker, { registerLocale } from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import { ru } from "date-fns/locale/ru";
import { DropdownPortal } from "../ui/DropdownPortal";
import { ClearButton } from "../ui/ClearButton";
import { useSafeModalClose } from "../../hooks/useSafeModalClose";
import { useModalScrollLock } from "../../lib/useModalScrollLock";
import { useKeyboardViewport } from "../../lib/useKeyboardViewport";

registerLocale("ru", ru);

interface CashFormProps {
  onClose: () => void;
  assetToEdit?: CashAsset;
}

export function CashForm({ onClose, assetToEdit }: CashFormProps) {
  const fieldId = useId();
  const { safeClose, isSubmitting } = useSafeModalClose(onClose);
  const currencyButtonRef = useRef<HTMLDivElement>(null);
  const modalBodyRef = useRef<HTMLDivElement>(null);
  useModalScrollLock(true, modalBodyRef);
  const { isKeyboardOpen, containerStyle: keyboardContainerStyle, panelStyle: keyboardPanelStyle } = useKeyboardViewport(modalBodyRef, true);
  const [formData, setFormData] = useState<Partial<CashAsset>>(
    assetToEdit || {
      amount: 0,
      currency: "RUB",
      comment: "",
      exchangeRateOnOpen: undefined,
      purchaseDate: toISOLocalDate(new Date()),
    },
  );

  const [rates, setRates] = useState<CurrencyRates | null>(() => getCachedExchangeRates());
  const [isPurchaseDateOpen, setIsPurchaseDateOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    getExchangeRates().then((nextRates) => {
      if (nextRates) {
        setRates((prev) => (prev === nextRates ? prev : nextRates));
      }
    });
  }, []);

  const [amountStr, setAmountStr] = useState<string>(
    assetToEdit ? assetToEdit.amount.toString() : "",
  );

  const [exchangeRateOnOpenStr, setExchangeRateOnOpenStr] = useState<string>(
    assetToEdit && assetToEdit.exchangeRateOnOpen !== undefined && assetToEdit.exchangeRateOnOpen !== null
      ? assetToEdit.exchangeRateOnOpen.toString()
      : "",
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (
      typeof formData.amount !== "number" ||
      !Number.isFinite(formData.amount) ||
      formData.amount <= 0
    ) {
      setFormError("Укажите сумму актива больше нуля");
      return;
    }

    const currency = formData.currency || "RUB";
    if (
      currency !== "RUB" &&
      exchangeRateOnOpenStr.trim() !== "" &&
      (typeof formData.exchangeRateOnOpen !== "number" ||
        !Number.isFinite(formData.exchangeRateOnOpen) ||
        formData.exchangeRateOnOpen <= 0)
    ) {
      setFormError("Укажите корректный курс ЦБ на дату фиксации");
      return;
    }

    safeClose(async () => {
      try {
        const dataToSave = {
          ...formData,
          currency,
          exchangeRateOnOpen: currency === "RUB" ? undefined : formData.exchangeRateOnOpen,
          name: currency,
          userId: auth.currentUser?.uid || "local",
          updatedAt: Date.now()
        } as CashAsset;

        if (assetToEdit && assetToEdit.id) {
          await db.cashAssets.put({ ...dataToSave, id: assetToEdit.id });
        } else {
          await db.cashAssets.add(dataToSave);
        }
        emitSyncEvent("syncing");
        syncWithFirebase().catch(logger.error);
      } catch (err) {
        logger.error("Error saving cash asset:", err);
        setFormError("Не удалось сохранить актив. Попробуйте еще раз.");
        throw err;
      }
    });
  };

  return (
    <Dialog as="div" className="fixed inset-0 z-[110] pointer-events-none" open={true} onClose={() => safeClose()} static __demoMode>
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        className="fixed -inset-y-[30vh] right-0 left-0 md:left-68 bg-slate-950/60 dark:bg-slate-950/90 pointer-events-auto cursor-pointer"
        onClick={() => safeClose()}
        aria-hidden="true"
      />
      <div
        style={keyboardContainerStyle}
        className="fixed inset-y-0 right-0 left-0 md:left-68 flex items-end sm:items-center justify-center p-0 sm:p-4 pointer-events-none z-10"
      >
        <Dialog.Panel as={Fragment}>
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16, transition: { duration: 0.16, ease: "easeInOut" } }}
            transition={{ type: "spring", stiffness: 420, damping: 36, mass: 0.8 }}
            style={keyboardPanelStyle}
            className="w-full max-w-xl pointer-events-auto bg-white dark:bg-slate-950 rounded-t-[32px] sm:rounded-[32px] shadow-2xl overflow-hidden border border-slate-200 dark:border-slate-800/50 flex flex-col h-auto max-h-[90dvh] sm:max-h-[90vh] relative"
          >
            <div
              className={cn(
                "border-b border-slate-200 dark:border-slate-800 flex flex-col shrink-0 bg-white dark:bg-slate-950",
                isKeyboardOpen ? "px-5 py-3 gap-1" : "px-5 py-4 sm:px-7 sm:py-5 gap-4"
              )}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={cn(
                      "rounded-xl bg-cash-100 dark:bg-cash-500/15 flex items-center justify-center text-cash-600 dark:text-cash-400 shrink-0",
                      isKeyboardOpen ? "w-8 h-8 rounded-lg" : "w-10 h-10 sm:w-11 sm:h-11"
                    )}
                  >
                    <Vault className={cn("stroke-[2px]", isKeyboardOpen ? "w-4 h-4" : "w-5 h-5 sm:w-6 sm:h-6")} />
                  </div>
                  <div className="flex flex-col justify-center min-w-0">
                    <Dialog.Title
                      as="h3"
                      className="text-lg sm:text-xl font-bold tracking-tight text-slate-950 dark:text-white leading-tight truncate"
                    >
                      {assetToEdit ? "Редактировать актив" : "Новый актив"}
                    </Dialog.Title>
                    {!isKeyboardOpen && (
                      <p className="text-slate-500 dark:text-slate-400 text-[11px] sm:text-xs font-medium leading-tight mt-0.5 truncate">
                        Информация о наличных сбережениях
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => safeClose()}
                  aria-label="Закрыть"
                  className="w-9 h-9 shrink-0 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-white/5 rounded-full transition-colors active:scale-90 cursor-pointer relative after:content-[''] after:absolute after:-inset-1.5"
                >
                  <X className="w-5 h-5 text-slate-500" />
                </button>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col shrink min-h-0 relative">
              <div ref={modalBodyRef} className="shrink min-h-0 overflow-y-auto overscroll-contain [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] relative">
                <div className="px-5 py-4 sm:px-7 sm:py-6 flex flex-col gap-4 sm:gap-5 flex-shrink-0">
                <div className="space-y-1.5 relative z-20">
                <label htmlFor={`${fieldId}-purchase-date`} className="h-5 flex items-center gap-2 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">
                  <CalendarIcon className="w-3.5 h-3.5 text-cash-500 stroke-[1.5px] shrink-0" />
                  Дата
                </label>
                <div className="relative w-full group">
                  <DatePicker
                    id={`${fieldId}-purchase-date`}
                    selected={parseISOLocalDate(formData.purchaseDate)}
                    onChange={(date: Date | null) => {
                      if (date) {
                        setFormData(p => ({ ...p, purchaseDate: toISOLocalDate(date) }));
                        setIsPurchaseDateOpen(false);
                      } else {
                        setFormData(p => ({ ...p, purchaseDate: undefined }));
                      }
                    }}
                    onChangeRaw={(e) => {
                      if (!e || !e.target || typeof (e.target as any).value !== "string") return;
                      const target = e.target as HTMLInputElement;
                      const { display } = maskDateInput(target.value);
                      target.value = display;
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        setIsPurchaseDateOpen(false);
                      }
                    }}
                    onClickOutside={(e) => {
                      const target = e.target as HTMLElement;
                      if (target.closest(".datepicker-toggle-btn-purchase")) {
                        return;
                      }
                      setIsPurchaseDateOpen(false);
                    }}
                    open={isPurchaseDateOpen}
                    preventOpenOnFocus={true}
                    locale="ru"
                    dateFormat="dd.MM.yyyy"
                    className="apple-input w-full pr-12 cursor-text tabular-nums text-sm"
                    placeholderText="Выберите дату"
                    wrapperClassName="w-full"
                    portalId="datepicker-portal-container"
                  />
                  <button
                    type="button"
                    onClick={() => setIsPurchaseDateOpen(!isPurchaseDateOpen)}
                    className="datepicker-toggle-btn-purchase absolute right-3 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-cash-500 transition-colors rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 active:scale-90 cursor-pointer z-20 flex items-center justify-center"
                    title="Выбрать дату"
                  >
                    <CalendarIcon className="w-4 h-4 stroke-[1.5px]" />
                  </button>
                </div>
              </div>

              <div className="flex flex-col">
                <Listbox
                  value={formData.currency || "RUB"}
                  onChange={(val) =>
                    setFormData((prev) => ({ ...prev, currency: val }))
                  }
                >
                {({ open }) => (
                <div className={cn("space-y-1.5 relative", open ? "z-[60]" : "z-30")}>
                  <label htmlFor={`${fieldId}-amount`} className="h-5 flex items-center gap-2 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">
                    <Wallet className="w-3.5 h-3.5 text-cash-500 stroke-[1.5px] shrink-0" />
                    Сумма
                  </label>
                  <div className="relative">
                  <input
                    id={`${fieldId}-amount`}
                    required
                    type="text"
                    inputMode="decimal"
                    value={amountStr}
                    onChange={(e) => {
                      const res = sanitizeDecimalInput(e.target.value);
                      if (res) {
                        setAmountStr(res.display);
                        setFormError(null);
                        setFormData((prev) => ({
                          ...prev,
                          amount: res.value ?? 0,
                        }));
                      }
                    }}
                    className={cn("apple-input w-full tabular-nums text-sm", Boolean(amountStr) ? "pr-24" : "pr-20")}
                    placeholder="0"
                  />
                  <div className="absolute inset-y-1.5 right-1.5 flex items-center gap-1">
                    {Boolean(amountStr) && (
                      <ClearButton
                        onClick={() => {
                          setAmountStr("");
                          setFormData((prev) => ({ ...prev, amount: 0 }));
                        }}
                        title="Очистить сумму"
                      />
                    )}
                    <div ref={currencyButtonRef} className="relative h-full text-slate-950 dark:text-white">
                          <Listbox.Button className="relative min-w-[54px] h-full flex items-center justify-center gap-1 px-2 rounded-xl bg-slate-100/50 dark:bg-slate-800/80 border border-slate-200/50 dark:border-white/5 hover:bg-slate-200/50 dark:hover:bg-slate-700/50 backdrop-blur-sm cursor-pointer transition-all focus:outline-none">
                            <span className="font-bold text-xs sm:text-sm text-slate-700 dark:text-slate-300 flex items-center justify-center min-w-[1.2rem] text-center">
                              {{ RUB: "₽", USD: "$", EUR: "€", CNY: "¥" }[
                                (formData.currency || "RUB") as
                                  | "RUB"
                                  | "USD"
                                  | "EUR"
                                  | "CNY"
                              ] || "₽"}
                            </span>
                            <ChevronDown
                              className={cn(
                                "w-3.5 h-3.5 text-slate-400 stroke-[2.5px] transition-transform",
                                open && "rotate-180",
                              )}
                            />
                          </Listbox.Button>
                          <AnimatePresence>
                            {open && (
                              <DropdownPortal targetRef={currencyButtonRef} align="right" isOpen={open}>
                              <Listbox.Options 
                                as={motion.ul as any}
                                static
                                initial={{ opacity: 0, scale: 0.95, y: -5 }}
                                animate={{ opacity: 1, scale: 1, y: 0 }}
                                exit={{ opacity: 0, scale: 0.95, y: -5 }}
                                transition={{ duration: 0.15 } as any}
                                className="w-28 max-h-60 overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] rounded-2xl bg-white dark:bg-slate-900 p-1.5 flex flex-col gap-0.5 text-sm shadow-[0_16px_40px_rgba(0,0,0,0.1)] dark:shadow-[0_16px_40px_rgba(0,0,0,0.5)] border border-slate-200 dark:border-slate-800 focus:outline-none"
                              >
                                {[
                                  { id: "RUB", symbol: "₽", label: "RUB" },
                                  { id: "USD", symbol: "$", label: "USD" },
                                  { id: "EUR", symbol: "€", label: "EUR" },
                                  { id: "CNY", symbol: "¥", label: "CNY" },
                                ].map((c) => (
                                  <Listbox.Option
                                    key={c.id}
                                    value={c.id}
                                    className={({ active, selected }) =>
                                      cn(
                                        "flex items-center gap-2.5 py-2.5 px-3 rounded-xl font-bold transition-all duration-200 cursor-pointer outline-none",
                                        active || selected
                                          ? "bg-cash-50 dark:bg-cash-500/20 text-cash-600 dark:text-cash-400"
                                          : "text-slate-600 dark:text-slate-300",
                                      )
                                    }
                                  >
                                    {({ selected }) => (
                                      <>
                                        <span
                                          className={cn(
                                            "w-4 text-center shrink-0",
                                            selected
                                              ? "text-cash-500"
                                              : "text-slate-400",
                                          )}
                                        >
                                          {c.symbol}
                                        </span>
                                        <span className="flex-1 truncate">
                                          {c.label}
                                        </span>
                                      </>
                                    )}
                                  </Listbox.Option>
                                ))}
                              </Listbox.Options>
                              </DropdownPortal>
                            )}
                          </AnimatePresence>
                        </div>
                  </div>
                </div>
                </div>
                )}
                </Listbox>

                <div 
                  className={cn(
                    "grid",
                    ((formData.amount || 0) > 0 && rates && formData.currency && formData.currency !== "RUB") ? "grid-rows-[1fr] opacity-100 mt-2 pointer-events-auto" : "grid-rows-[0fr] opacity-0 mt-0 pointer-events-none"
                  )}
                >
                  <div className="overflow-hidden">
                    <p className="text-[10px] text-slate-500/80 px-1 font-medium">
                      ≈ <span className="tabular-nums">{formatCurrency(convertToRub(formData.amount || 0, formData.currency || "USD", rates))}</span> по курсу ЦБ
                    </p>
                  </div>
                </div>

                <div 
                  className={cn(
                    "grid",
                    (formData.currency && formData.currency !== "RUB") ? "grid-rows-[1fr] opacity-100 mt-4 sm:mt-5 pointer-events-auto" : "grid-rows-[0fr] opacity-0 mt-0 pointer-events-none"
                  )}
                >
                  <div className="overflow-hidden">
                    <div className="space-y-1.5">
                      <label htmlFor={`${fieldId}-rate`} className="min-h-5 flex items-center gap-2 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest leading-snug">
                        <TrendingUp className="w-3.5 h-3.5 text-cash-500 stroke-[1.5px] shrink-0" />
                        Курс ЦБ на дату фиксации (₽)
                      </label>
                      <div className="relative">
                        <input
                          id={`${fieldId}-rate`}
                          type="text"
                          inputMode="decimal"
                          value={exchangeRateOnOpenStr}
                          onChange={(e) => {
                            const res = sanitizeDecimalInput(e.target.value);
                            if (res) {
                              setExchangeRateOnOpenStr(res.display);
                              setFormError(null);
                              setFormData((prev) => ({
                                ...prev,
                                exchangeRateOnOpen: res.value ?? undefined,
                              }));
                            }
                          }}
                          className={cn("apple-input w-full tabular-nums text-sm", Boolean(exchangeRateOnOpenStr) && "pr-9")}
                          placeholder="Например, 95.50"
                        />
                        {Boolean(exchangeRateOnOpenStr) && (
                          <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
                            <ClearButton
                              onClick={() => {
                                setExchangeRateOnOpenStr("");
                                setFormData((prev) => ({
                                  ...prev,
                                  exchangeRateOnOpen: undefined,
                                }));
                              }}
                              title="Очистить курс"
                            />
                          </div>
                        )}
                      </div>
                      <p className="text-[10px] text-slate-500 px-1">
                        Для аналитики курсовой разницы в будущем.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
              <div className="space-y-1.5">
                <label htmlFor={`${fieldId}-comment`} className="h-5 flex items-center gap-2 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">
                  <Info className="w-3.5 h-3.5 text-cash-500 stroke-[1.5px] shrink-0" />
                  Комментарий (Опционально)
                </label>
                <textarea
                  id={`${fieldId}-comment`}
                  value={formData.comment || ""}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      comment: e.target.value,
                    }))
                  }
                  className="apple-input w-full min-h-[80px] resize-none"
                  placeholder="Зачем или откуда..."
                />
              </div>

                </div>
              </div>
              {formError && (
                <p className="px-5 pb-3 sm:px-7 text-xs font-medium text-rose-500 dark:text-rose-400">
                  {formError}
                </p>
              )}
              <div
                className={cn(
                  "shrink-0 flex gap-3 sm:gap-2 sm:flex-row justify-end border-t border-slate-200/50 dark:border-slate-800/50 bg-slate-50 dark:bg-slate-950 z-20",
                  isKeyboardOpen
                    ? "px-5 py-2.5"
                    : "px-5 sm:px-7 pt-4 pb-[calc(env(safe-area-inset-bottom,0px)+16px)] sm:py-5"
                )}
              >
                <button
                  type="button"
                  onClick={() => safeClose()}
                  className={cn(
                    "flex-1 sm:flex-none sm:w-auto sm:py-2 sm:px-5 text-sm sm:text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300 sm:text-slate-500 sm:dark:text-slate-400 bg-white/50 dark:bg-slate-800/80 sm:bg-transparent sm:dark:bg-transparent hover:bg-white dark:hover:bg-slate-700 sm:hover:bg-slate-200/50 sm:dark:hover:bg-slate-800 rounded-xl transition-all active:scale-95 border border-slate-200 dark:border-slate-700/50 sm:border-transparent sm:dark:border-transparent shadow-sm sm:shadow-none",
                    isKeyboardOpen ? "py-2.5" : "py-3.5"
                  )}
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className={cn(
                    "flex-1 sm:flex-none sm:w-auto sm:py-2 sm:px-6 flex items-center justify-center gap-2 text-sm sm:text-xs font-bold uppercase tracking-wide text-white bg-cash-500 hover:bg-cash-600 sm:hover:scale-[1.02] rounded-xl transition-all shadow-[0_4px_16px_rgba(16,185,129,0.3)] hover:shadow-[0_4px_20px_rgba(16,185,129,0.4)] active:scale-95",
                    isKeyboardOpen ? "py-2.5" : "py-3.5",
                    isSubmitting && "opacity-70 pointer-events-none"
                  )}
                >
                  <Save className="w-4 h-4 sm:w-5 sm:h-5 stroke-[1.5px]" />
                  Сохранить
                </button>
              </div>
            </form>
            {/* Embedded datepicker portal container so clicking dates doesn't close Headless UI Dialog */}
            <div
              id="datepicker-portal-container"
              className="absolute inset-0 pointer-events-none z-[120] [&>div]:pointer-events-auto"
            />
          </motion.div>
        </Dialog.Panel>
      </div>
    </Dialog>
  );
}


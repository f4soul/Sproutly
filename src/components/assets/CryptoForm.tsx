import { logger } from '../../lib/logger';
import React, { useState, Fragment, useEffect, useRef, useId } from "react";
import { Dialog, Combobox, Transition } from "@headlessui/react";
import { Bitcoin, ChevronDown, X, Calendar as CalendarIcon, Save, Coins, Hash, Wallet, TrendingUp, Info } from "lucide-react";
import { CryptoAsset } from "../../types";
import { db, emitSyncEvent, syncWithFirebase } from "../../config/db";
import { cn, maskDateInput, toISOLocalDate, parseISOLocalDate } from "../../lib/utils";
import { sanitizeDecimalInput } from "../../lib/numberInput";
import { auth } from "../../config/firebase";
import { motion } from "motion/react";
import { CryptoLogo } from "./CryptoLogo";
import DatePicker, { registerLocale } from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import { ru } from "date-fns/locale/ru";
import { DropdownPortal } from "../ui/DropdownPortal";
import { ClearButton } from "../ui/ClearButton";
import { StepperButton } from "../ui/StepperButton";
import {
  getCryptoRates,
  getCachedCryptoRates,
  getCryptoRate,
  getCachedUsdtRubRateOnDate,
  getUsdtRubRateOnDate,
  getCachedCoinUsdtRateOnDate,
  getCoinUsdtRateOnDate,
  CryptoRates,
  UsdtRubRateInfo,
  CoinUsdtRateInfo,
} from "../../services/crypto";
import {
  classifyCryptoHistoryNeed,
  extractLegacyPurchaseRate,
  formatCryptoRate,
  normalizePurchaseDateKey,
  resolveCryptoPurchaseRate,
} from "../../services/cryptoPurchaseRate";
import { formatCurrency } from "../../lib/taxCalculator";
import { useSafeModalClose } from "../../hooks/useSafeModalClose";
import { useModalScrollLock } from "../../lib/useModalScrollLock";
import { useKeyboardViewport } from "../../lib/useKeyboardViewport";

registerLocale("ru", ru);

const POPULAR_TICKERS = ["USDT", "BTC", "ETH", "TON"];

interface CryptoFormProps {
  onClose: () => void;
  assetToEdit?: CryptoAsset;
}

export function CryptoForm({ onClose, assetToEdit }: CryptoFormProps) {
  const fieldId = useId();
  const { safeClose, isSubmitting } = useSafeModalClose(onClose);
  const comboboxRef = useRef<HTMLDivElement>(null);
  const modalBodyRef = useRef<HTMLDivElement>(null);
  useModalScrollLock(true, modalBodyRef);
  const { isKeyboardOpen, containerStyle: keyboardContainerStyle, panelStyle: keyboardPanelStyle } = useKeyboardViewport(modalBodyRef, true);

  const initialLegacy = assetToEdit && !assetToEdit.purchaseRate
    ? extractLegacyPurchaseRate(assetToEdit.comment)
    : null;

  const [formData, setFormData] = useState<Partial<CryptoAsset>>(
    assetToEdit
      ? {
          ...assetToEdit,
          purchaseRate: assetToEdit.purchaseRate ?? initialLegacy?.rate,
          comment: initialLegacy?.rate !== undefined ? initialLegacy.cleanComment : assetToEdit.comment,
        }
      : {
          ticker: "",
          quantity: 0,
          amount: 0,
          purchaseRate: undefined,
          comment: "",
          purchaseDate: toISOLocalDate(new Date()),
        },
  );

  const [query, setQuery] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [rates, setRates] = useState<CryptoRates | null>(() => getCachedCryptoRates());
  const [asyncUsdtRubState, setAsyncUsdtRubState] = useState<{
    key: string;
    info: UsdtRubRateInfo | null;
  } | null>(null);
  const [isLoadingUsdtRate, setIsLoadingUsdtRate] = useState(false);
  const [asyncCoinUsdtState, setAsyncCoinUsdtState] = useState<{
    key: string;
    info: CoinUsdtRateInfo | null;
  } | null>(null);
  const [isLoadingCoinRate, setIsLoadingCoinRate] = useState(false);

  const todayKey = toISOLocalDate(new Date());
  const tickerUpper = (formData.ticker || "").trim().toUpperCase();
  const isUsdt = tickerUpper === "USDT";
  const dateKeyRaw = (formData.purchaseDate || "").trim();
  const usdtRateKey = normalizePurchaseDateKey(formData.purchaseDate) || todayKey;
  const coinRateKey = !isUsdt && tickerUpper ? `${tickerUpper}_${dateKeyRaw}` : "";

  const historyNeed = classifyCryptoHistoryNeed({
    ticker: formData.ticker,
    amount: formData.amount,
    quantity: formData.quantity,
    manualPurchaseRate: formData.purchaseRate,
    comment: formData.comment,
  });

  const syncCoinUsdtInfo =
    historyNeed.needsCoinHistory && tickerUpper
      ? getCachedCoinUsdtRateOnDate(tickerUpper, formData.purchaseDate, rates, {
          allowLiveFallbackForPast: false,
        })
      : null;

  const resolvedAsyncCoin =
    asyncCoinUsdtState?.key === coinRateKey ? asyncCoinUsdtState.info : null;

  const coinUsdtInfo: CoinUsdtRateInfo | null =
    historyNeed.needsCoinHistory && tickerUpper
      ? syncCoinUsdtInfo ?? resolvedAsyncCoin
      : null;

  const isCoinRatePending =
    historyNeed.needsCoinHistory &&
    Boolean(tickerUpper) &&
    !syncCoinUsdtInfo &&
    (isLoadingCoinRate || asyncCoinUsdtState?.key !== coinRateKey);

  const syncUsdtRubInfo = historyNeed.needsUsdtRubHistory
    ? getCachedUsdtRubRateOnDate(formData.purchaseDate, rates, {
        allowLiveFallbackForPast: false,
      })
    : null;

  const resolvedAsyncUsdt =
    asyncUsdtRubState?.key === usdtRateKey ? asyncUsdtRubState.info : null;

  const usdtRubInfo: UsdtRubRateInfo | null = historyNeed.needsUsdtRubHistory
    ? syncUsdtRubInfo ?? resolvedAsyncUsdt
    : null;

  const isUsdtRatePending =
    historyNeed.needsUsdtRubHistory &&
    !syncUsdtRubInfo &&
    (isLoadingUsdtRate || asyncUsdtRubState?.key !== usdtRateKey);

  useEffect(() => {
    getCryptoRates().then((nextRates) => {
      if (nextRates) {
        setRates((prev) => (prev === nextRates ? prev : nextRates));
      }
    });
  }, []);

  useEffect(() => {
    if (!historyNeed.needsCoinHistory || !tickerUpper) {
      setIsLoadingCoinRate(false);
      return;
    }

    let cancelled = false;
    const cachedCoin = getCachedCoinUsdtRateOnDate(tickerUpper, formData.purchaseDate, rates, {
      allowLiveFallbackForPast: false,
    });
    if (cachedCoin) {
      setAsyncCoinUsdtState({ key: coinRateKey, info: cachedCoin });
      setIsLoadingCoinRate(false);
      return;
    }

    setIsLoadingCoinRate(true);
    getCoinUsdtRateOnDate(tickerUpper, formData.purchaseDate, rates)
      .then((info) => {
        if (!cancelled) {
          setAsyncCoinUsdtState({ key: coinRateKey, info: info ?? null });
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingCoinRate(false);
      });

    return () => {
      cancelled = true;
    };
  }, [historyNeed.needsCoinHistory, tickerUpper, formData.purchaseDate, coinRateKey, rates]);

  useEffect(() => {
    if (!historyNeed.needsUsdtRubHistory) {
      setIsLoadingUsdtRate(false);
      return;
    }

    let cancelled = false;
    const cached = getCachedUsdtRubRateOnDate(formData.purchaseDate, rates, {
      allowLiveFallbackForPast: false,
    });
    if (cached) {
      setAsyncUsdtRubState({ key: usdtRateKey, info: cached });
      setIsLoadingUsdtRate(false);
      return;
    }

    setIsLoadingUsdtRate(true);
    getUsdtRubRateOnDate(formData.purchaseDate, rates)
      .then((info) => {
        if (!cancelled) {
          setAsyncUsdtRubState({ key: usdtRateKey, info: info ?? null });
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingUsdtRate(false);
      });

    return () => {
      cancelled = true;
    };
  }, [historyNeed.needsUsdtRubHistory, formData.purchaseDate, usdtRateKey, rates]);

  const [quantityStr, setQuantityStr] = useState<string>(
    assetToEdit ? assetToEdit.quantity.toString() : "",
  );
  const [amountStr, setAmountStr] = useState<string>(
    assetToEdit ? assetToEdit.amount.toString() : "",
  );
  const [purchaseRateStr, setPurchaseRateStr] = useState<string>(() => {
    const initialRate = assetToEdit?.purchaseRate ?? initialLegacy?.rate;
    return initialRate !== undefined && initialRate !== null && initialRate > 0
      ? initialRate.toString()
      : "";
  });
  const [isPurchaseDateOpen, setIsPurchaseDateOpen] = useState(false);

  const currentQuoteRate = tickerUpper
    ? getCryptoRate(tickerUpper, isUsdt ? "rub" : "usd", rates)
    : null;
  const currentRubQuoteRate = tickerUpper
    ? getCryptoRate(tickerUpper, "rub", rates)
    : null;
  const liveUsdtRubRate = getCryptoRate("USDT", "rub", rates);

  const resolvedAutoRate = resolveCryptoPurchaseRate({
    ticker: formData.ticker,
    amount: formData.amount,
    quantity: formData.quantity,
    purchaseDate: formData.purchaseDate,
    todayDateKey: todayKey,
    usdtRubRate: usdtRubInfo,
    usdtRubLoading: isUsdtRatePending,
    coinUsdtRate: coinUsdtInfo,
    coinUsdtLoading: isCoinRatePending,
  });

  const autoPurchaseRate = resolvedAutoRate.rate;

  const parsedFormDate = parseISOLocalDate(formData.purchaseDate);
  const formattedFormDate = parsedFormDate
    ? `${String(parsedFormDate.getDate()).padStart(2, "0")}.${String(parsedFormDate.getMonth() + 1).padStart(2, "0")}.${parsedFormDate.getFullYear()}`
    : null;
  const isHistoricalDate = Boolean(formData.purchaseDate && formData.purchaseDate < todayKey);

  const filteredTickers = query === "" 
    ? POPULAR_TICKERS 
    : POPULAR_TICKERS.filter(b => b.toLowerCase().includes(query.toLowerCase()));

  const handleAmountChange = (val: string, setter: (val: string) => void, field: keyof CryptoAsset) => {
    const res = sanitizeDecimalInput(val);
    if (res) {
      setter(res.display);
      setFormError(null);
      setFormData((prev) => ({
        ...prev,
        [field]: res.value ?? 0,
      }));
    }
  };

  const handleStepQuantity = (delta: number) => {
    const current = Number(quantityStr.replace(",", ".")) || 0;
    const step = current < 1 && delta > 0 ? 0.1 : current <= 1 && delta < 0 ? 0.1 : 1;
    const effectiveDelta = delta > 0 ? step : -step;
    const next = Math.max(0, Math.round((current + effectiveDelta) * 10000) / 10000);
    const nextStr = next === 0 ? "0" : String(next);
    setQuantityStr(nextStr);
    setFormError(null);
    setFormData((prev) => ({ ...prev, quantity: next }));
  };

  const handleClearQuantity = () => {
    setQuantityStr("");
    setFormError(null);
    setFormData((prev) => ({ ...prev, quantity: 0 }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedTicker = (formData.ticker || "").trim().toUpperCase();
    if (!normalizedTicker) {
      setFormError("Укажите тикер");
      return;
    }

    const quantityVal = formData.quantity;
    if (typeof quantityVal !== "number" || !Number.isFinite(quantityVal) || quantityVal <= 0) {
      setFormError("Укажите количество монет больше 0");
      return;
    }

    const amountVal = formData.amount;
    if (typeof amountVal !== "number" || !Number.isFinite(amountVal) || amountVal <= 0) {
      setFormError("Укажите вложенную сумму больше 0");
      return;
    }

    const normalizedDate = normalizePurchaseDateKey(formData.purchaseDate);
    if (normalizedDate && normalizedDate > todayKey) {
      setFormError("Дата покупки не может быть в будущем");
      return;
    }

    if (
      formData.purchaseRate !== undefined &&
      (typeof formData.purchaseRate !== "number" ||
        !Number.isFinite(formData.purchaseRate) ||
        formData.purchaseRate <= 0)
    ) {
      setFormError("Укажите корректный курс покупки больше 0");
      return;
    }

    setFormError(null);

    safeClose(async () => {
      try {
        const dataToSave = {
          ...formData,
          ticker: normalizedTicker,
          userId: auth.currentUser?.uid || "local",
          updatedAt: Date.now()
        } as CryptoAsset;

        if (assetToEdit && assetToEdit.id) {
          await db.cryptoAssets.put({ ...dataToSave, id: assetToEdit.id });
        } else {
          await db.cryptoAssets.add(dataToSave);
        }
        emitSyncEvent("syncing");
        syncWithFirebase().catch(logger.error);
      } catch (err) {
        logger.error("Error saving crypto asset:", err);
        setFormError("Ошибка при сохранении");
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
                "border-b border-slate-200 dark:border-slate-800 flex flex-col relative z-10 shrink-0 bg-white dark:bg-slate-950",
                isKeyboardOpen ? "px-5 py-3 gap-1" : "px-5 py-4 sm:px-7 sm:py-5 gap-4"
              )}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={cn(
                      "rounded-xl bg-amber-100 dark:bg-amber-500/15 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0",
                      isKeyboardOpen ? "w-8 h-8 rounded-lg" : "w-10 h-10 sm:w-11 sm:h-11"
                    )}
                  >
                    <Bitcoin className={cn("stroke-[2px]", isKeyboardOpen ? "w-4 h-4" : "w-5 h-5 sm:w-6 sm:h-6")} />
                  </div>
                  <div className="flex flex-col justify-center min-w-0">
                    <Dialog.Title
                      as="h3"
                      className="text-lg sm:text-xl font-bold tracking-tight text-slate-950 dark:text-white leading-tight truncate"
                    >
                      {assetToEdit ? "Редактировать крипту" : "Новый криптоактив"}
                    </Dialog.Title>
                    {!isKeyboardOpen && (
                      <p className="text-slate-500 dark:text-slate-400 text-[11px] sm:text-xs font-medium leading-tight mt-0.5 truncate">
                        Информация об активе в портфеле
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => safeClose()}
                  aria-label="Закрыть"
                  className="w-9 h-9 shrink-0 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-white/5 rounded-full transition-colors active:scale-90 cursor-pointer relative z-20 after:content-[''] after:absolute after:-inset-1.5"
                >
                  <X className="w-5 h-5 text-slate-500" />
                </button>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col shrink min-h-0 relative">
              <div ref={modalBodyRef} className="shrink min-h-0 overflow-y-auto overscroll-contain [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] relative">
                <div className="px-5 py-4 sm:px-7 sm:py-6 flex flex-col gap-4 sm:gap-5 flex-shrink-0">
                
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
                    <Combobox
                      value={formData.ticker || ""}
                      onChange={(val) => {
                        setFormError(null);
                        setFormData((prev) => ({ ...prev, ticker: val || undefined }));
                      }}
                    >
                    {({ open }) => (
                  <div className={cn("space-y-1.5 relative", open ? "z-[60]" : "z-30")}>
                    <label htmlFor={`${fieldId}-ticker`} className="h-5 flex items-center gap-2 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">
                      <Coins className="w-3.5 h-3.5 text-amber-500 stroke-[1.5px] shrink-0" />
                      Тикер
                    </label>
                      <div ref={comboboxRef} className="relative">
                        <div className="relative w-full cursor-default overflow-hidden bg-transparent text-left focus:outline-none">
                          <Combobox.Input
                            id={`${fieldId}-ticker`}
                            required
                            className="apple-input w-full pr-10 uppercase"
                            placeholder="USDT, BTC..."
                            onChange={(event) => {
                              const upper = event.target.value.toUpperCase();
                              setQuery(upper);
                              setFormError(null);
                              setFormData((prev) => ({ ...prev, ticker: upper }));
                            }}
                          />
                          <Combobox.Button className="absolute inset-y-0 right-0 flex items-center pr-3 after:content-[''] after:absolute after:-inset-1" aria-label="Выбрать тикер">
                            <ChevronDown className="h-4 w-4 text-slate-400" aria-hidden="true" />
                          </Combobox.Button>
                        </div>
                        <DropdownPortal targetRef={comboboxRef} matchWidth isOpen={open}>
                        <Transition
                          as={Fragment}
                          leave="transition ease-in duration-100"
                          leaveFrom="opacity-100"
                          leaveTo="opacity-0"
                          afterLeave={() => setQuery("")}
                        >
                          <Combobox.Options className="max-h-60 w-full overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-2xl p-1.5 flex flex-col gap-0.5 text-sm shadow-[0_16px_40px_rgba(0,0,0,0.1)] dark:shadow-[0_16px_40px_rgba(0,0,0,0.5)] border border-slate-200/60 dark:border-white/[0.08] focus:outline-none">
                            {filteredTickers.length === 0 && query !== "" ? (
                              <div className="relative cursor-default select-none py-2 px-4 text-slate-500 dark:text-slate-400">
                                Нажмите Enter, чтобы добавить "{query}"
                              </div>
                            ) : (
                              filteredTickers.map((ticker) => (
                                <Combobox.Option
                                  key={ticker}
                                  className={({ active }) =>
                                    cn(
                                      "relative cursor-pointer select-none py-2.5 px-4 rounded-xl font-medium transition-all flex items-center gap-2",
                                      active ? "bg-amber-50 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400" : "text-slate-700 dark:text-slate-300"
                                    )
                                  }
                                  value={ticker}
                                >
                                  <CryptoLogo ticker={ticker} className="w-4 h-4 shrink-0" />
                                  {ticker}
                                </Combobox.Option>
                              ))
                            )}
                          </Combobox.Options>
                        </Transition>
                        </DropdownPortal>
                      </div>
                  </div>
                    )}
                    </Combobox>

                  <div className="space-y-1.5">
                    <label htmlFor={`${fieldId}-quantity`} className="h-5 flex items-center gap-2 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">
                      <Hash className="w-3.5 h-3.5 text-amber-500 stroke-[1.5px] shrink-0" />
                      Количество
                    </label>
                    <div className="flex items-center h-[46px] rounded-ui border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 focus-within:ring-4 focus-within:ring-primary-500/10 focus-within:border-primary-500 dark:focus-within:border-primary-500 transition-all overflow-hidden">
                      <StepperButton
                        type="minus"
                        onClick={() => handleStepQuantity(-1)}
                        disabled={!quantityStr || Number(quantityStr.replace(",", ".")) <= 0}
                        title="Уменьшить количество"
                      />
                      <div className="w-px self-stretch bg-slate-200 dark:bg-slate-700/50" />
                      <div className="relative flex-1 h-full flex items-center">
                        <input
                          id={`${fieldId}-quantity`}
                          required
                          type="text"
                          inputMode="decimal"
                          value={quantityStr}
                          onChange={(e) => handleAmountChange(e.target.value, setQuantityStr, 'quantity')}
                          className={cn(
                            "w-full h-full bg-transparent border-0 outline-none text-center tabular-nums text-sm font-medium text-slate-950 dark:text-white py-0 focus:ring-0 placeholder:font-sans placeholder:text-slate-400 dark:placeholder:text-slate-500",
                            Boolean(quantityStr) && "pr-8"
                          )}
                          placeholder="0.00"
                        />
                        {Boolean(quantityStr) && (
                          <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
                            <ClearButton
                              onClick={handleClearQuantity}
                              title="Очистить количество"
                            />
                          </div>
                        )}
                      </div>
                      <div className="w-px self-stretch bg-slate-200 dark:bg-slate-700/50" />
                      <StepperButton
                        type="plus"
                        onClick={() => handleStepQuantity(1)}
                        title="Увеличить количество"
                      />
                    </div>
                    <p className="text-[10px] text-slate-500/80 px-1">Количество монет/токенов</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
                  <div className="space-y-1.5">
                    <label htmlFor={`${fieldId}-amount`} className="h-5 flex items-center gap-2 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">
                      <Wallet className="w-3.5 h-3.5 text-amber-500 stroke-[1.5px] shrink-0" />
                      Вложено, ₽
                    </label>
                    <div className="relative">
                      <input
                        id={`${fieldId}-amount`}
                        required
                        type="text"
                        inputMode="decimal"
                        value={amountStr}
                        onChange={(e) => handleAmountChange(e.target.value, setAmountStr, 'amount')}
                        className={cn("apple-input w-full tabular-nums text-sm", Boolean(amountStr) && "pr-9")}
                        placeholder="0"
                      />
                      {Boolean(amountStr) && (
                        <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
                          <ClearButton
                            onClick={() => {
                              setAmountStr("");
                              setFormData((prev) => ({ ...prev, amount: 0 }));
                            }}
                            title="Очистить сумму"
                          />
                        </div>
                      )}
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <p className="text-[10px] text-slate-500/80 px-1">Себестоимость покупки</p>
                      <div 
                        className={cn(
                          "grid",
                          (tickerUpper && (formData.quantity || 0) > 0 && currentQuoteRate) ? "grid-rows-[1fr] opacity-100 pointer-events-auto" : "grid-rows-[0fr] opacity-0 pointer-events-none"
                        )}
                      >
                        <div className="overflow-hidden">
                          <div className="pt-0.5">
                            <p className="text-[10px] text-slate-500/80 px-1 font-medium tabular-nums">
                              {isUsdt ? (
                                <>Сейчас: ≈ {formatCurrency((formData.quantity || 0) * (currentQuoteRate || 0))}</>
                              ) : (
                                <>
                                  Сейчас: ≈{" "}
                                  {formatCurrency(
                                    (formData.quantity || 0) *
                                      (currentRubQuoteRate || (currentQuoteRate || 0) * (liveUsdtRubRate || 0))
                                  )}{" "}
                                  ({formatCryptoRate((formData.quantity || 0) * (currentQuoteRate || 0), { isUsdt: false, minFractionDigits: 2 })} USDT)
                                </>
                              )}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                  
                  <div className="space-y-1.5 relative z-20">
                    <label htmlFor={`${fieldId}-purchase-date`} className="h-5 flex items-center gap-2 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">
                      <CalendarIcon className="w-3.5 h-3.5 text-amber-500 stroke-[1.5px] shrink-0" />
                      Дата покупки
                    </label>
                    <div className="relative w-full group">
                      <DatePicker
                        id={`${fieldId}-purchase-date`}
                        selected={parseISOLocalDate(formData.purchaseDate)}
                        maxDate={new Date()}
                        onChange={(date: Date | null) => {
                          setFormError(null);
                          if (date) {
                            const selectedIso = toISOLocalDate(date);
                            const clampedIso = selectedIso > todayKey ? todayKey : selectedIso;
                            setFormData(p => ({ ...p, purchaseDate: clampedIso }));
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
                        className="datepicker-toggle-btn-purchase absolute right-3 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-amber-500 transition-colors rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 active:scale-90 cursor-pointer z-20 flex items-center justify-center"
                        title="Выбрать дату"
                      >
                        <CalendarIcon className="w-4 h-4 stroke-[1.5px]" />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor={`${fieldId}-purchase-rate`} className="min-h-5 flex items-center gap-2 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest leading-snug">
                    <TrendingUp className="w-3.5 h-3.5 text-amber-500 stroke-[1.5px] shrink-0" />
                    {isUsdt
                      ? "Курс покупки, ₽ (Опционально)"
                      : "Курс покупки, USDT (Опционально)"}
                  </label>
                  <div className="relative">
                    <input
                      id={`${fieldId}-purchase-rate`}
                      type="text"
                      inputMode="decimal"
                      value={purchaseRateStr}
                      onChange={(e) => {
                        const res = sanitizeDecimalInput(e.target.value);
                        if (res) {
                          setPurchaseRateStr(res.display);
                          setFormError(null);
                          setFormData((prev) => ({
                            ...prev,
                            purchaseRate: res.value ?? undefined,
                          }));
                        }
                      }}
                      className={cn("apple-input w-full tabular-nums text-sm", Boolean(purchaseRateStr) && "pr-9")}
                      placeholder={
                        resolvedAutoRate.status === "loading"
                          ? "Загрузка исторического курса..."
                          : autoPurchaseRate !== null
                            ? `${resolvedAutoRate.isApproximate ? "Оценка: ≈ " : "Авторасчет: "}${formatCryptoRate(autoPurchaseRate, { isUsdt, minFractionDigits: 2 })}`
                            : isUsdt
                              ? "Например, 82,48"
                              : "Например, 78 634,6"
                      }
                    />
                    {Boolean(purchaseRateStr) && (
                      <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
                        <ClearButton
                          onClick={() => {
                            setPurchaseRateStr("");
                            setFormError(null);
                            setFormData((prev) => ({ ...prev, purchaseRate: undefined }));
                          }}
                          title="Очистить курс покупки"
                        />
                      </div>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-500/80 px-1">
                    {Boolean(purchaseRateStr)
                      ? "Задан вручную — авторасчёт отключён"
                      : isUsdt
                        ? "Если оставить пустым, рассчитывается автоматически из суммы и количества"
                        : !tickerUpper
                          ? "Курс приобретения монеты в пересчете на USDT"
                          : resolvedAutoRate.status === "loading"
                            ? `Загрузка исторического курса на ${formattedFormDate || "дату покупки"}...`
                            : resolvedAutoRate.source === "amount"
                              ? isHistoricalDate && formattedFormDate
                                ? `Из вложенной суммы и количества по курсу USDT на ${formattedFormDate}`
                                : "Из вложенной суммы и количества по текущему курсу USDT"
                              : resolvedAutoRate.source === "amount_cbr"
                                ? "Оценка из суммы и количества по курсу USD ЦБ РФ"
                                : resolvedAutoRate.source === "amount_live"
                                  ? "Оценка из суммы и количества по текущему курсу USDT"
                                  : resolvedAutoRate.source === "historical"
                                    ? `Рыночный курс 1 ${tickerUpper} на ${formattedFormDate || "дату покупки"}`
                                    : resolvedAutoRate.source === "live"
                                      ? resolvedAutoRate.isApproximate
                                        ? `История недоступна — оценка по текущему курсу 1 ${tickerUpper}`
                                        : `Рыночный курс 1 ${tickerUpper} на текущую дату`
                                      : resolvedAutoRate.source === "future"
                                        ? "Предварительная оценка по текущему курсу"
                                        : "Курс не определён — укажите вручную или заполните сумму"}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor={`${fieldId}-comment`} className="h-5 flex items-center gap-2 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">
                    <Info className="w-3.5 h-3.5 text-amber-500 stroke-[1.5px] shrink-0" />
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
                    placeholder="Дополнительные детали..."
                  />
                </div>
                </div>
                {formError && (
                  <p className="px-5 pb-3 sm:px-7 text-xs font-medium text-rose-500 dark:text-rose-400">
                    {formError}
                  </p>
                )}
              </div>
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
                    "flex-1 sm:flex-none sm:w-auto sm:py-2 sm:px-6 flex items-center justify-center gap-2 text-sm sm:text-xs font-bold uppercase tracking-wide text-white bg-amber-500 hover:bg-amber-600 sm:hover:scale-[1.02] rounded-xl transition-all shadow-[0_4px_16px_rgba(245,158,11,0.3)] hover:shadow-[0_4px_20px_rgba(245,158,11,0.4)] active:scale-95",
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

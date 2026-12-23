import { logger } from '../../lib/logger';
import React, { useState, useEffect, Fragment, useMemo, useRef } from "react";
import {
  X,
  Save,
  Calendar,
  Landmark,
  Percent,
  Wallet,
  HandCoins,
  Coins,
  Info,
  ChevronDown,
  Trash2,
  Settings,
  TrendingUp,
  Check,
  RotateCcw,
  ReceiptRussianRuble,
} from "lucide-react";
import { Listbox, Transition, Dialog } from "@headlessui/react";
import { registerLocale } from "react-datepicker";
import { ru } from "date-fns/locale";
import "react-datepicker/dist/react-datepicker.css";
import { motion, AnimatePresence } from "motion/react";
import { Deposit, Bank } from "../../types";
import { sanitizeDecimalInput } from "../../lib/numberInput";

import { BankIconEditor } from "./BankIconEditor";
import {
  DEMO_USER_ID,
  enqueueDeletionIfLive,
  getDataMode,
  getDbForMode,
  getDepositDraftStorageKey,
  syncWithFirebase,
  trackModeOperation,
} from "../../config/db";
import { cn } from "../../lib/utils";
import { differenceInDays } from "date-fns";
import { auth } from "../../config/firebase";
import {
  getAllBanks,
  DEFAULT_BANK_ICON,
  syncCustomBanksCache,
} from "../../lib/banks";
import { applySavingsAccountSnapshot } from "../../lib/depositCalculations";
import { estimateBankWithholdingForYear } from "../../lib/unifiedFinance";
import { getExchangeRates, getCachedExchangeRates, convertToRub, CurrencyRates } from "../../services/currency";
import { formatCurrency } from "../../lib/taxCalculator";
import { showToast } from "../../lib/toast";
import { useDeposits } from "../../context/DepositsContext";
import { useSettings } from "../../context/SettingsContext";

import { DepositFormBankPicker } from "./DepositFormBankPicker";
import { DepositFormFormulaSelect } from "./DepositFormFormulaSelect";
import { DepositFormDateFields } from "./DepositFormDateFields";
import { ClearButton } from "../ui/ClearButton";
import { StepperButton } from "../ui/StepperButton";
import { useSafeModalClose } from "../../hooks/useSafeModalClose";
import { useModalScrollLock } from "../../lib/useModalScrollLock";
import { useKeyboardViewport } from "../../lib/useKeyboardViewport";

registerLocale("ru", ru);

interface DepositFormProps {
  deposit?: Deposit;
  onClose: () => void;
}

export function DepositForm({ deposit, onClose }: DepositFormProps) {
  const { safeClose, isSubmitting } = useSafeModalClose(onClose);
  const { deposits: allDeposits } = useDeposits();
  const { taxSettings } = useSettings();
  // Scroll locking handled by Dialog natively

  const [duration, setDuration] = useState<number | "">("");
  const [banks, setBanks] = useState<Bank[]>([]);
  const [query, setQuery] = useState("");
  const [showBankEditor, setShowBankEditor] = useState(false);
  const [newBank, setNewBank] = useState<Partial<Bank>>({
    name: "",
    color: "#0d9488",
    logoText: "",
    logoUrl: DEFAULT_BANK_ICON,
    iconScale: 1,
    iconOffsetX: 0,
    iconOffsetY: 0,
    isCustom: true,
  });

  const [formData, setFormData] = useState<Partial<Deposit>>({
    bank: "",
    startDate: new Date(),
    endDate: null,
    amount: 0,
    currency: "RUB",
    rate: 0,
    formula: "simple_days",
    sourceNote: "",
    comment: "",
    isClosed: false,
    isArchived: 0,
    splitIncome: false,
  });

  const [hasDraft, setHasDraft] = useState(false);
  const [draftData, setDraftData] = useState<{
    formData?: Partial<Deposit> & {
      startDate?: number | null;
      endDate?: number | null;
    };
    duration?: number | string;
  } | null>(null);
  const isDraftInitializedRef = useRef(false);
  const bankInputRef = useRef<HTMLInputElement>(null);

  const [bankInputMode, setBankInputMode] = useState<"text" | "none">("text");

  // String state variants to allow natural typing with dots, commas, leading zeros (e.g. "0.1", "0,1")
  const [amountStr, setAmountStr] = useState<string>("");
  const [rateStr, setRateStr] = useState<string>("");
  const [durationStr, setDurationStr] = useState<string>("");
  const [factIncomeStr, setFactIncomeStr] = useState<string>("");
  const [withheldTaxStr, setWithheldTaxStr] = useState<string>("");
  const [selectedWithheldYear, setSelectedWithheldYear] = useState<number>(2027);
  const [exchangeRateOnOpenStr, setExchangeRateOnOpenStr] =
    useState<string>("");

  const withholdingYears = useMemo(() => {
    const nowYear = new Date().getFullYear();
    const startYear =
      formData.startDate instanceof Date && !isNaN(formData.startDate.getTime())
        ? formData.startDate.getFullYear()
        : nowYear;
    const endYear =
      formData.endDate instanceof Date && !isNaN(formData.endDate.getTime())
        ? formData.endDate.getFullYear()
        : null;

    const yearsSet = new Set<number>();
    if (formData.withheldTaxByYear) {
      Object.keys(formData.withheldTaxByYear).forEach((y) => {
        const num = Number(y);
        if (Number.isFinite(num) && num >= 2027) yearsSet.add(num);
      });
    }

    if (endYear !== null) {
      if (formData.splitIncome) {
        const from = Math.max(2027, startYear);
        for (let y = from; y <= endYear; y++) {
          yearsSet.add(y);
        }
      } else if (endYear >= 2027) {
        yearsSet.add(endYear);
      }
    } else {
      const from = Math.max(2027, startYear);
      const to = Math.max(2027, nowYear, startYear);
      if (nowYear >= 2027 || startYear >= 2027 || (formData.withheldTax !== undefined && formData.withheldTax !== null)) {
        for (let y = from; y <= to; y++) {
          yearsSet.add(y);
        }
      }
    }

    return Array.from(yearsSet).sort((a, b) => a - b);
  }, [formData.startDate, formData.endDate, formData.splitIncome, formData.withheldTaxByYear, formData.withheldTax]);

  const showWithheldTaxField = withholdingYears.length > 0;
  const isMultiYearWithholding = withholdingYears.length > 1;

  useEffect(() => {
    if (withholdingYears.length > 0 && !withholdingYears.includes(selectedWithheldYear)) {
      setSelectedWithheldYear(withholdingYears[withholdingYears.length - 1]);
    }
  }, [withholdingYears, selectedWithheldYear]);

  // Synchronize string states on initial load, draft restore, or external changes
  useEffect(() => {
    if (formData.amount !== undefined) {
      const parsedAmount = Number(amountStr) || 0;
      if (parsedAmount !== formData.amount) {
        setAmountStr(formData.amount === 0 ? "" : String(formData.amount));
      }
    }
  }, [formData.amount]);

  useEffect(() => {
    if (formData.rate !== undefined) {
      const parsedRate = Number(rateStr) || 0;
      if (parsedRate !== formData.rate) {
        setRateStr(formData.rate === 0 ? "" : String(formData.rate));
      }
    }
  }, [formData.rate]);

  useEffect(() => {
    if (duration !== undefined) {
      const parsedDuration = Number(durationStr) || 0;
      if (parsedDuration !== (duration === "" ? 0 : duration)) {
        setDurationStr(duration === "" ? "" : String(duration));
      }
    }
  }, [duration]);

  useEffect(() => {
    if (formData.factIncome !== undefined && formData.factIncome !== null) {
      const parsedFact = Number(factIncomeStr) || 0;
      if (parsedFact !== formData.factIncome) {
        setFactIncomeStr(String(formData.factIncome));
      }
    } else {
      setFactIncomeStr("");
    }
  }, [formData.factIncome]);

  useEffect(() => {
    const activeVal = isMultiYearWithholding
      ? formData.withheldTaxByYear?.[selectedWithheldYear]
      : formData.withheldTaxByYear?.[selectedWithheldYear] ?? formData.withheldTax;

    if (activeVal !== undefined && activeVal !== null && Number.isFinite(activeVal)) {
      const parsed = Number(withheldTaxStr.replace(",", "."));
      if (withheldTaxStr === "" || Number.isNaN(parsed) || parsed !== activeVal) {
        setWithheldTaxStr(String(activeVal));
      }
    } else if (withheldTaxStr !== "") {
      setWithheldTaxStr("");
    }
  }, [formData.withheldTax, formData.withheldTaxByYear, selectedWithheldYear, isMultiYearWithholding]);

  useEffect(() => {
    if (
      formData.exchangeRateOnOpen !== undefined &&
      formData.exchangeRateOnOpen !== null
    ) {
      const parsedRate = Number(exchangeRateOnOpenStr.replace(",", ".")) || 0;
      if (parsedRate !== formData.exchangeRateOnOpen) {
        setExchangeRateOnOpenStr(String(formData.exchangeRateOnOpen));
      }
    } else {
      setExchangeRateOnOpenStr("");
    }
  }, [formData.exchangeRateOnOpen]);

  const [rates, setRates] = useState<CurrencyRates | null>(() => getCachedExchangeRates());

  useEffect(() => {
    getExchangeRates().then((nextRates) => {
      if (nextRates) {
        setRates((prev) => (prev === nextRates ? prev : nextRates));
      }
    });
  }, []);

  const isForeignCurrency = Boolean(
    formData.currency && formData.currency !== "RUB"
  );

  const currentCbrRate = useMemo(() => {
    if (!isForeignCurrency) return 0;
    return convertToRub(1, formData.currency || "USD", rates);
  }, [isForeignCurrency, formData.currency, rates]);

  const rubEquivalent = useMemo(() => {
    const amt = Number(formData.amount) || 0;
    if (amt <= 0) return 0;
    if (formData.exchangeRateOnOpen && formData.exchangeRateOnOpen > 0) {
      return amt * formData.exchangeRateOnOpen;
    }
    return convertToRub(amt, formData.currency || "USD", rates);
  }, [formData.amount, formData.exchangeRateOnOpen, formData.currency, rates]);

  const withholdingPreview = useMemo(() => {
    if (!showWithheldTaxField) return null;
    return estimateBankWithholdingForYear({
      deposits: allDeposits,
      draftDeposit: formData,
      editingDepositId: deposit?.id,
      year: selectedWithheldYear,
      taxSettings: taxSettings || [],
      currencyRates: rates,
    });
  }, [showWithheldTaxField, allDeposits, formData, deposit?.id, selectedWithheldYear, taxSettings, rates]);

  const withholdingRatePct = withholdingPreview ? Math.round(withholdingPreview.rate * 100) : 13;
  const withholdingPlaceholder = useMemo(() => {
    if (!withholdingPreview || !formData.bank?.trim() || withholdingPreview.bankIncomeRub <= 0) {
      return `Автопрогноз ${withholdingRatePct}%`;
    }
    if (withholdingPreview.estimatedWithheld > 0) {
      return `~${Math.round(withholdingPreview.estimatedWithheld).toLocaleString("ru-RU")} ₽`;
    }
    return "0 ₽ (в пределах лимита)";
  }, [withholdingPreview, formData.bank, withholdingRatePct]);

  const withholdingHint = useMemo(() => {
    if (!withholdingPreview || !formData.bank?.trim() || withholdingPreview.bankIncomeRub <= 0) {
      return "Фактический НДФЛ из выписки банка";
    }
    if (withholdingPreview.estimatedWithheld > 0) {
      return withholdingPreview.otherDepositsCount > 0
        ? `Автопрогноз ${withholdingRatePct}% по банку (+ ещё ${withholdingPreview.otherDepositsCount} вкл.) · факт приоритетнее`
        : `Автопрогноз ${withholdingRatePct}% сверх лимита · факт из выписки приоритетнее`;
    }
    return withholdingPreview.otherDepositsCount > 0
      ? `Доход по банку (+ ещё ${withholdingPreview.otherDepositsCount} вкл.) ниже лимита · факт приоритетнее`
      : "Доход по банку ниже лимита · факт из выписки приоритетнее";
  }, [withholdingPreview, formData.bank, withholdingRatePct]);

  const handleStepRate = (delta: number) => {
    const current = Number(rateStr.replace(",", ".")) || 0;
    const next = Math.max(0, Math.round((current + delta) * 10) / 10);
    const formatted = next === 0 ? "0" : next.toString();
    setRateStr(formatted);
    setFormData((prev) => ({ ...prev, rate: next }));
  };

  const handleClearRate = () => {
    setRateStr("");
    setFormData((prev) => ({ ...prev, rate: 0 }));
  };

  // Check for draft on mount
  useEffect(() => {
    if (!deposit && !isDraftInitializedRef.current) {
      isDraftInitializedRef.current = true;
      try {
        const stored = localStorage.getItem(getDepositDraftStorageKey());
        if (stored) {
          const parsed = JSON.parse(stored);
          const f = parsed?.formData;
          if (
            f &&
            ((f.amount && f.amount > 0) ||
              (f.bank && f.bank.trim() !== "") ||
              (f.sourceNote && f.sourceNote.trim() !== "") ||
              (f.comment && f.comment.trim() !== "") ||
              (f.rate && f.rate > 0) ||
              (f.currency && f.currency !== "RUB"))
          ) {
            setDraftData(parsed);
            setHasDraft(true);
          }
        }
      } catch (err) {
        logger.error("Failed to read deposit draft:", err);
      }
    }
  }, [deposit]);

  // Save draft on changes (only for new deposits and when draft prompt is not pending)
  useEffect(() => {
    if (deposit || !isDraftInitializedRef.current || hasDraft) {
      return;
    }

    const isInitialBlank =
      (!formData.bank || formData.bank.trim() === "") &&
      (!formData.amount || formData.amount === 0) &&
      (!formData.rate || formData.rate === 0) &&
      (!formData.sourceNote || formData.sourceNote.trim() === "") &&
      (!formData.comment || formData.comment.trim() === "") &&
      (!formData.currency || formData.currency === "RUB") &&
      formData.formula === "simple_days";

    if (!isInitialBlank) {
      const draftPayload = {
        formData: {
          ...formData,
          startDate:
            formData.startDate instanceof Date &&
            !isNaN(formData.startDate.getTime())
              ? formData.startDate.getTime()
              : null,
          endDate:
            formData.endDate instanceof Date &&
            !isNaN(formData.endDate.getTime())
              ? formData.endDate.getTime()
              : null,
        },
        duration,
      };
      try {
        localStorage.setItem(getDepositDraftStorageKey(), JSON.stringify(draftPayload));
      } catch (e) {
        logger.error("Failed to save deposit draft:", e);
      }
    } else {
      localStorage.removeItem(getDepositDraftStorageKey());
    }
  }, [formData, duration, deposit, hasDraft]);

  const handleRestoreDraft = () => {
    let data = draftData;
    if (!data) {
      try {
        const stored = localStorage.getItem(getDepositDraftStorageKey());
        if (stored) data = JSON.parse(stored);
      } catch (e) {
        logger.error("Failed to parse stored draft:", e);
      }
    }

    if (data?.formData) {
      const f = data.formData;
      const restoredStartDate = f.startDate ? new Date(f.startDate) : new Date();
      const restoredEndDate = f.endDate ? new Date(f.endDate) : null;

      setFormData((prev) => ({
        ...prev,
        ...f,
        startDate:
          isNaN(restoredStartDate.getTime()) ? new Date() : restoredStartDate,
        endDate:
          restoredEndDate && !isNaN(restoredEndDate.getTime())
            ? restoredEndDate
            : null,
      }));

      if (data.duration !== undefined && data.duration !== null) {
        const parsedDuration =
          data.duration === "" ? "" : Number(data.duration);
        setDuration(
          parsedDuration === "" || isNaN(parsedDuration) ? "" : parsedDuration
        );
        setDurationStr(data.duration === "" ? "" : String(data.duration));
      }

      if (f.amount !== undefined && f.amount !== null) {
        setAmountStr(f.amount === 0 ? "" : String(f.amount));
      }
      if (f.rate !== undefined && f.rate !== null) {
        setRateStr(f.rate === 0 ? "" : String(f.rate));
      }
      if (f.bank) {
        setQuery(f.bank);
      }
      if (f.factIncome !== undefined && f.factIncome !== null) {
        setFactIncomeStr(String(f.factIncome));
      }
      if (f.withheldTax !== undefined && f.withheldTax !== null) {
        setWithheldTaxStr(String(f.withheldTax));
      }
      if (f.exchangeRateOnOpen !== undefined && f.exchangeRateOnOpen !== null) {
        setExchangeRateOnOpenStr(String(f.exchangeRateOnOpen));
      }
    }

    setHasDraft(false);
    setDraftData(null);
  };

  const handleDiscardDraft = () => {
    try {
      localStorage.removeItem(getDepositDraftStorageKey());
    } catch (e) {
      logger.error("Failed to remove draft:", e);
    }
    setHasDraft(false);
    setDraftData(null);
  };

  useEffect(() => {
    const loadBanks = async () => {
      const allBanks = await getAllBanks();
      setBanks(allBanks);
    };
    loadBanks();
  }, []);

  useEffect(() => {
    if (deposit) {
      const startDate = deposit.startDate
        ? new Date(deposit.startDate)
        : new Date();
      const endDate = deposit.endDate ? new Date(deposit.endDate) : null;

       
      setFormData({
        ...deposit,
        sourceNote: deposit.sourceNote ?? "",
        comment: deposit.comment ?? "",
        startDate: isNaN(startDate.getTime()) ? new Date() : startDate,
        endDate: endDate && !isNaN(endDate.getTime()) ? endDate : null,
      });
      if (
        deposit.endDate &&
        !isNaN(startDate.getTime()) &&
        endDate &&
        !isNaN(endDate.getTime())
      ) {
        setDuration(differenceInDays(endDate, startDate));
      }
    }
  }, [deposit]);

  const filteredBanks = useMemo(() => {
    return query === ""
      ? banks
      : banks.filter((bank) =>
          (bank.name || "")
            .toLowerCase()
            .replace(/\s+/g, "")
            .includes(query.toLowerCase().replace(/\s+/g, "")),
        );
  }, [banks, query]);

  const handleSaveNewBank = async () => {
    if (!newBank.name) return;
    const activeMode = getDataMode();
    const targetDb = getDbForMode(activeMode);
    const user = auth.currentUser;
    const bankToSave = {
      ...newBank,
      isCustom: true,
      userId: activeMode === "demo" ? DEMO_USER_ID : user?.uid,
      logoText: newBank.name.charAt(0).toUpperCase(),
      updatedAt: Date.now(),
    } as Bank;

    // Dexie will auto-generate id since banks table uses ++id or preserve existing
    const id = await trackModeOperation(activeMode, targetDb.banks.put(bankToSave));
    const savedBank = { ...bankToSave, id };

    // Sync synchronous RAM cache immediately
    await syncCustomBanksCache();

    if (newBank.id) {
      setBanks((prev) =>
        prev.map((b) => (b.id === newBank.id ? savedBank : b)),
      );
    } else {
      setBanks((prev) => [...prev, savedBank]);
    }

    setFormData((prev) => ({ ...prev, bank: savedBank.name }));
    setShowBankEditor(false);

    // Sync with Firebase in background
    if (activeMode === "live") {
      syncWithFirebase().catch(logger.error);
    }
  };

  const handleEditBank = (e: React.MouseEvent, bank: Bank) => {
    e.preventDefault();
    e.stopPropagation();
    setNewBank(bank);
    setShowBankEditor(true);
  };

  const [bankToDelete, setBankToDelete] = useState<string | number | null>(
    null,
  );
  const cancelDeleteBankRef = useRef<HTMLButtonElement>(null);
  const modalBodyRef = useRef<HTMLDivElement>(null);
  useModalScrollLock(true, modalBodyRef);
  const { isKeyboardOpen, containerStyle: keyboardContainerStyle, panelStyle: keyboardPanelStyle } = useKeyboardViewport(modalBodyRef, true);

  const confirmDeleteBank = async () => {
    if (!bankToDelete) return;
    const activeMode = getDataMode();
    const targetDb = getDbForMode(activeMode);
    const targetBankId = bankToDelete;
    await trackModeOperation(
      activeMode,
      (async () => {
        await targetDb.banks.delete(targetBankId);
        if (activeMode === "live") {
          await enqueueDeletionIfLive("banks", targetBankId);
        }
      })()
    );
    await syncCustomBanksCache(); // Sync RAM cache
    setBanks((prev) => prev.filter((b) => b.id !== targetBankId));
    const deletedBank = banks.find((b) => b.id === targetBankId);
    if (formData.bank === deletedBank?.name) {
      setFormData((prev) => ({ ...prev, bank: "" }));
    }
    setBankToDelete(null);

    // Sync deletion with Firebase in background
    if (activeMode === "live") {
      syncWithFirebase().catch(logger.error);
    }
  };

  const handleDeleteBank = (e: React.MouseEvent, bankId: string | number) => {
    e.preventDefault();
    e.stopPropagation();
    setBankToDelete(bankId);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    safeClose(async () => {
      try {
        const activeMode = getDataMode();
        const targetDb = getDbForMode(activeMode);
        const user = auth.currentUser;
        const dataToSave = {
          ...formData,
          userId: activeMode === "demo" ? DEMO_USER_ID : (user?.uid || undefined),
          updatedAt: Date.now(),
          bank: formData.bank || "Неизвестный банк",
          startDate: formData.startDate || new Date(),
          amount: Number(formData.amount) || 0,
          rate: Number(formData.rate) || 0,
        } as Deposit;

        if (deposit?.id) {
          const snappedDeposit = applySavingsAccountSnapshot(deposit, dataToSave);
          await trackModeOperation(activeMode, targetDb.deposits.put({ ...snappedDeposit, id: deposit.id }));
        } else {
          const newId =
            typeof crypto !== "undefined" && crypto.randomUUID
              ? crypto.randomUUID()
              : Math.random().toString(36).substr(2, 9) + Date.now();
          await trackModeOperation(activeMode, targetDb.deposits.put({ ...dataToSave, id: newId }));
          localStorage.removeItem(getDepositDraftStorageKey(activeMode));
        }
        if (activeMode === "live") {
          syncWithFirebase().catch(logger.error);
        }
      } catch (err) {
        logger.error("Error saving deposit:", err);
        showToast("Ошибка при сохранении вклада", "error");
        throw err;
      }
    });
  };

  return (
    <Dialog
      as="div"
      className="fixed inset-0 z-[110] pointer-events-none"
      open={true}
      onClose={() => safeClose()}
      static
      __demoMode
    >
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
            exit={{
              opacity: 0,
              y: 16,
              transition: { duration: 0.16, ease: "easeInOut" },
            }}
            transition={{
              type: "spring",
              damping: 36,
              stiffness: 420,
              mass: 0.8,
            }}
            style={keyboardPanelStyle}
            className="bg-white dark:bg-slate-950 rounded-t-[32px] sm:rounded-[32px] shadow-2xl overflow-hidden border border-slate-200 dark:border-slate-800/50 flex flex-col h-auto max-h-[90dvh] sm:max-h-[90vh] w-full max-w-xl pointer-events-auto"
          >
            <div
              className={cn(
                "border-b border-slate-200 dark:border-slate-800 flex flex-col shrink-0 bg-white dark:bg-slate-950",
                isKeyboardOpen ? "px-5 py-3 gap-1" : "px-5 py-4 sm:px-7 sm:py-5 gap-3"
              )}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={cn(
                      "rounded-xl bg-deposit-100 dark:bg-deposit-500/15 flex items-center justify-center text-deposit-600 dark:text-deposit-400 shrink-0",
                      isKeyboardOpen ? "w-8 h-8 rounded-lg" : "w-10 h-10 sm:w-11 sm:h-11"
                    )}
                  >
                    <Landmark className={cn("stroke-[2px]", isKeyboardOpen ? "w-4 h-4" : "w-5 h-5 sm:w-6 sm:h-6")} />
                  </div>
                  <div className="flex flex-col justify-center min-w-0">
                    <Dialog.Title
                      as="h3"
                      className="text-lg sm:text-xl font-bold tracking-tight text-slate-950 dark:text-white leading-tight truncate"
                    >
                      {deposit ? "Редактировать вклад" : "Новый вклад"}
                    </Dialog.Title>
                    {!isKeyboardOpen && (
                      <p className="text-slate-500 dark:text-slate-400 text-[11px] sm:text-xs font-medium leading-tight mt-0.5 truncate">
                        Параметры вклада и расчёта налога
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

            <form
              onSubmit={handleSubmit}
              className="flex flex-col shrink min-h-0 relative"
            >
              <div ref={modalBodyRef} className="shrink min-h-0 overflow-y-auto overscroll-contain [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] relative">
                <div className="px-5 py-4 sm:px-7 sm:py-6 flex flex-col gap-4 sm:gap-5 flex-shrink-0">
              <div
                className={cn(
                  "grid transition-[grid-template-rows,opacity,margin] duration-300 ease-out",
                  hasDraft
                    ? "grid-rows-[1fr] opacity-100 pointer-events-auto"
                    : "grid-rows-[0fr] opacity-0 -mt-4 sm:-mt-5 pointer-events-none"
                )}
              >
                <div className="overflow-hidden">
                  <div className="bg-slate-100/70 dark:bg-slate-900/60 backdrop-blur-xl border border-slate-200/60 dark:border-white/[0.06] rounded-2xl p-3 lg:p-2 lg:pl-3 lg:pr-2 flex flex-col lg:flex-row lg:items-center justify-between gap-3 lg:gap-2.5 shadow-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-deposit-500/10 text-deposit-600 dark:text-deposit-400 flex items-center justify-center shrink-0">
                        <RotateCcw className="w-3.5 h-3.5 stroke-[2.2px]" />
                      </div>
                      <div className="flex flex-col min-w-0">
                        <span className="font-bold text-sm lg:text-xs text-slate-900 dark:text-white leading-tight whitespace-nowrap">
                          Незавершенный черновик
                        </span>
                        <span className="text-xs lg:text-[10px] text-slate-500 dark:text-slate-400 font-medium leading-tight mt-0.5 whitespace-nowrap">
                          Продолжить заполнение?
                        </span>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 lg:flex lg:items-center gap-2 lg:gap-1.5 w-full lg:w-auto shrink-0 pt-0.5 lg:pt-0">
                      <button
                        type="button"
                        onClick={handleDiscardDraft}
                        className="h-8.5 lg:h-8 px-3 lg:px-2.5 rounded-xl bg-slate-200/50 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-slate-500 hover:text-rose-500 dark:text-slate-400 dark:hover:text-rose-400 font-bold lg:font-semibold text-[11px] lg:text-[10px] uppercase tracking-wider leading-none active:scale-95 transition-all flex items-center justify-center text-center cursor-pointer select-none"
                      >
                        <span className="leading-none">Сбросить</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleRestoreDraft}
                        className="h-8.5 lg:h-8 px-3.5 lg:px-3 rounded-xl bg-deposit-500/15 hover:bg-deposit-500/25 dark:bg-deposit-500/20 dark:hover:bg-deposit-500/30 text-deposit-700 dark:text-deposit-300 border border-deposit-500/25 font-bold text-[11px] lg:text-[10px] uppercase tracking-wider leading-none active:scale-95 transition-all flex items-center justify-center gap-1.5 shadow-2xs whitespace-nowrap cursor-pointer select-none"
                      >
                        <Check className="w-3.5 h-3.5 lg:w-3 lg:h-3 stroke-[2.5px] shrink-0" />
                        <span className="leading-none">Продолжить</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>



              <div className="flex flex-wrap gap-2 w-full">
                <ToggleChip
                  label="Накопительный"
                  icon={<Coins className="w-3 h-3 stroke-[1.5px]" />}
                  checked={
                    formData.formula === "daily_balance" ||
                    formData.formula === "min_balance"
                  }
                  onChange={(val) => {
                    if (val) {
                      setFormData((prev) => ({
                        ...prev,
                        formula: "daily_balance",
                      }));
                    } else {
                      setFormData((prev) => ({
                        ...prev,
                        formula: "simple_months",
                      }));
                    }
                  }}
                />
                <ToggleChip
                  label="Разбивать доход"
                  icon={<Calendar className="w-3 h-3 stroke-[1.5px]" />}
                  checked={!!formData.splitIncome}
                  onChange={(val) =>
                    setFormData({ ...formData, splitIncome: val })
                  }
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                <DepositFormBankPicker
                  formData={formData}
                  setFormData={setFormData}
                  query={query}
                  setQuery={setQuery}
                  bankInputMode={bankInputMode}
                  setBankInputMode={setBankInputMode}
                  bankInputRef={bankInputRef}
                  filteredBanks={filteredBanks}
                  setNewBank={setNewBank}
                  setShowBankEditor={setShowBankEditor}
                  handleEditBank={handleEditBank}
                  handleDeleteBank={handleDeleteBank}
                />

                <Listbox
                  value={formData.currency || "RUB"}
                  onChange={(val) =>
                    setFormData((prev) => ({ ...prev, currency: val }))
                  }
                >
                {({ open }) => (
                <div className={cn("space-y-1.5 relative", open ? "z-[60]" : "z-30")}>
                  <label className="h-5 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest flex items-center gap-2">
                    <Wallet className="w-3.5 h-3.5 text-deposit-500 stroke-[1.5px]" />{" "}
                    Сумма
                  </label>
                  <div className="relative">
                    <input
                      required
                      type="text"
                      inputMode="decimal"
                      value={amountStr}
                      onChange={(e) => {
                        const res = sanitizeDecimalInput(e.target.value);
                        if (res) {
                          setAmountStr(res.display);
                          setFormData((prev) => ({
                            ...prev,
                            amount: res.value ?? 0,
                          }));
                        }
                      }}
                      className={cn("apple-input w-full tabular-nums text-sm", Boolean(amountStr) ? "pr-24" : "pr-16")}
                      placeholder="0.00"
                    />
                    <div className="absolute inset-y-1 right-1 flex items-center gap-1">
                      {Boolean(amountStr) && (
                        <ClearButton
                          onClick={() => {
                            setAmountStr("");
                            setFormData((prev) => ({ ...prev, amount: 0 }));
                          }}
                          title="Очистить сумму"
                        />
                      )}
                      <div className="relative h-full text-slate-950 dark:text-white">
                            <Listbox.Button className="relative min-w-[54px] h-full flex items-center justify-center gap-1 px-2 rounded-xl bg-slate-100/50 dark:bg-slate-800/80 border border-slate-200/50 dark:border-white/5 hover:bg-slate-200/50 dark:hover:bg-slate-700/50 backdrop-blur-sm cursor-pointer transition-all focus:outline-none">
                              <span className="font-bold text-xs sm:text-sm text-slate-700 dark:text-slate-300 flex items-center justify-center w-4 text-center">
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
                            <Transition
                              as={Fragment}
                              leave="transition ease-in duration-100"
                              leaveFrom="opacity-100"
                              leaveTo="opacity-0"
                            >
                              <Listbox.Options className="absolute right-0 mt-2 w-28 max-h-60 overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-2xl p-1.5 flex flex-col gap-0.5 text-sm shadow-2xl z-[110] border border-slate-200/60 dark:border-white/[0.08] focus:outline-none">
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
                                        "flex items-center gap-2.5 py-2.5 px-3 rounded-xl font-bold transition-all duration-200 cursor-pointer",
                                        active || selected
                                          ? "bg-deposit-50 dark:bg-deposit-500/20 text-deposit-600 dark:text-deposit-400"
                                          : "text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50",
                                      )
                                    }
                                  >
                                    {({ selected }) => (
                                      <>
                                        <span
                                          className={cn(
                                            "w-4 text-center shrink-0",
                                            selected
                                              ? "text-deposit-500"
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
                            </Transition>
                          </div>
                    </div>
                  </div>
                </div>
                )}
                </Listbox>
              </div>

              <div
                className={cn(
                  "grid",
                  isForeignCurrency
                    ? "grid-rows-[1fr] opacity-100 pointer-events-auto"
                    : "grid-rows-[0fr] opacity-0 -mt-4 sm:-mt-5 pointer-events-none"
                )}
              >
                <div className="overflow-hidden">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5 py-0.5">
                    <div className="space-y-1.5">
                      <label className="h-5 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest flex items-center gap-2">
                        <TrendingUp className="w-3.5 h-3.5 text-deposit-500 stroke-[1.5px] shrink-0" />{" "}
                        Курс ЦБ на дату открытия (₽)
                      </label>
                      <div className="relative">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={exchangeRateOnOpenStr}
                          onChange={(e) => {
                            const res = sanitizeDecimalInput(e.target.value);
                            if (res) {
                              setExchangeRateOnOpenStr(res.display);
                              setFormData((prev) => ({
                                ...prev,
                                exchangeRateOnOpen: res.value ?? undefined,
                              }));
                            }
                          }}
                          className={cn(
                            "apple-input w-full tabular-nums font-sans text-sm",
                            Boolean(exchangeRateOnOpenStr) && "pr-9"
                          )}
                          placeholder={
                            currentCbrRate > 0
                              ? currentCbrRate.toFixed(2)
                              : "95.50"
                          }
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
                      <p className="text-[10px] text-slate-500 px-1 truncate">
                        {formData.exchangeRateOnOpen
                          ? `Курс зафиксирован (${Number(formData.exchangeRateOnOpen).toFixed(2)} ₽/${formData.currency || "USD"})`
                          : "Зафиксируйте курс на дату открытия"}
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <label className="h-5 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 truncate">
                          <Coins className="w-3.5 h-3.5 text-deposit-500 stroke-[1.5px] shrink-0" />{" "}
                          Эквивалент в рублях
                        </span>
                        {rubEquivalent > 0 && (
                          <span className="text-[9px] font-bold text-deposit-600 dark:text-deposit-400 uppercase tracking-wider bg-deposit-500/10 dark:bg-deposit-500/20 px-2 py-0.5 rounded-md shrink-0 whitespace-nowrap">
                            {formData.exchangeRateOnOpen ? "Фикс" : "ЦБ"}
                          </span>
                        )}
                      </label>
                      <div className="apple-input w-full tabular-nums font-sans text-sm flex items-center justify-between select-none bg-slate-100/50 dark:bg-slate-800/30">
                        <span
                          className={cn(
                            "font-bold text-sm",
                            rubEquivalent > 0
                              ? "text-slate-900 dark:text-white"
                              : "text-slate-400 dark:text-slate-500"
                          )}
                        >
                          {rubEquivalent > 0
                            ? formatCurrency(rubEquivalent)
                            : "0.00 ₽"}
                        </span>
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                          RUB
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-500 px-1 truncate">
                        {rubEquivalent > 0
                          ? formData.exchangeRateOnOpen
                            ? `По курсу фиксации ${Number(formData.exchangeRateOnOpen).toFixed(2)} ₽`
                            : currentCbrRate > 0
                              ? `По курсу ЦБ ${currentCbrRate.toFixed(2)} ₽ за 1 ${formData.currency || "USD"}`
                              : "Расчётная сумма в рублях"
                          : "Укажите сумму для расчёта"}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {showBankEditor && (
                <div className="p-5 sm:p-6 lg:p-8 bg-white/60 dark:bg-slate-900/60 backdrop-blur-xl rounded-[2rem] border border-slate-200/60 dark:border-white/[0.08] animate-in slide-in-from-top-2 duration-300 shadow-sm relative">
                  <div className="relative flex items-center justify-between mb-6">
                    <h4 className="text-[11px] sm:text-xs font-black text-slate-900 dark:text-white uppercase tracking-widest flex items-center gap-2">
                      <div className="w-6 h-6 rounded-full bg-deposit-500/10 dark:bg-deposit-500/20 flex items-center justify-center text-deposit-600 dark:text-deposit-400">
                        <Settings className="w-3.5 h-3.5 stroke-[2.5px]" />
                      </div>
                      Настройка банка
                    </h4>
                    <button
                      type="button"
                      onClick={() => setShowBankEditor(false)}
                      aria-label="Закрыть настройку банка"
                      className="relative text-slate-400 hover:text-rose-500 dark:hover:text-rose-400 transition-colors cursor-pointer p-2 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-full after:content-[''] after:absolute after:-inset-1.5"
                    >
                      <X size={18} strokeWidth={2.5} />
                    </button>
                  </div>
                  <div className="relative flex flex-col gap-4 sm:gap-5">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="space-y-1.5 sm:col-span-2">
                        <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">
                          Название банка
                        </label>
                        <div className="relative">
                          <input
                            type="text"
                            value={newBank.name}
                            onChange={(e) =>
                              setNewBank({ ...newBank, name: e.target.value })
                            }
                            placeholder="Напр. Тинькофф, Сбербанк..."
                            className={cn(
                              "apple-input w-full shadow-inner bg-white/50 dark:bg-slate-950/50",
                              Boolean(newBank.name) && "pr-9"
                            )}
                          />
                          {Boolean(newBank.name) && (
                            <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
                              <ClearButton
                                onClick={() =>
                                  setNewBank({ ...newBank, name: "" })
                                }
                                title="Очистить название банка"
                              />
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex items-end">
                        <button
                          type="button"
                          onClick={handleSaveNewBank}
                          disabled={!newBank.name}
                          className="apple-button w-full h-[46px] flex items-center justify-center bg-deposit-500 hover:bg-deposit-600 border border-deposit-400/50 dark:border-deposit-500/30 text-white shadow-[0_4px_16px_rgba(20,184,166,0.3)] hover:shadow-[0_4px_20px_rgba(20,184,166,0.4)] disabled:opacity-50 disabled:cursor-not-allowed text-sm font-bold uppercase tracking-wide active:scale-95 transition-all"
                        >
                          Сохранить
                        </button>
                      </div>
                    </div>
                    <div className="w-full">
                      <BankIconEditor
                        bank={newBank}
                        onChange={(updates) =>
                          setNewBank((prev) => ({ ...prev, ...updates }))
                        }
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">

                <DepositFormDateFields
                  formData={formData}
                  setFormData={setFormData}
                  durationStr={durationStr}
                  setDurationStr={setDurationStr}
                  duration={duration}
                  setDuration={setDuration}
                />

                <div className="space-y-1.5">
                  <label className="h-5 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest flex items-center gap-2">
                    <Percent className="w-3.5 h-3.5 text-deposit-500 stroke-[1.5px]" />{" "}
                    Ставка (%)
                  </label>
                  <div className="flex items-center h-[46px] rounded-ui border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 focus-within:ring-4 focus-within:ring-primary-500/10 focus-within:border-primary-500 dark:focus-within:border-primary-500 transition-all overflow-hidden">
                    <StepperButton
                      type="minus"
                      onClick={() => handleStepRate(-0.1)}
                      disabled={!rateStr || Number(rateStr.replace(",", ".")) <= 0}
                      title="Уменьшить ставку на 0.1%"
                    />
                    <div className="w-px self-stretch bg-slate-200 dark:bg-slate-700/50" />
                    <div className="relative flex-1 h-full flex items-center">
                      <input
                        required
                        type="text"
                        inputMode="decimal"
                        value={rateStr}
                        onChange={(e) => {
                          const res = sanitizeDecimalInput(e.target.value);
                          if (res) {
                            setRateStr(res.display);
                            setFormData((prev) => ({ ...prev, rate: res.value ?? 0 }));
                          }
                        }}
                        className={cn(
                          "w-full h-full bg-transparent border-0 outline-none text-center tabular-nums text-sm font-medium text-slate-950 dark:text-white py-0 focus:ring-0",
                          Boolean(rateStr) && "pr-8"
                        )}
                        placeholder="0.00"
                      />
                      {Boolean(rateStr) && (
                        <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
                          <ClearButton onClick={handleClearRate} title="Очистить ставку" />
                        </div>
                      )}
                    </div>
                    <div className="w-px self-stretch bg-slate-200 dark:bg-slate-700/50" />
                    <StepperButton
                      type="plus"
                      onClick={() => handleStepRate(0.1)}
                      title="Увеличить ставку на 0.1%"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                <DepositFormFormulaSelect
                  formData={formData}
                  setFormData={setFormData}
                />

                <div className="space-y-1.5">
                  <label className="h-5 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest flex items-center gap-2">
                    <Info className="w-3.5 h-3.5 text-deposit-500 stroke-[1.5px]" />{" "}
                    Примечание
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={formData.sourceNote ?? ""}
                      onChange={(e) =>
                        setFormData({ ...formData, sourceNote: e.target.value })
                      }
                      className={cn("apple-input w-full", Boolean(formData.sourceNote) && "pr-9")}
                      placeholder="На отпуск, Резерв..."
                    />
                    {Boolean(formData.sourceNote) && (
                      <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
                        <ClearButton
                          onClick={() => setFormData({ ...formData, sourceNote: "" })}
                          title="Очистить примечание"
                        />
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                <div className="space-y-1.5">
                  <label className="h-5 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest flex items-center gap-2">
                    <HandCoins className="w-3.5 h-3.5 text-deposit-500 stroke-[1.5px]" />{" "}
                    Факт. доход (₽)
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={factIncomeStr}
                      onChange={(e) => {
                        const res = sanitizeDecimalInput(e.target.value);
                        if (res) {
                          setFactIncomeStr(res.display);
                          setFormData((prev) => ({
                            ...prev,
                            factIncome: res.value ?? undefined,
                          }));
                        }
                      }}
                      className={cn("apple-input w-full tabular-nums text-sm", Boolean(factIncomeStr) && "pr-9")}
                      placeholder="0.00"
                    />
                    {Boolean(factIncomeStr) && (
                      <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
                        <ClearButton
                          onClick={() => {
                            setFactIncomeStr("");
                            setFormData((prev) => ({
                              ...prev,
                              factIncome: undefined,
                            }));
                          }}
                          title="Очистить фактический доход"
                        />
                      </div>
                    )}
                  </div>
                  {showWithheldTaxField && (
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 px-1 leading-snug">
                      Указывайте сумму до удержания НДФЛ банком
                    </p>
                  )}
                </div>

                {showWithheldTaxField && (
                  <div className="space-y-1.5">
                    <div className="min-h-5 flex items-center justify-between gap-2">
                      <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest flex items-center gap-2 min-w-0">
                        <ReceiptRussianRuble className="w-3.5 h-3.5 text-rose-500 stroke-[1.5px] shrink-0" />{" "}
                        <span className="truncate">
                          Удержано банком (~₽){!isMultiYearWithholding ? ` · ${selectedWithheldYear}` : ""}
                        </span>
                      </label>
                      {isMultiYearWithholding && (
                        <div className="flex items-center gap-1 shrink-0 bg-slate-100 dark:bg-slate-800/80 p-0.5 rounded-lg">
                          {withholdingYears.map((yr) => (
                            <button
                              key={yr}
                              type="button"
                              onClick={() => setSelectedWithheldYear(yr)}
                              className={cn(
                                "px-2 py-0.5 text-[10px] font-bold rounded-md tabular-nums transition-colors cursor-pointer",
                                selectedWithheldYear === yr
                                  ? "bg-white dark:bg-slate-900 text-deposit-600 dark:text-deposit-400 shadow-sm"
                                  : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                              )}
                            >
                              {yr}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={withheldTaxStr}
                        onChange={(e) => {
                          const res = sanitizeDecimalInput(e.target.value);
                          if (res) {
                            setWithheldTaxStr(res.display);
                            const nextVal = res.value !== null ? Math.max(0, res.value) : undefined;
                            setFormData((prev) => {
                              if (isMultiYearWithholding) {
                                const nextMap = { ...(prev.withheldTaxByYear || {}) };
                                if (nextVal === undefined) {
                                  delete nextMap[selectedWithheldYear];
                                } else {
                                  nextMap[selectedWithheldYear] = nextVal;
                                }
                                return {
                                  ...prev,
                                  withheldTax: undefined,
                                  withheldTaxByYear: Object.keys(nextMap).length > 0 ? nextMap : undefined,
                                };
                              }
                              return {
                                ...prev,
                                withheldTax: nextVal,
                                withheldTaxByYear: undefined,
                              };
                            });
                          }
                        }}
                        className={cn("apple-input w-full tabular-nums text-sm", Boolean(withheldTaxStr) && "pr-9")}
                        placeholder={withholdingPlaceholder}
                      />
                      {Boolean(withheldTaxStr) && (
                        <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
                          <ClearButton
                            onClick={() => {
                              setWithheldTaxStr("");
                              setFormData((prev) => {
                                if (isMultiYearWithholding) {
                                  const nextMap = { ...(prev.withheldTaxByYear || {}) };
                                  delete nextMap[selectedWithheldYear];
                                  return {
                                    ...prev,
                                    withheldTax: undefined,
                                    withheldTaxByYear: Object.keys(nextMap).length > 0 ? nextMap : undefined,
                                  };
                                }
                                return {
                                  ...prev,
                                  withheldTax: undefined,
                                  withheldTaxByYear: undefined,
                                };
                              });
                            }}
                            title="Очистить удержанный налог"
                          />
                        </div>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 px-1 leading-snug">
                      {withholdingHint}
                    </p>
                  </div>
                )}

                <div className="space-y-1.5 md:col-span-2">
                  <label className="h-5 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest flex items-center gap-2">
                    <Info className="w-3.5 h-3.5 text-deposit-500 stroke-[1.5px]" />{" "}
                    Комментарий
                  </label>
                  <textarea
                    value={formData.comment ?? ""}
                    onChange={(e) =>
                      setFormData({ ...formData, comment: e.target.value })
                    }
                    className="apple-input w-full min-h-[80px] max-h-[160px] resize-none overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
                    placeholder="Дополнительные детали..."
                  />
                </div>
              </div>
            </div>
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
                  "flex-1 sm:flex-none sm:w-auto sm:py-2 sm:px-5 text-sm sm:text-xs font-bold text-slate-600 dark:text-slate-300 sm:text-slate-500 sm:dark:text-slate-400 bg-white/50 dark:bg-slate-800/80 sm:bg-transparent sm:dark:bg-transparent hover:bg-white dark:hover:bg-slate-700 sm:hover:bg-slate-200/50 sm:dark:hover:bg-slate-800 rounded-xl transition-all active:scale-95 border border-slate-200 dark:border-slate-700/50 sm:border-transparent sm:dark:border-transparent shadow-sm sm:shadow-none uppercase tracking-wide",
                  isKeyboardOpen ? "py-2.5" : "py-3.5"
                )}
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={
                  isSubmitting ||
                  !formData.bank ||
                  (!(deposit && (formData.formula === "daily_balance" || formData.formula === "min_balance") && amountStr.trim() !== "" && typeof formData.amount === "number" && formData.amount >= 0) &&
                    !formData.amount) ||
                  !formData.rate ||
                  !formData.startDate
                }
                className={cn(
                  "flex-1 sm:flex-none sm:w-auto sm:py-2 sm:px-6 flex items-center justify-center gap-2 text-sm sm:text-xs font-bold text-white bg-deposit-500 hover:bg-deposit-600 sm:hover:scale-[1.02] rounded-xl transition-all shadow-[0_4px_16px_rgba(20,184,166,0.3)] hover:shadow-[0_4px_20px_rgba(20,184,166,0.4)] active:scale-95 uppercase tracking-wide disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:shadow-none disabled:active:scale-100 disabled:hover:scale-100",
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

      {/* Delete Bank Confirmation Modal */}
      <AnimatePresence>
        {bankToDelete && (
          <Dialog
            as="div"
            className="relative z-[150]"
            open={true}
            onClose={() => setBankToDelete(null)}
            initialFocus={cancelDeleteBankRef}
            static
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-y-0 right-0 left-0 md:left-68 bg-slate-950/40 dark:bg-slate-950/75"
              aria-hidden="true"
            />
            <div className="fixed inset-y-0 right-0 left-0 md:left-68 flex items-end sm:items-center justify-center p-0 sm:p-4 pointer-events-none">
              <Dialog.Panel as={Fragment}>
                <motion.div
                  initial={{ opacity: 0, y: 48, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{
                    opacity: 0,
                    y: 32,
                    scale: 0.98,
                    transition: { duration: 0.18, ease: "easeInOut" },
                  }}
                  transition={{
                    type: "spring",
                    damping: 32,
                    stiffness: 380,
                    mass: 0.8,
                  }}
                  className="bg-white dark:bg-slate-950 w-full max-w-sm rounded-t-[32px] sm:rounded-[32px] shadow-2xl border border-slate-200 dark:border-slate-800/50 flex flex-col pointer-events-auto px-6 pt-6 pb-[calc(env(safe-area-inset-bottom,0px)+24px)] sm:p-8 transform-gpu will-change-[transform,opacity]"
                >
                  <div className="w-12 h-12 rounded-2xl bg-rose-500/10 flex items-center justify-center mb-6 self-center">
                    <Trash2 className="w-6 h-6 text-rose-500 stroke-[1.5px]" />
                  </div>
                  <h3 className="text-xl font-bold text-slate-950 dark:text-white mb-2 tracking-tight text-center">
                    Удалить банк?
                  </h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mb-8 leading-relaxed text-center">
                    Вы уверены, что хотите удалить этот банк? Это действие
                    нельзя отменить.
                  </p>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    <button
                      type="button"
                      ref={cancelDeleteBankRef}
                      onClick={() => setBankToDelete(null)}
                      className="flex-1 px-4 py-3 rounded-2xl bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold transition-[color,background-color,border-color,box-shadow,transform] duration-200 border border-slate-200/60 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 hover:border-slate-300 dark:hover:border-slate-600 active:scale-95 shadow-sm text-sm uppercase tracking-wide flex items-center justify-center"
                    >
                      Отмена
                    </button>
                    <button
                      type="button"
                      onClick={confirmDeleteBank}
                      className="flex-1 px-4 py-3 rounded-2xl bg-rose-500 hover:bg-rose-600 active:scale-95 text-white font-bold transition-[color,background-color,border-color,box-shadow,transform] duration-200 shadow-[0_4px_16px_rgba(244,63,94,0.3)] hover:shadow-[0_4px_20px_rgba(244,63,94,0.4)] flex items-center justify-center text-sm uppercase tracking-wide"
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
    </Dialog>
  );
}

function ToggleChip({
  label,
  checked,
  onChange,
  icon,
}: {
  label: string;
  checked: boolean;
  onChange: (val: boolean) => void;
  icon?: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      aria-pressed={checked}
      className={cn(
        "relative flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border transition-all duration-200 select-none cursor-pointer text-[9px] font-bold uppercase tracking-wider min-w-0 after:content-[''] after:absolute after:-inset-y-2 after:-inset-x-0.5",
        checked
          ? "border-deposit-500/30 bg-deposit-500/10 dark:bg-deposit-500/15 text-deposit-700 dark:text-deposit-300 active:scale-95 shadow-[0_2px_12px_rgba(20,184,166,0.15)]"
          : "border-slate-200/60 dark:border-white/[0.08] bg-white/40 dark:bg-slate-900/60 backdrop-blur-md text-slate-500 dark:text-slate-400 hover:bg-white/80 dark:hover:bg-white/5 active:scale-95 shadow-sm",
      )}
    >
      {icon && (
        <div
          className={cn(
            "w-3 h-3 flex items-center justify-center transition-transform shrink-0",
            checked ? "scale-110 text-deposit-500" : "",
          )}
        >
          {icon}
        </div>
      )}
      <span className="truncate leading-none mt-[1px]">{label}</span>
    </button>
  );
}

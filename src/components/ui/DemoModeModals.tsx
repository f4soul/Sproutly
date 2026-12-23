import React, { Fragment, useRef } from 'react';
import { Dialog } from '@headlessui/react';
import { AnimatePresence, motion } from 'motion/react';
import { FlaskConical, RotateCcw, Loader2, ShieldCheck } from 'lucide-react';
import { useDataMode } from '../../context/DataModeContext';

interface EnterDemoConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export const EnterDemoConfirmModal: React.FC<EnterDemoConfirmModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
}) => {
  const cancelRef = useRef<HTMLButtonElement>(null);

  return (
    <AnimatePresence>
      {isOpen && (
        <Dialog
          as="div"
          className="relative z-[9999]"
          open={true}
          onClose={onClose}
          initialFocus={cancelRef}
          static
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 md:left-68 bg-slate-900/20 dark:bg-slate-950/80 backdrop-blur-sm"
            aria-hidden="true"
          />
          <div className="fixed inset-0 md:left-68 flex items-end sm:items-center justify-center p-0 sm:p-4 pointer-events-none">
            <Dialog.Panel as={Fragment}>
              <motion.div
                initial={{ opacity: 0, y: 48, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 32, scale: 0.98, transition: { duration: 0.18, ease: 'easeInOut' } }}
                transition={{ type: 'spring', stiffness: 380, damping: 32, mass: 0.8 }}
                className="bg-white/95 dark:bg-[#0B0F19]/95 backdrop-blur-3xl rounded-t-[2rem] sm:rounded-[2.5rem] shadow-2xl border border-slate-200/60 dark:border-white/[0.08] flex flex-col pointer-events-auto px-6 pt-6 pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] sm:p-8 max-w-sm w-full transform-gpu will-change-[transform,opacity]"
              >
                <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-center mb-5 self-center text-amber-600 dark:text-amber-400">
                  <FlaskConical className="w-6 h-6 stroke-[1.75px]" />
                </div>
                <Dialog.Title as="h3" className="text-xl font-bold text-slate-950 dark:text-white mb-2 tracking-tight text-center">
                  Открыть демо-режим?
                </Dialog.Title>
                <p className="text-sm text-slate-500 dark:text-slate-400 mb-4 leading-relaxed text-center">
                  Запустится отдельная песочница с примерами вкладов, активов и архива.
                </p>
                <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 mb-6 text-left">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-snug">
                    Ваши реальные данные, PIN, биометрия и облако останутся полностью нетронутыми.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                  <button
                    ref={cancelRef}
                    type="button"
                    onClick={onClose}
                    className="flex-1 px-4 py-3 rounded-2xl bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold transition-[color,background-color,border-color,box-shadow,transform] duration-200 border border-slate-200/60 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 active:scale-95 shadow-sm text-xs uppercase tracking-wider flex items-center justify-center cursor-pointer"
                  >
                    Отмена
                  </button>
                  <button
                    type="button"
                    onClick={onConfirm}
                    className="flex-1 px-4 py-3 rounded-2xl bg-amber-500 hover:bg-amber-600 active:scale-95 text-white font-bold transition-[color,background-color,border-color,box-shadow,transform] duration-200 shadow-[0_4px_16px_rgba(245,158,11,0.3)] hover:shadow-[0_4px_20px_rgba(245,158,11,0.4)] flex items-center justify-center text-xs uppercase tracking-wider cursor-pointer"
                  >
                    Открыть демо
                  </button>
                </div>
              </motion.div>
            </Dialog.Panel>
          </div>
        </Dialog>
      )}
    </AnimatePresence>
  );
};

interface ResetDemoConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export const ResetDemoConfirmModal: React.FC<ResetDemoConfirmModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
}) => {
  const cancelRef = useRef<HTMLButtonElement>(null);

  return (
    <AnimatePresence>
      {isOpen && (
        <Dialog
          as="div"
          className="relative z-[9999]"
          open={true}
          onClose={onClose}
          initialFocus={cancelRef}
          static
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 md:left-68 bg-slate-900/20 dark:bg-slate-950/80 backdrop-blur-sm"
            aria-hidden="true"
          />
          <div className="fixed inset-0 md:left-68 flex items-end sm:items-center justify-center p-0 sm:p-4 pointer-events-none">
            <Dialog.Panel as={Fragment}>
              <motion.div
                initial={{ opacity: 0, y: 48, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 32, scale: 0.98, transition: { duration: 0.18, ease: 'easeInOut' } }}
                transition={{ type: 'spring', stiffness: 380, damping: 32, mass: 0.8 }}
                className="bg-white/95 dark:bg-[#0B0F19]/95 backdrop-blur-3xl rounded-t-[2rem] sm:rounded-[2.5rem] shadow-2xl border border-slate-200/60 dark:border-white/[0.08] flex flex-col pointer-events-auto px-6 pt-6 pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] sm:p-8 max-w-sm w-full transform-gpu will-change-[transform,opacity]"
              >
                <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-center mb-5 self-center text-amber-600 dark:text-amber-400">
                  <RotateCcw className="w-6 h-6 stroke-[1.75px]" />
                </div>
                <Dialog.Title as="h3" className="text-xl font-bold text-slate-950 dark:text-white mb-2 tracking-tight text-center">
                  Сбросить песочницу?
                </Dialog.Title>
                <p className="text-sm text-slate-500 dark:text-slate-400 mb-6 leading-relaxed text-center">
                  Все изменения внутри демо-режима будут удалены, и восстановится исходный набор тестовых данных.
                </p>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                  <button
                    ref={cancelRef}
                    type="button"
                    onClick={onClose}
                    className="flex-1 px-4 py-3 rounded-2xl bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold transition-[color,background-color,border-color,box-shadow,transform] duration-200 border border-slate-200/60 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 active:scale-95 shadow-sm text-xs uppercase tracking-wider flex items-center justify-center cursor-pointer"
                  >
                    Отмена
                  </button>
                  <button
                    type="button"
                    onClick={onConfirm}
                    className="flex-1 px-4 py-3 rounded-2xl bg-amber-500 hover:bg-amber-600 active:scale-95 text-white font-bold transition-[color,background-color,border-color,box-shadow,transform] duration-200 shadow-[0_4px_16px_rgba(245,158,11,0.3)] hover:shadow-[0_4px_20px_rgba(245,158,11,0.4)] flex items-center justify-center text-xs uppercase tracking-wider cursor-pointer"
                  >
                    Сбросить
                  </button>
                </div>
              </motion.div>
            </Dialog.Panel>
          </div>
        </Dialog>
      )}
    </AnimatePresence>
  );
};

export const ModeSwitchOverlay: React.FC = () => {
  const { isSwitching, switchingAction } = useDataMode();

  const label =
    switchingAction === 'enter'
      ? 'Запуск демо-режима...'
      : switchingAction === 'reset'
        ? 'Сброс песочницы...'
        : 'Возврат к вашим данным...';

  return (
    <AnimatePresence>
      {isSwitching && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-[10000] bg-slate-50/85 dark:bg-[#020617]/85 backdrop-blur-xl flex flex-col items-center justify-center gap-3 p-6"
          role="status"
          aria-live="polite"
        >
          <div className="w-14 h-14 rounded-2xl bg-white/80 dark:bg-slate-900/80 border border-slate-200/60 dark:border-white/[0.08] shadow-sm flex items-center justify-center">
            <Loader2 className="w-7 h-7 text-amber-500 animate-spin" />
          </div>
          <p className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
            {label}
          </p>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

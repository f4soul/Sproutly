import React, { useState, useId, useEffect, useRef, Fragment } from 'react';
import { Dialog } from '@headlessui/react';
import { motion, AnimatePresence, Reorder, useDragControls } from 'motion/react';
import { X, Save, Plus, Trash2, GripVertical, Columns3 } from 'lucide-react';
import { IncomeColumnDef } from '../../types';
import { cn } from '../../lib/utils';
import { getPlural } from '../../lib/helpers';
import { useModalScrollLock } from '../../lib/useModalScrollLock';

function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { label: string; value: T }[];
  value: T;
  onChange: (val: T) => void;
}) {
  const id = useId();
  return (
    <div className="flex bg-slate-100/90 dark:bg-slate-950/80 p-1 rounded-xl border border-slate-200/70 dark:border-white/[0.08] w-full relative h-11">
      {options.map((opt) => {
        const isActive = value === opt.value;
        return (
          <button
            type="button"
            key={opt.value}
            onClick={(e) => {
              e.preventDefault();
              onChange(opt.value);
            }}
            className={cn(
              'relative flex-1 flex items-center justify-center text-[10px] font-bold uppercase tracking-wider px-2 rounded-lg transition-colors duration-200 z-20 outline-none leading-none text-center cursor-pointer whitespace-nowrap',
              isActive
                ? 'text-slate-950 dark:text-white'
                : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
            )}
          >
            <span className="relative z-20">{opt.label}</span>
            {isActive && (
              <motion.div
                layout="position"
                layoutId={`segmented-pill-${id}`}
                className="absolute inset-0 bg-white dark:bg-slate-800 rounded-lg shadow-sm border border-slate-200/60 dark:border-white/[0.08] z-10"
                transition={{ type: 'spring', stiffness: 450, damping: 32, mass: 0.8 }}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

interface SortableColumnProps {
  col: IncomeColumnDef;
  index: number;
  autoFocus?: boolean;
  onUpdate: (id: string, updates: Partial<IncomeColumnDef>) => void;
  onRemove: (id: string) => void;
}

function SortableColumn({ col, index, autoFocus, onUpdate, onRemove }: SortableColumnProps) {
  const controls = useDragControls();
  const inputId = useId();

  return (
    <Reorder.Item
      value={col}
      dragListener={false}
      dragControls={controls}
      layout="position"
      initial={autoFocus ? { opacity: 0, y: 8 } : false}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, transition: { duration: 0.1 } }}
      transition={{ duration: 0.16, ease: 'easeOut' }}
      whileDrag={{ scale: 1.01, boxShadow: '0 12px 28px rgba(0,0,0,0.18)', zIndex: 20 }}
      className="group relative bg-slate-50/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800/80 rounded-2xl p-2.5 sm:p-2 transition-colors hover:border-primary-500/30 w-full max-w-full"
    >
      {/* Mobile (<sm): clean 2-row card — Row 1: Grip + Name + Trash, Row 2: full-width Type segmented control.
          Desktop (sm+): flat single-row grid matching shared column headers */}
      <div className="flex flex-col sm:grid sm:grid-cols-[28px_1fr_210px_36px] gap-2 sm:gap-2.5 sm:items-center">
        {/* Top row on mobile (Grip + Name + Trash), flattened into grid cells on sm+ */}
        <div className="flex items-center gap-2 sm:contents">
          <div
            onPointerDown={(e) => {
              e.preventDefault();
              controls.start(e);
            }}
            style={{ touchAction: 'none' }}
            aria-label="Перетащить столбец"
            className="relative h-11 w-7 flex items-center justify-center text-slate-400 dark:text-slate-500 cursor-grab active:cursor-grabbing hover:text-slate-600 dark:hover:text-slate-300 shrink-0 select-none after:content-[''] after:absolute after:-inset-1.5"
          >
            <GripVertical className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>

          <div className="flex-1 min-w-0">
            <label htmlFor={inputId} className="sr-only">
              Название столбца {index + 1}
            </label>
            <input
              id={inputId}
              autoFocus={autoFocus}
              value={col.name}
              onChange={(e) => onUpdate(col.id, { name: e.target.value })}
              className="h-11 w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 text-xs font-semibold text-slate-950 dark:text-white outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/15 transition-colors"
              placeholder="Например, Надбавка"
            />
          </div>

          {/* Mobile Delete Button (aligned with Name row, not stuck to bottom) */}
          <button
            type="button"
            aria-label="Удалить столбец"
            onClick={() => onRemove(col.id)}
            className="sm:hidden relative h-11 w-9 text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 rounded-xl transition-colors active:scale-95 shrink-0 flex items-center justify-center cursor-pointer after:content-[''] after:absolute after:-inset-1"
          >
            <Trash2 className="w-4 h-4 stroke-[2px]" />
          </button>
        </div>

        {/* Calculation Type — full width on mobile, fixed 210px column on desktop */}
        <div className="w-full min-w-0">
          <SegmentedControl
            options={[
              { label: 'Сумма (₽)', value: 'rub' },
              { label: '% от оклада', value: 'percent_base' },
            ]}
            value={col.type as 'rub' | 'percent_base'}
            onChange={(val) => onUpdate(col.id, { type: val })}
          />
        </div>

        {/* Desktop Delete Button */}
        <button
          type="button"
          aria-label="Удалить столбец"
          onClick={() => onRemove(col.id)}
          className="hidden sm:flex relative h-11 w-9 text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 rounded-xl transition-colors active:scale-95 shrink-0 items-center justify-center cursor-pointer"
        >
          <Trash2 className="w-4 h-4 stroke-[2px]" />
        </button>
      </div>
    </Reorder.Item>
  );
}

interface IncomeColumnsDialogProps {
  isOpen: boolean;
  onClose: () => void;
  columns: IncomeColumnDef[];
  onSave: (columns: IncomeColumnDef[]) => void;
}

export function IncomeColumnsDialog({
  isOpen,
  onClose,
  columns: initialColumns,
  onSave,
}: IncomeColumnsDialogProps) {
  const [columns, setColumns] = useState<IncomeColumnDef[]>(initialColumns);
  const [lastAddedId, setLastAddedId] = useState<string | null>(null);
  const modalBodyRef = useRef<HTMLDivElement>(null);
  useModalScrollLock(isOpen, modalBodyRef);

  useEffect(() => {
    if (isOpen) {
      setColumns(initialColumns);
      setLastAddedId(null);
    }
  }, [isOpen, initialColumns]);

  // Smoothly scroll newly added column into view
  useEffect(() => {
    if (!lastAddedId || !modalBodyRef.current) return;
    const container = modalBodyRef.current;
    requestAnimationFrame(() => {
      container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
    });
  }, [lastAddedId, columns.length]);

  const handleAdd = () => {
    const newId = 'col_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    setColumns((prev) => [
      ...prev,
      {
        id: newId,
        name: '',
        type: 'rub',
        group: 'other',
      },
    ]);
    setLastAddedId(newId);
  };

  const handleRemove = (id: string) => {
    setColumns((prev) => prev.filter((c) => c.id !== id));
    if (lastAddedId === id) {
      setLastAddedId(null);
    }
  };

  const handleUpdate = (id: string, updates: Partial<IncomeColumnDef>) => {
    setColumns((prev) => prev.map((c) => (c.id === id ? { ...c, ...updates } : c)));
  };

  const handleSave = () => {
    const normalized = columns.map((col, idx) => ({
      ...col,
      name: col.name.trim() || `Столбец ${idx + 1}`,
    }));
    onSave(normalized);
    onClose();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <Dialog
          key="income-columns-editor-dialog"
          as="div"
          className="fixed inset-0 z-[100] pointer-events-none"
          open={true}
          onClose={onClose}
          static
          __demoMode
        >
          <motion.div
            key="income-columns-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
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
                className="w-full max-w-xl pointer-events-auto bg-white dark:bg-slate-950 rounded-t-[32px] sm:rounded-[32px] shadow-2xl overflow-hidden border border-slate-200 dark:border-slate-800/50 flex flex-col h-auto max-h-[90dvh] sm:max-h-[90vh] relative transform-gpu will-change-[transform,opacity]"
              >
                {/* Header — Assets reference anatomy */}
                <div className="px-5 py-4 sm:px-7 sm:py-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-white dark:bg-slate-950">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-primary-100 dark:bg-primary-500/15 flex items-center justify-center text-primary-600 dark:text-primary-400 shrink-0">
                      <Columns3 className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2px]" />
                    </div>
                    <div className="flex flex-col justify-center min-w-0">
                      <Dialog.Title
                        as="h3"
                        className="text-lg sm:text-xl font-bold tracking-tight text-slate-950 dark:text-white leading-tight truncate"
                      >
                        Столбцы таблицы
                      </Dialog.Title>
                      <p className="text-slate-500 dark:text-slate-400 text-[11px] sm:text-xs font-medium leading-tight mt-0.5 truncate">
                        {columns.length === 0
                          ? 'Пользовательские начисления'
                          : `${columns.length} ${getPlural(columns.length, 'столбец', 'столбца', 'столбцов')} в таблице`}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Закрыть"
                    onClick={onClose}
                    className="w-9 h-9 shrink-0 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-white/5 rounded-full transition-colors active:scale-90 cursor-pointer relative after:content-[''] after:absolute after:-inset-1.5"
                  >
                    <X className="w-5 h-5 text-slate-500" />
                  </button>
                </div>

                {/* Body — fixed stable viewport height, hidden scrollbar (zero width shift when overflow toggles),
                    and layoutScroll so Reorder.Item projections never drift when scrolled */}
                <motion.div
                  ref={modalBodyRef}
                  layoutScroll
                  className="h-[min(340px,48dvh)] sm:h-[316px] min-h-0 overflow-y-auto overscroll-contain [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] flex flex-col"
                >
                  <div className="px-5 sm:px-8 py-5 flex-1 flex flex-col">
                    {columns.length === 0 ? (
                      <div className="flex-1 flex flex-col items-center justify-center text-center px-4 bg-slate-50/80 dark:bg-slate-900/50 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
                        <div className="w-11 h-11 rounded-2xl bg-primary-100 dark:bg-primary-500/20 flex items-center justify-center text-primary-600 dark:text-primary-400 mb-3">
                          <Columns3 className="w-5 h-5 stroke-[2px]" />
                        </div>
                        <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
                          Нет добавленных столбцов
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs leading-relaxed">
                          Добавьте надбавки, компенсации или доплаты.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <div className="hidden sm:grid grid-cols-[28px_1fr_210px_36px] gap-2.5 px-2 text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
                          <span />
                          <span>Название</span>
                          <span>Тип расчёта</span>
                          <span />
                        </div>

                        <Reorder.Group
                          axis="y"
                          values={columns}
                          onReorder={setColumns}
                          className="space-y-2.5"
                        >
                          <AnimatePresence initial={false}>
                            {columns.map((col, idx) => (
                              <SortableColumn
                                key={col.id}
                                col={col}
                                index={idx}
                                autoFocus={col.id === lastAddedId}
                                onUpdate={handleUpdate}
                                onRemove={handleRemove}
                              />
                            ))}
                          </AnimatePresence>
                        </Reorder.Group>
                      </div>
                    )}
                  </div>
                </motion.div>

                {/* Pinned Footer — Assets reference anatomy ("+ Столбец" stays fixed under cursor/thumb) */}
                <div className="shrink-0 px-5 sm:px-6 pt-5 pb-[calc(env(safe-area-inset-bottom,0px)+20px)] sm:pb-6 border-t border-slate-200/50 dark:border-slate-800/50 bg-slate-50 dark:bg-slate-950 z-20 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 sm:gap-2">
                  <button
                    type="button"
                    onClick={handleAdd}
                    className="px-4 py-3 sm:py-2 rounded-xl border border-primary-500/30 dark:border-primary-400/30 bg-primary-500/10 hover:bg-primary-500/15 text-primary-600 dark:text-primary-400 flex items-center justify-center gap-1.5 text-sm sm:text-xs font-bold uppercase tracking-wide transition-colors active:scale-95 cursor-pointer shadow-sm"
                  >
                    <Plus className="w-4 h-4 stroke-[2.5px]" />
                    <span>Столбец</span>
                  </button>

                  <div className="flex gap-3 sm:gap-2">
                    <button
                      type="button"
                      onClick={onClose}
                      className="flex-1 sm:flex-none sm:w-auto py-3.5 sm:py-2 sm:px-5 text-sm sm:text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300 sm:text-slate-500 sm:dark:text-slate-400 bg-white/50 dark:bg-slate-800/80 sm:bg-transparent sm:dark:bg-transparent hover:bg-white dark:hover:bg-slate-700 sm:hover:bg-slate-200/50 sm:dark:hover:bg-slate-800 rounded-xl transition-colors active:scale-95 border border-slate-200 dark:border-slate-700/50 sm:border-transparent sm:dark:border-transparent shadow-sm sm:shadow-none cursor-pointer"
                    >
                      Отмена
                    </button>
                    <button
                      type="button"
                      onClick={handleSave}
                      className="flex-1 sm:flex-none sm:w-auto py-3.5 sm:py-2 sm:px-6 flex items-center justify-center gap-2 text-sm sm:text-xs font-bold uppercase tracking-wide text-white bg-primary-500 hover:bg-primary-600 sm:hover:scale-[1.02] rounded-xl transition-[background-color,box-shadow,transform] shadow-[0_4px_16px_rgba(37,99,235,0.3)] hover:shadow-[0_4px_20px_rgba(37,99,235,0.4)] active:scale-95 cursor-pointer"
                    >
                      <Save className="w-4 h-4 sm:w-5 sm:h-5 stroke-[1.5px]" />
                      Сохранить
                    </button>
                  </div>
                </div>
              </motion.div>
            </Dialog.Panel>
          </div>
        </Dialog>
      )}
    </AnimatePresence>
  );
}

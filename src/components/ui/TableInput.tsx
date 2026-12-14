import React, { useState } from 'react';
import { cn } from '../../lib/utils';
import { formatNumber } from '../../lib/taxCalculator';
import { parseNumericInput } from '../../lib/numberInput';

export const TableInput = ({
  value,
  onChange,
  className,
  hideDecimals = false,
  isInteger = false,
  allowNegative = false,
  id,
  ariaLabel
}: {
  value: number;
  onChange: (val: number) => void;
  className?: string;
  step?: string;
  isCurrency?: boolean;
  hideDecimals?: boolean;
  isInteger?: boolean;
  allowNegative?: boolean;
  id?: string;
  ariaLabel?: string;
}) => {
  const [focused, setFocused] = useState(false);
  const [localValue, setLocalValue] = useState('');

  const safeValue = Number.isFinite(value) ? value : 0;

  const displayValue = focused
    ? localValue
    : isInteger
      ? Math.round(safeValue).toString()
      : hideDecimals
        ? Math.round(safeValue).toLocaleString('ru-RU')
        : formatNumber(safeValue);

  const handleFocus = () => {
    setFocused(true);
    setLocalValue(safeValue === 0 ? '' : safeValue.toString().replace('.', ','));
  };

  const commitValue = () => {
    const parsed = parseNumericInput(localValue, { allowNegative });
    let num = parsed ?? 0;
    if (!Number.isFinite(num)) num = 0;
    if (!allowNegative && num < 0) num = 0;
    if (isInteger) num = Math.round(num);

    setFocused(false);
    if (num !== safeValue) {
      onChange(num);
    }
  };

  const handleBlur = () => {
    commitValue();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.currentTarget.blur();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setLocalValue(safeValue === 0 ? '' : safeValue.toString().replace('.', ','));
      setFocused(false);
      e.currentTarget.blur();
    }
  };

  return (
    <input
      id={id}
      aria-label={ariaLabel}
      type="text"
      inputMode="decimal"
      value={displayValue}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onChange={(e) => setLocalValue(e.target.value)}
      onKeyDown={handleKeyDown}
      className={cn(
        "w-full min-w-0 px-1.5 py-1 text-right tabular-nums text-xs md:text-sm bg-transparent border border-transparent hover:border-slate-300 dark:hover:border-slate-600 focus:border-primary-500 focus:ring-1 focus:ring-primary-500 rounded transition-colors outline-none",
        className
      )}
    />
  );
};

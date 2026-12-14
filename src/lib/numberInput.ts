export interface SanitizeDecimalOptions {
  allowNegative?: boolean;
}

export interface SanitizedDecimalResult {
  /** Normalized editable string (uses `.` as decimal separator, no spaces/symbols). */
  display: string;
  /** Parsed finite number, or `null` when empty / incomplete (e.g. `""`, `"."`, `"-"`). */
  value: number | null;
}

const CURRENCY_OR_UNIT_PATTERN =
  /(?:₽|\$|€|¥|%|usdt|rub|usd|eur|cny|руб\.?|р\.)/gi;

const SEPARATOR_NOISE_PATTERN = /[\s\u00A0\u202F\u2009\u2007\uFEFF'’_]+/g;

function areValidThousandsGroups(parts: string[]): boolean {
  if (parts.length < 2) return false;
  if (!/^\d{1,3}$/.test(parts[0])) return false;
  return parts.slice(1).every((part) => /^\d{3}$/.test(part));
}

/**
 * Sanitizes and parses user-typed or pasted numeric strings from Russian/international
 * banking apps, FNS LK, Excel/Sheets, etc.
 *
 * Examples:
 * - `"15 956,56"` -> `{ display: "15956.56", value: 15956.56 }`
 * - `"+15\u00A0956,56 ₽"` -> `{ display: "15956.56", value: 15956.56 }`
 * - `"15,956.56"` -> `{ display: "15956.56", value: 15956.56 }`
 * - `"15.956,56"` -> `{ display: "15956.56", value: 15956.56 }`
 * - `"1,234,567"` -> `{ display: "1234567", value: 1234567 }`
 * - `"12.3."` (invalid typing) -> `null`
 */
export function sanitizeDecimalInput(
  raw: string,
  options: SanitizeDecimalOptions = {},
): SanitizedDecimalResult | null {
  const { allowNegative = false } = options;

  // Strip spaces (including NBSP / thin spaces), apostrophes, underscores, currency & unit tokens
  let cleaned = raw
    .replace(CURRENCY_OR_UNIT_PATTERN, '')
    .replace(SEPARATOR_NOISE_PATTERN, '');

  // Normalize unicode minus / dashes to ASCII `-`, drop leading `+`
  cleaned = cleaned.replace(/[−–—]/g, '-');
  if (cleaned.startsWith('+')) {
    cleaned = cleaned.slice(1);
  }

  if (cleaned === '') {
    return { display: '', value: null };
  }

  let sign = '';
  if (cleaned.startsWith('-')) {
    if (!allowNegative) {
      return null;
    }
    sign = '-';
    cleaned = cleaned.slice(1);
  }

  // Reject any remaining unexpected characters (letters, extra signs, etc.)
  if (!/^[0-9.,]*$/.test(cleaned)) {
    return null;
  }

  if (cleaned === '') {
    return { display: sign, value: null };
  }

  const hasDot = cleaned.includes('.');
  const hasComma = cleaned.includes(',');
  let normalized = cleaned;

  if (hasDot && hasComma) {
    // Mixed separators: whichever appears last is the decimal separator
    const lastDot = cleaned.lastIndexOf('.');
    const lastComma = cleaned.lastIndexOf(',');
    if (lastDot > lastComma) {
      // e.g. "15,956.56" -> commas are thousands separators
      const withoutCommas = cleaned.replace(/,/g, '');
      if ((withoutCommas.match(/\./g) || []).length > 1) return null;
      normalized = withoutCommas;
    } else {
      // e.g. "15.956,56" -> dots are thousands separators, comma is decimal
      const withoutDots = cleaned.replace(/\./g, '');
      if ((withoutDots.match(/,/g) || []).length > 1) return null;
      normalized = withoutDots.replace(',', '.');
    }
  } else if (hasDot) {
    const dotParts = cleaned.split('.');
    if (dotParts.length > 2) {
      // Multiple dots: accept only valid thousands grouping like "1.234.567"
      if (areValidThousandsGroups(dotParts)) {
        normalized = dotParts.join('');
      } else {
        return null;
      }
    }
  } else if (hasComma) {
    const commaParts = cleaned.split(',');
    if (commaParts.length > 2) {
      // Multiple commas: accept only valid thousands grouping like "1,234,567"
      if (areValidThousandsGroups(commaParts)) {
        normalized = commaParts.join('');
      } else {
        return null;
      }
    } else {
      normalized = cleaned.replace(',', '.');
    }
  }

  const display = `${sign}${normalized}`;

  if (!/^-?[0-9]*\.?[0-9]*$/.test(display)) {
    return null;
  }

  if (display === '' || display === '.' || display === '-' || display === '-.') {
    return { display, value: null };
  }

  const parsed = Number(display);
  if (!Number.isFinite(parsed)) {
    return null;
  }

  return { display, value: parsed };
}

/**
 * Parses a pasted or typed numeric string directly into a finite number (or `null`).
 */
export function parseNumericInput(
  raw: string,
  options: SanitizeDecimalOptions = {},
): number | null {
  const result = sanitizeDecimalInput(raw, options);
  return result ? result.value : null;
}

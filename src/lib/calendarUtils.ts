const OFFICIAL_FALLBACK_WORKING_DAYS: Record<number, number[]> = {
  // Постановления Правительства РФ о переносе выходных (5-дневная рабочая неделя)
  2024: [17, 20, 20, 21, 20, 19, 23, 22, 21, 23, 21, 21],
  2025: [17, 20, 21, 22, 18, 19, 23, 21, 22, 23, 19, 22],
  2026: [15, 19, 21, 22, 19, 21, 23, 21, 22, 22, 20, 22],
  2027: [15, 19, 22, 22, 19, 21, 22, 22, 22, 21, 20, 22],
};

const GENERIC_WORKING_DAYS = [17, 20, 21, 21, 20, 20, 22, 22, 21, 22, 21, 21];

export function getFallbackWorkingDays(year: number): number[] {
  const preset = OFFICIAL_FALLBACK_WORKING_DAYS[year];
  return preset ? [...preset] : [...GENERIC_WORKING_DAYS];
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * Parses and validates the raw response string from isdayoff.ru.
 * Valid codes: 0 (working), 1 (non-working), 2 (shortened working), 4 (working default), 8 (shortened).
 * Returns null if the payload is malformed or contains error codes (e.g. "100", "101", HTML).
 */
export function parseIsDayOffPayload(year: number, rawPayload: string): number[] | null {
  const dataStr = rawPayload.trim();
  const expectedLength = isLeapYear(year) ? 366 : 365;
  if (dataStr.length !== expectedLength) {
    return null;
  }
  if (!/^[01248]+$/.test(dataStr)) {
    return null;
  }

  const workingDays = new Array<number>(12).fill(0);
  let dayOfYear = 0;

  for (let month = 0; month < 12; month++) {
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    for (let d = 0; d < daysInMonth; d++) {
      const char = dataStr[dayOfYear];
      // 0 = working, 2 = shortened working, 4 = working default, 8 = shortened working
      if (char === '0' || char === '2' || char === '4' || char === '8') {
        workingDays[month]++;
      }
      dayOfYear++;
    }
    if (workingDays[month] <= 0 || workingDays[month] > daysInMonth) {
      return null;
    }
  }

  return workingDays;
}

const DEFAULT_ISDAYOFF_BASE_URL = 'https://isdayoff.ru/api/getdata';

/**
 * Builds ordered list of calendar endpoints to try for a given year.
 * When `customBaseUrl` is configured (e.g. via `VITE_CALENDAR_API_URL`),
 * it is tried first, followed by the direct isdayoff.ru endpoint as fallback.
 *
 * Supported `customBaseUrl` formats:
 * - Template URL with `{year}`: `https://proxy.example.com/calendar/{year}`
 *   or `https://proxy.example.com/isdayoff?year={year}`
 * - Plain base URL: `https://proxy.example.com/api/isdayoff` -> appends `?year=2027`
 *   (or `&year=2027` if query parameters are already present)
 */
export function buildCalendarEndpoints(year: number, customBaseUrl?: string): string[] {
  const endpoints: string[] = [];
  const trimmed = customBaseUrl?.trim();

  if (trimmed) {
    let customUrl: string;
    if (trimmed.includes('{year}')) {
      customUrl = trimmed.replace(/\{year\}/g, String(year));
    } else {
      const separator = trimmed.includes('?') ? '&' : '?';
      customUrl = `${trimmed}${separator}year=${year}`;
    }
    endpoints.push(customUrl);
  }

  const directUrl = `${DEFAULT_ISDAYOFF_BASE_URL}?year=${year}`;
  if (!endpoints.includes(directUrl)) {
    endpoints.push(directUrl);
  }

  return endpoints;
}

function validateMonthlyWorkingDays(year: number, candidate: unknown): number[] | null {
  if (!Array.isArray(candidate) || candidate.length !== 12) {
    return null;
  }
  const normalized: number[] = [];
  for (let month = 0; month < 12; month++) {
    const value = Number(candidate[month]);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    if (!Number.isInteger(value) || value <= 0 || value > daysInMonth) {
      return null;
    }
    normalized.push(value);
  }
  return normalized;
}

/**
 * Parses either a raw isdayoff.ru 365/366-char day string OR a JSON response
 * (`[15, 19, ...]` or `{ "workingDays": [15, 19, ...] }`) from a custom proxy.
 */
export function parseCalendarResponse(year: number, rawPayload: string): number[] | null {
  const trimmed = rawPayload.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return validateMonthlyWorkingDays(year, parsed);
      }
      if (parsed && typeof parsed === 'object') {
        const obj = parsed as { workingDays?: unknown; data?: unknown };
        if (typeof obj.data === 'string') {
          return parseIsDayOffPayload(year, obj.data);
        }
        return validateMonthlyWorkingDays(year, obj.workingDays);
      }
      return null;
    } catch {
      return null;
    }
  }

  return parseIsDayOffPayload(year, trimmed);
}


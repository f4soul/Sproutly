import {
  AppSettings,
  AppState,
  Bank,
  CashAsset,
  CryptoAsset,
  Deposit,
  IncomeColumnDef,
  InvestmentAsset,
  MonthData,
  MonthDataV2,
  ProductionCalendar,
  TaxYearSettings,
  YearData,
} from '../types';
import { DEFAULT_NORMS, getDefaultDepositTaxSettings, getOfficialTaxBrackets } from '../lib/constants';
import { DEMO_SEED_VERSION, DEMO_USER_ID } from '../config/db/mode';
import { Theme } from '../lib/theme';

export interface DemoSeedBundle {
  appSettings: AppSettings;
  taxYearSettings: TaxYearSettings[];
  calendarData: ProductionCalendar[];
  banks: Bank[];
  deposits: Deposit[];
  cashAssets: CashAsset[];
  investmentAssets: InvestmentAsset[];
  cryptoAssets: CryptoAsset[];
  incomeState: AppState & { id: string; userId: string; updatedAt: number };
}

function addDays(base: Date, days: number): Date {
  const result = new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
  return result;
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function buildYearIncome(params: {
  year: number;
  baseSalary: number;
  monthlyBonus: number;
  quarterBonus: number;
  annualBonus: number;
  iisContribution: number;
  socialDeduction: number;
  standardDeduction?: number;
  sickMonthIndex?: number;
  vacationMonthIndex?: number;
}): YearData {
  const {
    year,
    baseSalary,
    monthlyBonus,
    quarterBonus,
    annualBonus,
    iisContribution,
    socialDeduction,
    standardDeduction = 0,
    sickMonthIndex,
    vacationMonthIndex,
  } = params;

  const norms = DEFAULT_NORMS[year] || DEFAULT_NORMS[2026];
  const columns: IncomeColumnDef[] = [
    { id: 'allowance_tech', name: 'Надбавка', type: 'rub', group: 'allowance' },
  ];

  const monthsLegacy: MonthData[] = [];
  const monthsV2: MonthDataV2[] = [];

  for (let i = 0; i < 12; i++) {
    const normDays = norms[i] ?? 21;
    let factDays = normDays;
    if (i === sickMonthIndex) factDays = Math.max(10, normDays - 3);
    if (i === vacationMonthIndex) factDays = Math.max(10, normDays - 5);

    monthsLegacy.push({
      normDays,
      factDays,
      salary: baseSalary,
    });

    monthsV2.push({
      normDays,
      factDays,
      salary: baseSalary,
      values: {
        system_main_bonus: monthlyBonus,
        allowance_tech: 15000,
      },
    });
  }

  return {
    year,
    additionalIncome: 0,
    bonusBase: baseSalary,
    baseSalary,
    iisContribution,
    deductions: {
      social: socialDeduction,
      property: 0,
      standard: standardDeduction,
    },
    months: monthsLegacy,
    quarters: [
      { bonusCoef: 0, bonusAmount: quarterBonus },
      { bonusCoef: 0, bonusAmount: quarterBonus },
      { bonusCoef: 0, bonusAmount: quarterBonus },
      { bonusCoef: 0, bonusAmount: quarterBonus },
    ],
    annualBonusCoef: 0,
    annualBonusAmount: annualBonus,
    extraBonusAmount: 0,
    v2: {
      settings: {
        showQuarterly: true,
        showAnnual: true,
        showMonthly: true,
        showExtraAnnual: false,
        annualCalcType: 'rub',
        extraAnnualCalcType: 'rub',
        quarterCalcType: 'rub',
        mainCalcType: 'rub',
      },
      columns,
      months: monthsV2,
    },
  };
}

/**
 * Generates a realistic, cohesive 2024–2027 demo dataset for Sproutly.Pro.
 * Dynamic dates are anchored strictly to `referenceDate` at seed/reset time,
 * never recalculated on render or F5 reload. Uses exclusively real built-in banks.
 */
export function buildDemoSeedBundle(options: {
  referenceDate?: Date;
  theme?: Theme;
} = {}): DemoSeedBundle {
  const now = options.referenceDate ? new Date(options.referenceDate.getTime()) : new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const theme: Theme = options.theme ?? 'light';
  const seedTs = now.getTime();

  // Only real built-in banks are used in the demo sandbox (no fictional custom banks)
  const banks: Bank[] = [];

  // Deposits crafted to demonstrate:
  // 1) Upcoming maturities (+5d, +14d, +45d) for Dashboard UpcomingEvents & Heatmap
  // 2) All 5 formulas: compound_monthly, simple_days, simple_months, daily_balance, min_balance
  // 3) Multi-currency (CNY, USD) + exclusively real built-in banks
  // 4) Rich 2024–2027 history for multi-year stats/charts + 2027 ФЗ № 363-ФЗ showcase:
  //    - 2024: historical 13%/15% (5M threshold) regime
  //    - 2025–2026: isolated deposit tax regime (210k / 160k limit)
  //    - 2027: unified progressive base (salary + deposits > 2.4M -> 15% marginal bracket),
  //      actual bank-withheld tax on Т-Банк (13% above 160k per bank) + multi-bank FNS reconciliation delta!
  const deposits: Deposit[] = [
    {
      userId: DEMO_USER_ID,
      bank: 'Т-Банк',
      startDate: addDays(today, -175),
      endDate: addDays(today, 5),
      amount: 1_250_000,
      currency: 'RUB',
      rate: 20.5,
      formula: 'compound_monthly',
      comment: 'Смарт-вклад 6 мес., скоро окончание',
      isClosed: false,
      isArchived: 0,
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      bank: 'Сбербанк',
      startDate: addDays(today, -166),
      endDate: addDays(today, 14),
      amount: 950_000,
      currency: 'RUB',
      rate: 19.2,
      formula: 'simple_days',
      comment: 'Лучший % к отпуску',
      isClosed: false,
      isArchived: 0,
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      bank: 'Альфа-Банк',
      startDate: new Date(2026, 2, 10),
      endDate: new Date(2027, 2, 10),
      amount: 1_450_000,
      currency: 'RUB',
      rate: 19.8,
      formula: 'simple_months',
      comment: 'Годовой вклад под высокую ставку (выплата в 2027)',
      isClosed: false,
      isArchived: 0,
      splitIncome: false,
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      bank: 'Т-Банк',
      startDate: new Date(2026, 4, 15),
      endDate: new Date(2027, 4, 15),
      amount: 1_600_000,
      currency: 'RUB',
      rate: 20.0,
      formula: 'compound_monthly',
      factIncome: 312_000,
      withheldTax: 19_760,
      comment: 'Учтён факт удержания НДФЛ банком (2027)',
      isClosed: false,
      isArchived: 0,
      splitIncome: false,
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      bank: 'ВТБ',
      startDate: new Date(2026, 7, 1),
      endDate: new Date(2027, 7, 1),
      amount: 720_000,
      currency: 'RUB',
      rate: 18.5,
      formula: 'simple_days',
      comment: 'Вклад в ВТБ — доход по банку ниже 160 тыс., сверка по ФНС',
      isClosed: false,
      isArchived: 0,
      splitIncome: false,
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      bank: 'Ozon Банк',
      startDate: addDays(today, -95),
      endDate: null,
      amount: 420_000,
      currency: 'RUB',
      rate: 17.5,
      formula: 'daily_balance',
      comment: 'Финансовая подушка с ежедневным начислением',
      isClosed: false,
      isArchived: 0,
      splitIncome: true,
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      bank: 'Яндекс Банк',
      startDate: addDays(today, -120),
      endDate: null,
      amount: 280_000,
      currency: 'RUB',
      rate: 17.0,
      formula: 'min_balance',
      comment: 'Сейф на минимальный остаток',
      isClosed: false,
      isArchived: 0,
      splitIncome: true,
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      bank: 'Газпромбанк',
      startDate: addDays(today, -60),
      endDate: addDays(today, 120),
      amount: 45_000,
      currency: 'CNY',
      exchangeRateOnOpen: 12.6,
      rate: 6.2,
      formula: 'simple_days',
      comment: 'Валютная диверсификация в CNY',
      isClosed: false,
      isArchived: 0,
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      bank: 'ПСБ',
      startDate: new Date(2026, 9, 1),
      endDate: new Date(2027, 9, 1),
      amount: 1_150_000,
      currency: 'RUB',
      rate: 19.2,
      formula: 'simple_days',
      comment: 'Годовой вклад на 2027 год (автопрогноз НДФЛ 13%)',
      isClosed: false,
      isArchived: 0,
      splitIncome: false,
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      bank: 'МТС Банк',
      startDate: new Date(2026, 10, 10),
      endDate: new Date(2027, 10, 10),
      amount: 650_000,
      currency: 'RUB',
      rate: 19.5,
      formula: 'simple_days',
      comment: 'Доход по банку ниже лимита, учёт в базе ФНС 2027',
      isClosed: false,
      isArchived: 0,
      splitIncome: false,
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      bank: 'ОТП Банк',
      startDate: addDays(today, -135),
      endDate: addDays(today, 45),
      amount: 780_000,
      currency: 'RUB',
      rate: 20.1,
      formula: 'simple_days',
      comment: 'Сезонный вклад 6 мес.',
      isClosed: false,
      isArchived: 0,
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      bank: 'Ренессанс',
      startDate: addDays(today, -40),
      endDate: addDays(today, 140),
      amount: 550_000,
      currency: 'RUB',
      rate: 20.8,
      formula: 'simple_days',
      comment: 'Промо-ставка для новых клиентов',
      isClosed: false,
      isArchived: 0,
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      bank: 'Финуслуги',
      startDate: addDays(today, -50),
      endDate: addDays(today, 180),
      amount: 6_500,
      currency: 'USD',
      exchangeRateOnOpen: 91.8,
      rate: 5.4,
      formula: 'simple_days',
      comment: 'Валютный вклад в USD',
      isClosed: false,
      isArchived: 0,
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      bank: 'Совкомбанк',
      startDate: new Date(2025, 8, 1),
      endDate: new Date(2026, 2, 1),
      amount: 1_100_000,
      currency: 'RUB',
      rate: 21.2,
      formula: 'simple_days',
      factIncome: 115_800,
      comment: 'Успешно закрыт в 2026',
      isClosed: true,
      isArchived: 0,
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      bank: 'Банк ДОМ.РФ',
      startDate: new Date(2025, 10, 15),
      endDate: new Date(2026, 4, 15),
      amount: 1_200_000,
      currency: 'RUB',
      rate: 20.5,
      formula: 'compound_monthly',
      factIncome: 124_600,
      comment: 'Закрытый вклад 2026 для сравнения режимов 2026 vs 2027',
      isClosed: true,
      isArchived: 0,
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      bank: 'Уралсиб',
      startDate: new Date(2025, 11, 5),
      endDate: new Date(2026, 5, 5),
      amount: 880_000,
      currency: 'RUB',
      rate: 20.0,
      formula: 'simple_days',
      factIncome: 87_760,
      comment: 'Полугодовой вклад, закрыт летом 2026',
      isClosed: true,
      isArchived: 0,
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      bank: 'Сбербанк',
      startDate: new Date(2025, 0, 20),
      endDate: new Date(2025, 10, 20),
      amount: 1_500_000,
      currency: 'RUB',
      rate: 21.0,
      formula: 'simple_days',
      factIncome: 262_500,
      comment: 'Исторический вклад 2025 года',
      isClosed: true,
      isArchived: 0,
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      bank: 'Альфа-Банк',
      startDate: new Date(2025, 1, 10),
      endDate: new Date(2025, 11, 10),
      amount: 900_000,
      currency: 'RUB',
      rate: 21.2,
      formula: 'simple_months',
      factIncome: 158_400,
      comment: 'Фиксированная ставка на 10 мес. (2025)',
      isClosed: true,
      isArchived: 0,
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      bank: 'Райффайзен',
      startDate: new Date(2025, 2, 1),
      endDate: new Date(2025, 9, 1),
      amount: 650_000,
      currency: 'RUB',
      rate: 19.5,
      formula: 'simple_days',
      factIncome: 74_300,
      comment: 'Весенне-осенний резерв 2025',
      isClosed: true,
      isArchived: 0,
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      bank: 'ВТБ',
      startDate: new Date(2024, 0, 15),
      endDate: new Date(2024, 11, 15),
      amount: 1_100_000,
      currency: 'RUB',
      rate: 16.5,
      formula: 'compound_monthly',
      factIncome: 165_000,
      comment: 'Годовой вклад 2024 года',
      isClosed: true,
      isArchived: 0,
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      bank: 'РСХБ',
      startDate: new Date(2024, 2, 5),
      endDate: new Date(2024, 10, 5),
      amount: 780_000,
      currency: 'RUB',
      rate: 17.8,
      formula: 'simple_days',
      factIncome: 93_400,
      comment: 'Исторический вклад 2024 года',
      isClosed: true,
      isArchived: 0,
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      bank: 'БСПБ',
      startDate: new Date(2024, 4, 12),
      endDate: new Date(2024, 11, 20),
      amount: 600_000,
      currency: 'RUB',
      rate: 17.2,
      formula: 'simple_days',
      factIncome: 62_800,
      comment: 'Закрытый вклад 2024 года',
      isClosed: true,
      isArchived: 0,
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      bank: 'МКБ',
      startDate: new Date(2024, 5, 10),
      endDate: new Date(2025, 0, 10),
      amount: 500_000,
      currency: 'RUB',
      rate: 18.0,
      formula: 'simple_days',
      factIncome: 52_700,
      comment: 'Архивный вклад 2024–2025',
      isClosed: true,
      isArchived: 1,
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      bank: 'УБРиР',
      startDate: new Date(2024, 0, 25),
      endDate: new Date(2024, 6, 25),
      amount: 420_000,
      currency: 'RUB',
      rate: 16.0,
      formula: 'simple_days',
      factIncome: 33_500,
      comment: 'Архивный полугодовой вклад 2024',
      isClosed: true,
      isArchived: 1,
      updatedAt: seedTs,
    },
  ];

  const cashAssets: CashAsset[] = [
    {
      userId: DEMO_USER_ID,
      name: 'Домашний сейф',
      amount: 185_000,
      currency: 'RUB',
      purchaseDate: toIsoDate(addDays(today, -150)),
      comment: 'Оперативный резерв наличными',
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      name: 'USD резерв (наличные)',
      amount: 2_800,
      currency: 'USD',
      exchangeRateOnOpen: 89.5,
      purchaseDate: toIsoDate(addDays(today, -210)),
      comment: 'Наличные нового образца',
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      name: 'USD поездки',
      amount: 1_200,
      currency: 'USD',
      exchangeRateOnOpen: 93.2,
      purchaseDate: toIsoDate(addDays(today, -45)),
      comment: 'Для зарубежных поездок',
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      name: 'EUR отпускной фонд',
      amount: 1_650,
      currency: 'EUR',
      exchangeRateOnOpen: 98.4,
      purchaseDate: toIsoDate(addDays(today, -85)),
      comment: 'Накопления на путешествия',
      updatedAt: seedTs,
    },
  ];

  const investmentAssets: InvestmentAsset[] = [
    {
      userId: DEMO_USER_ID,
      name: 'Т-Инвестиции (ИИС-3)',
      type: 'iis',
      iisType: '3',
      startDate: new Date(2025, 1, 12),
      amount: 800_000,
      currentValue: 924_000,
      currency: 'RUB',
      deductionsReceived: 52_000,
      comment: 'ОФЗ, корпоративные облигации и дивидендные акции',
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      name: 'Альфа-Инвестиции (Брокерский)',
      type: 'brokerage',
      startDate: new Date(2024, 8, 5),
      amount: 620_000,
      currentValue: 708_500,
      currency: 'RUB',
      comment: 'Фонд ликвидности LQDT и голубые фишки',
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      name: 'БКС (Облигации)',
      type: 'brokerage',
      startDate: new Date(2025, 5, 20),
      amount: 350_000,
      currentValue: 379_200,
      currency: 'RUB',
      comment: 'Флоатеры и замещающие облигации',
      updatedAt: seedTs,
    },
  ];

  const cryptoAssets: CryptoAsset[] = [
    {
      userId: DEMO_USER_ID,
      ticker: 'BTC',
      quantity: 0.045,
      amount: 265_000,
      purchaseRate: 64_200,
      purchaseDate: toIsoDate(addDays(today, -280)),
      comment: 'Основной долгосрочный лот (холодный кошелёк)',
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      ticker: 'BTC',
      quantity: 0.025,
      amount: 195_000,
      purchaseRate: 84_500,
      purchaseDate: toIsoDate(addDays(today, -65)),
      comment: 'Докупка на коррекции',
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      ticker: 'ETH',
      quantity: 0.85,
      amount: 215_000,
      purchaseRate: 2_750,
      purchaseDate: toIsoDate(addDays(today, -180)),
      comment: 'Стейкинг и экосистема',
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      ticker: 'USDT',
      quantity: 3_200,
      amount: 294_400,
      purchaseRate: 92.0,
      purchaseDate: toIsoDate(addDays(today, -50)),
      comment: 'Стейблкоин-резерв для ребалансировки',
      updatedAt: seedTs,
    },
    {
      userId: DEMO_USER_ID,
      ticker: 'TON',
      quantity: 220,
      amount: 108_000,
      purchaseRate: 5.3,
      purchaseDate: toIsoDate(addDays(today, -110)),
      comment: 'Умеренная доля альткоина',
      updatedAt: seedTs,
    },
  ];

  const year2024 = buildYearIncome({
    year: 2024,
    baseSalary: 155_000,
    monthlyBonus: 18_000,
    quarterBonus: 40_000,
    annualBonus: 120_000,
    iisContribution: 200_000,
    socialDeduction: 35_000,
    vacationMonthIndex: 6,
  });

  const year2025 = buildYearIncome({
    year: 2025,
    baseSalary: 175_000,
    monthlyBonus: 20_000,
    quarterBonus: 45_000,
    annualBonus: 140_000,
    iisContribution: 250_000,
    socialDeduction: 45_000,
    sickMonthIndex: 1,
    vacationMonthIndex: 7,
  });

  const year2026 = buildYearIncome({
    year: 2026,
    baseSalary: 195_000,
    monthlyBonus: 25_000,
    quarterBonus: 55_000,
    annualBonus: 180_000,
    iisContribution: 400_000,
    socialDeduction: 60_000,
    vacationMonthIndex: 6,
  });

  const year2027 = buildYearIncome({
    year: 2027,
    baseSalary: 215_000,
    monthlyBonus: 30_000,
    quarterBonus: 65_000,
    annualBonus: 210_000,
    iisContribution: 400_000,
    socialDeduction: 75_000,
    vacationMonthIndex: 7,
  });

  const activeYear = now.getFullYear() >= 2027 ? 2027 : 2026;

  const incomeState: AppState & { id: string; userId: string; updatedAt: number } = {
    id: 'main',
    userId: DEMO_USER_ID,
    updatedAt: seedTs,
    activeYear,
    years: {
      2024: year2024,
      2025: year2025,
      2026: year2026,
      2027: year2027,
    },
    taxBrackets: {
      2024: getOfficialTaxBrackets(2024),
      2025: getOfficialTaxBrackets(2025),
      2026: getOfficialTaxBrackets(2026),
      2027: getOfficialTaxBrackets(2027),
    },
  };

  const taxYearSettings: TaxYearSettings[] = [2024, 2025, 2026, 2027].map((y) => ({
    ...getDefaultDepositTaxSettings(y),
    userId: DEMO_USER_ID,
    updatedAt: seedTs,
  }));

  const calendarData: ProductionCalendar[] = [2024, 2025, 2026, 2027].map((y) => ({
    year: y,
    workingDays: [...DEFAULT_NORMS[y]],
  }));

  const appSettings: AppSettings = {
    id: 'main',
    userId: DEMO_USER_ID,
    theme,
    defaultNdflRate: 13,
    defaultLimit2025: 210_000,
    incomeCalculationMode: 'combined',
    bankSortOrder: 'desc',
    bankSortBy: 'amount',
    hiddenAssetTabs: [],
    assetTabOrder: ['cash', 'investments', 'crypto'],
    tourCompleted: true,
    tourCompletedAssets: true,
    tourCompletedIncome: true,
    demoSeedVersion: DEMO_SEED_VERSION,
    updatedAt: seedTs,
  };

  return {
    appSettings,
    taxYearSettings,
    calendarData,
    banks,
    deposits,
    cashAssets,
    investmentAssets,
    cryptoAssets,
    incomeState,
  };
}

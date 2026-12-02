import type { AllocationProposalItem } from '../db/schema.ts';
import { convertCurrency } from '../shared/currencies.ts';
import { translateCategory, type AppLanguage } from '../i18n/index.ts';

export function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function toNum(val: string | number | null | undefined): number {
  if (val === null || val === undefined) return 0;
  const n = typeof val === 'number' ? val : Number.parseFloat(val);
  return Number.isFinite(n) ? n : 0;
}

export interface TransactionRecord {
  id: number;
  type: string;
  amount: string;
  currency: string;
  category: string;
  merchantOrSource: string;
  description: string;
  transactionDate: string;
}

export interface BillRecord {
  id: number;
  title: string;
  category: string;
  amount: string;
  currency: string;
  dueDate: string;
  isPaid: boolean;
  isEssential: boolean;
}

export interface DebtRecord {
  id: number;
  name: string;
  outstandingBalance: string;
  monthlyInstallment: string;
  interestRate: string;
  nextDueDate: string;
  remainingInstallments: number;
}

export interface SubscriptionRecord {
  id: number;
  name: string;
  amount: string;
  currency: string;
  billingFrequency: string;
  nextPaymentDate: string;
  category: string;
  isActive: boolean;
}

export interface GoalRecord {
  id: number;
  title: string;
  category: string;
  targetAmount: string;
  currentAmount: string;
  targetDate: string;
  monthlyContribution: string;
  priority: number;
  status: string;
}

export interface AccountRecord {
  id: number;
  accountName: string;
  accountType: string;
  currency: string;
  availableBalance: string;
  totalBalance: string;
}

export function normalizeMonthlySubscriptionCost(amount: number, frequency: string): number {
  switch (frequency) {
    case 'weekly':
      return round2((amount * 52) / 12);
    case 'quarterly':
      return round2(amount / 3);
    case 'yearly':
      return round2(amount / 12);
    default:
      return round2(amount);
  }
}

export function getMonthPrefix(offsetMonths = 0, referenceDate = new Date()): string {
  const d = new Date(referenceDate.getFullYear(), referenceDate.getMonth() + offsetMonths, 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function computeSafeToSpend(params: {
  accounts: AccountRecord[];
  bills: BillRecord[];
  debts: DebtRecord[];
  goals: GoalRecord[];
  transactions: TransactionRecord[];
  monthlyBudgetLimit: number;
  minBalanceBuffer: number;
  targetCurrency: string;
  referenceDate?: Date;
}) {
  const now = params.referenceDate ?? new Date();
  const currentMonth = getMonthPrefix(0, now);
  const mainAccounts = params.accounts.filter((a) => a.accountType === 'main');
  const mainAvailable = mainAccounts.reduce(
    (sum, a) => sum + convertCurrency(toNum(a.availableBalance), a.currency, params.targetCurrency),
    0
  );

  // Upcoming unpaid bills due within next 30 days
  const thirtyDaysOut = new Date(now);
  thirtyDaysOut.setDate(thirtyDaysOut.getDate() + 30);
  const upcomingUnpaidBills = params.bills
    .filter((b) => !b.isPaid)
    .reduce((sum, b) => {
      const due = new Date(b.dueDate);
      if (!Number.isNaN(due.getTime()) && due <= thirtyDaysOut) {
        return sum + convertCurrency(toNum(b.amount), b.currency, params.targetCurrency);
      }
      return sum;
    }, 0);

  const monthlyDebtInstallments = params.debts.reduce(
    (sum, d) => sum + (d.remainingInstallments > 0 ? toNum(d.monthlyInstallment) : 0),
    0
  );

  const monthlyGoalCommitments = params.goals
    .filter((g) => g.status === 'active')
    .reduce((sum, g) => sum + toNum(g.monthlyContribution), 0);

  const currentMonthExpenses = params.transactions
    .filter((t) => t.type === 'expense' && t.transactionDate.startsWith(currentMonth))
    .reduce((sum, t) => sum + convertCurrency(toNum(t.amount), t.currency, params.targetCurrency), 0);

  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const remainingDays = Math.max(1, daysInMonth - now.getDate() + 1);
  const remainingWeeks = Math.max(1, remainingDays / 7);

  const remainingMonthlyBudget = round2(
    Math.max(0, params.monthlyBudgetLimit - currentMonthExpenses)
  );

  const balanceAfterCommitments = round2(
    Math.max(
      0,
      mainAvailable - upcomingUnpaidBills - monthlyDebtInstallments - params.minBalanceBuffer
    )
  );

  const remainingDiscretionary =
    params.monthlyBudgetLimit > 0
      ? round2(Math.min(balanceAfterCommitments, remainingMonthlyBudget))
      : balanceAfterCommitments;

  const safeToSpendToday = round2(remainingDiscretionary / remainingDays);
  const suggestedWeeklyAllowance = round2(remainingDiscretionary / remainingWeeks);

  return {
    mainAvailableBalance: round2(mainAvailable),
    upcomingUnpaidBills: round2(upcomingUnpaidBills),
    monthlyDebtInstallments: round2(monthlyDebtInstallments),
    monthlyGoalCommitments: round2(monthlyGoalCommitments),
    minBalanceBuffer: round2(params.minBalanceBuffer),
    remainingMonthlyDiscretionary: remainingDiscretionary,
    suggestedWeeklyAllowance,
    safeToSpendToday,
    remainingDaysInMonth: remainingDays,
  };
}

export function buildDeterministicAllocationProposal(params: {
  amount: number;
  kind: 'salary' | 'bonus';
  currency: string;
  bills: BillRecord[];
  debts: DebtRecord[];
  goals: GoalRecord[];
  accounts: AccountRecord[];
  priorities: string[];
  monthlyFixedFallback: number;
  lang?: AppLanguage;
}): { items: AllocationProposalItem[]; summary: string } {
  const lang = params.lang ?? 'en';
  const isAr = lang === 'ar';
  const total = round2(params.amount);
  if (total <= 0) {
    return {
      items: [],
      summary: isAr
        ? 'لا يوجد مبلغ موجب متاح للتوزيع.'
        : 'No positive amount available for allocation.',
    };
  }

  const unpaidBills = params.bills
    .filter((b) => !b.isPaid)
    .reduce((s, b) => s + convertCurrency(toNum(b.amount), b.currency, params.currency), 0);

  const monthlyDebt = params.debts.reduce(
    (s, d) => s + (d.remainingInstallments > 0 ? toNum(d.monthlyInstallment) : 0),
    0
  );

  const emergencyBalance = params.accounts
    .filter((a) => a.accountType === 'emergency')
    .reduce((s, a) => s + convertCurrency(toNum(a.totalBalance), a.currency, params.currency), 0);

  const essentialBaseline = Math.max(unpaidBills + monthlyDebt, params.monthlyFixedFallback);
  const emergencyTarget = Math.max(1500, essentialBaseline * 3);
  const emergencyShortfall = Math.max(0, emergencyTarget - emergencyBalance);

  const activeGoals = params.goals.filter((g) => g.status === 'active');
  const goalMonthlyNeed = activeGoals.reduce((s, g) => s + toNum(g.monthlyContribution), 0);

  let essentialAmt = 0;
  let emergencyAmt = 0;
  let savingsAmt = 0;
  let goalsAmt = 0;
  let personalAmt = 0;

  if (params.kind === 'salary') {
    // Cover essential obligations first (capped at 60% if obligations are oversized, or full obligations if covered)
    essentialAmt = round2(
      Math.min(total * 0.65, essentialBaseline > 0 ? essentialBaseline : total * 0.45)
    );
    const remaining = round2(total - essentialAmt);

    const emergencyWeight = emergencyShortfall > 0 ? 0.22 : 0.10;
    const savingsWeight = params.priorities.includes('savings') ? 0.30 : 0.25;
    const goalsWeight = activeGoals.length > 0 ? 0.20 : 0.10;

    emergencyAmt = round2(Math.min(remaining * 0.35, remaining * emergencyWeight));
    savingsAmt = round2(Math.min(remaining - emergencyAmt, remaining * savingsWeight));
    goalsAmt = round2(
      Math.min(
        remaining - emergencyAmt - savingsAmt,
        goalMonthlyNeed > 0 ? Math.min(goalMonthlyNeed, remaining * 0.35) : remaining * goalsWeight
      )
    );
    personalAmt = round2(Math.max(0, total - essentialAmt - emergencyAmt - savingsAmt - goalsAmt));
  } else {
    // Bonus allocation: lighter on fixed obligations, heavier on emergency, goals, and debt/savings
    essentialAmt = unpaidBills > 0 ? round2(Math.min(total * 0.25, unpaidBills)) : 0;
    const remaining = round2(total - essentialAmt);
    emergencyAmt = round2(remaining * (emergencyShortfall > 0 ? 0.25 : 0.15));
    goalsAmt = round2(remaining * (activeGoals.length > 0 ? 0.30 : 0.15));
    savingsAmt = round2(remaining * 0.25);
    personalAmt = round2(Math.max(0, total - essentialAmt - emergencyAmt - goalsAmt - savingsAmt));
  }

  // Reconcile rounding to exact total
  const sumSoFar = round2(essentialAmt + personalAmt + savingsAmt + emergencyAmt + goalsAmt);
  const diff = round2(total - sumSoFar);
  personalAmt = round2(personalAmt + diff);

  const pct = (n: number) => (total > 0 ? round2((n / total) * 100) : 0);

  const items: AllocationProposalItem[] = [];

  if (essentialAmt > 0) {
    items.push({
      key: 'essential',
      label: isAr ? 'المصروفات الأساسية والفواتير' : 'Essential Expenses & Bills',
      targetAccountType: 'main',
      suggestedAmount: essentialAmt,
      editedAmount: essentialAmt,
      percentage: pct(essentialAmt),
      reasoning:
        unpaidBills + monthlyDebt > 0
          ? isAr
            ? `يغطي الفواتير غير المدفوعة القادمة وأقساط الديون الشهرية (${round2(unpaidBills + monthlyDebt)} ${params.currency}).`
            : `Covers upcoming unpaid bills and monthly debt installments (${round2(unpaidBills + monthlyDebt)} ${params.currency} committed).`
          : isAr
            ? 'محفوظ في حسابك الرئيسي لتغطية السكن والمرافق والبقالة والمواصلات.'
            : 'Reserved in your main account to cover recurring housing, utilities, groceries, and transport.',
    });
  }

  items.push({
    key: 'personal',
    label: isAr ? 'الإنفاق الشخصي والمرن' : 'Personal & Discretionary Spending',
    targetAccountType: 'main',
    suggestedAmount: personalAmt,
    editedAmount: personalAmt,
    percentage: pct(personalAmt),
    reasoning: isAr
      ? 'مبلغ مرن للإنفاق الشهري على المطاعم والتسوق والترفيه بعد تغطية الالتزامات الثابتة.'
      : 'Flexible monthly spending allowance for dining, shopping, and leisure after fixed obligations.',
  });

  items.push({
    key: 'savings',
    label: isAr ? 'محفظة الادخار العامة' : 'General Savings Vault',
    targetAccountType: 'savings',
    suggestedAmount: savingsAmt,
    editedAmount: savingsAmt,
    percentage: pct(savingsAmt),
    reasoning:
      params.kind === 'bonus'
        ? isAr
          ? 'يحجز 25% من الدخل الإضافي مباشرة في مدخراتك طويلة الأمد.'
          : 'Captures 25% of extra income directly into long-term savings before lifestyle creep.'
        : isAr
          ? 'يبني مدخرات شهرية منتظمة بما يتماشى مع أولوية الادخار لديك.'
          : 'Builds consistent monthly wealth aligned with your savings priority.',
  });

  items.push({
    key: 'emergency',
    label: isAr ? 'احتياطي الطوارئ' : 'Emergency Reserve',
    targetAccountType: 'emergency',
    suggestedAmount: emergencyAmt,
    editedAmount: emergencyAmt,
    percentage: pct(emergencyAmt),
    reasoning:
      emergencyShortfall > 0
        ? isAr
          ? `صندوق الطوارئ لديك أقل بمقدار ${round2(emergencyShortfall)} ${params.currency} من احتياطي 3 أشهر أساسية.`
          : `Your emergency fund is ${round2(emergencyShortfall)} ${params.currency} below a 3-month essential cushion.`
        : isAr
          ? 'يحافظ على شبكة أمان الطوارئ لمدة 3 أشهر ويعززها.'
          : 'Maintains and reinforces your 3-month emergency safety net.',
  });

  const topGoal = activeGoals[0];
  items.push({
    key: 'goals',
    label: topGoal ? (isAr ? `هدف: ${topGoal.title}` : `Goal: ${topGoal.title}`) : isAr ? 'محفظة الأهداف المستقبلية' : 'Future Goals Pot',
    targetAccountType: 'goal_pot',
    suggestedAmount: goalsAmt,
    editedAmount: goalsAmt,
    percentage: pct(goalsAmt),
    goalId: topGoal?.id,
    reasoning: topGoal
      ? isAr
        ? `يدعم التقدم المباشر نحو هدف "${topGoal.title}" (${toNum(topGoal.currentAmount)} / ${toNum(topGoal.targetAmount)} ${params.currency}).`
        : `Directs targeted progress toward "${topGoal.title}" (${toNum(topGoal.currentAmount)} / ${toNum(topGoal.targetAmount)} ${params.currency}).`
      : isAr
        ? 'مخصص لأهداف متوسطة المدى مثل السفر أو التعليم أو المشتريات الكبيرة.'
        : 'Set aside for medium-term milestones like travel, education, or major purchases.',
  });

  const reserveTotal = round2(savingsAmt + emergencyAmt + goalsAmt);
  const summary =
    params.kind === 'salary'
      ? isAr
        ? `استناداً إلى ${round2(unpaidBills + monthlyDebt)} ${params.currency} من الالتزامات المسجلة وأهدافك النشطة، يقترح ذخيرة تخصيص ${reserveTotal} ${params.currency} (${pct(reserveTotal)}%) للادخار والطوارئ والأهداف.`
        : `Based on ${round2(unpaidBills + monthlyDebt)} ${params.currency} in tracked obligations and your active goals, THAKHIRA recommends reserving ${reserveTotal} ${params.currency} (${pct(reserveTotal)}%) toward savings, emergency reserve, and goals.`
      : isAr
        ? `لهذا الإيداع الإضافي البالغ ${total} ${params.currency}، يعطي ذخيرة الأولوية لتعزيز احتياطياتك وأهدافك مع إبقاء ${personalAmt} ${params.currency} للإنفاق المرن.`
        : `For this ${total} ${params.currency} bonus/extra deposit, THAKHIRA prioritizes boosting your reserves and goals while leaving ${personalAmt} ${params.currency} for guilt-free enjoyment.`;

  return { items, summary };
}

export interface BudgetRecommendationItem {
  categoryName: string;
  categoryType: 'essential' | 'discretionary' | 'savings' | 'debt';
  aiRecommendedAmount: number;
  percentage: number;
  reasoning: string;
  historical3mAvg: number;
  currentMonthSpend: number;
}

export function buildDeterministicBudgetRecommendations(params: {
  monthlyIncome: number;
  transactions: TransactionRecord[];
  bills: BillRecord[];
  debts: DebtRecord[];
  subscriptions: SubscriptionRecord[];
  goals: GoalRecord[];
  currency: string;
  referenceDate?: Date;
  lang?: AppLanguage;
}): {
  items: BudgetRecommendationItem[];
  hasSufficientHistory: boolean;
  dataBasisNote: string;
} {
  const lang = params.lang ?? 'en';
  const isAr = lang === 'ar';
  const now = params.referenceDate ?? new Date();
  const m0 = getMonthPrefix(0, now);
  const m1 = getMonthPrefix(-1, now);
  const m2 = getMonthPrefix(-2, now);

  const expenses = params.transactions.filter((t) => t.type === 'expense');
  const uniqueMonths = new Set(expenses.map((t) => t.transactionDate.slice(0, 7)));
  const hasSufficientHistory = expenses.length >= 6 && uniqueMonths.size >= 2;

  const sumCategoryInMonth = (cat: string, month: string) =>
    expenses
      .filter((t) => t.category === cat && t.transactionDate.startsWith(month))
      .reduce((s, t) => s + convertCurrency(toNum(t.amount), t.currency, params.currency), 0);

  const avg3m = (cat: string) => {
    const vals = [m0, m1, m2].map((m) => sumCategoryInMonth(cat, m)).filter((v) => v > 0);
    if (vals.length === 0) return 0;
    return round2(vals.reduce((a, b) => a + b, 0) / vals.length);
  };

  const income = Math.max(params.monthlyIncome, 1000);
  const subMonthly = params.subscriptions
    .filter((s) => s.isActive)
    .reduce((sum, s) => sum + normalizeMonthlySubscriptionCost(toNum(s.amount), s.billingFrequency), 0);

  const debtMonthly = params.debts.reduce(
    (sum, d) => sum + (d.remainingInstallments > 0 ? toNum(d.monthlyInstallment) : 0),
    0
  );

  const billByCategory = (cats: string[]) =>
    params.bills
      .filter((b) => cats.includes(b.category))
      .reduce((sum, b) => sum + convertCurrency(toNum(b.amount), b.currency, params.currency), 0);

  const housingDeclared = billByCategory(['Housing', 'Rent']);
  const utilitiesDeclared = billByCategory(['Utilities', 'Electricity', 'Internet & Phone']);

  const categories: Array<{
    name: string;
    type: 'essential' | 'discretionary' | 'savings' | 'debt';
    defaultShare: number;
    declared?: number;
  }> = [
    { name: 'Housing', type: 'essential', defaultShare: 0.28, declared: housingDeclared },
    { name: 'Utilities', type: 'essential', defaultShare: 0.06, declared: utilitiesDeclared },
    { name: 'Groceries', type: 'essential', defaultShare: 0.12 },
    { name: 'Transportation', type: 'essential', defaultShare: 0.07 },
    { name: 'Dining & Restaurants', type: 'discretionary', defaultShare: 0.06 },
    { name: 'Shopping', type: 'discretionary', defaultShare: 0.06 },
    { name: 'Entertainment', type: 'discretionary', defaultShare: 0.04 },
    { name: 'Healthcare', type: 'essential', defaultShare: 0.03 },
    { name: 'Subscriptions', type: 'discretionary', defaultShare: 0.03, declared: subMonthly },
    { name: 'Debt & Installments', type: 'debt', defaultShare: 0.05, declared: debtMonthly },
    { name: 'Savings & Goals', type: 'savings', defaultShare: 0.15 },
    { name: 'Emergency Fund', type: 'savings', defaultShare: 0.05 },
  ];

  // Raw amounts grounded in real bills/history/income shares
  const raw = categories.map((c) => {
    const hist = avg3m(c.name);
    const curr = round2(sumCategoryInMonth(c.name, m0));
    const prev = round2(sumCategoryInMonth(c.name, m1));
    let recommended = round2(income * c.defaultShare);

    if (c.declared && c.declared > 0) {
      recommended = round2(c.declared);
    } else if (hist > 0) {
      // Gently optimize discretionary categories upward/downward based on real trends
      if (c.type === 'discretionary' && prev > 0 && curr > prev * 1.15) {
        recommended = round2(Math.max(hist * 0.88, curr * 0.85));
      } else {
        recommended = round2(hist);
      }
    }

    const catDisplay = translateCategory(c.name, lang);
    let reasoning = '';
    if (!hasSufficientHistory && !c.declared) {
      reasoning = isAr
        ? `تقدير مبدئي (${Math.round(c.defaultShare * 100)}% من الدخل المعلن) — سيتحسن تلقائياً مع زيادة سجل معاملاتك.`
        : `Initial benchmark (${Math.round(c.defaultShare * 100)}% of declared income) — will personalize further as transaction history grows.`;
    } else if (c.declared && c.declared > 0) {
      reasoning = isAr
        ? `مرتبط بالتزاماتك المسجلة في فئة ${catDisplay} (${c.declared} ${params.currency}/شهرياً).`
        : `Anchored to your recorded ${c.name.toLowerCase()} obligations (${c.declared} ${params.currency}/mo).`;
    } else if (prev > 0 && curr > prev * 1.15 && c.type === 'discretionary') {
      const pctChange = Math.round(((curr - prev) / prev) * 100);
      const monthlyCut = round2(Math.max(10, curr - recommended));
      reasoning = isAr
        ? `ارتفع إنفاق ${catDisplay} بنسبة ${pctChange}% عن الشهر الماضي. خفضه بمقدار ${monthlyCut} ${params.currency}/شهرياً يضيف ${round2(monthlyCut * 12)} ${params.currency}/سنوياً لمدخراتك.`
        : `${c.name} spending rose ${pctChange}% vs last month. Trimming by ${monthlyCut} ${params.currency}/mo adds ${round2(monthlyCut * 12)} ${params.currency}/yr in savings.`;
    } else if (hist > 0) {
      reasoning = isAr
        ? `مبني على متوسط إنفاقك التاريخي المسجل (${hist} ${params.currency}/شهرياً) في ${catDisplay}.`
        : `Based on your recorded ${hist} ${params.currency}/mo historical average in ${c.name}.`;
    } else {
      reasoning = isAr
        ? `مخصص بنسبة ${Math.round(c.defaultShare * 100)}% من الدخل الشهري لدعم توازن التدفق النقدي.`
        : `Allocated at ${Math.round(c.defaultShare * 100)}% of monthly income to support balanced cashflow.`;
    }

    return {
      categoryName: c.name,
      categoryType: c.type,
      recommended,
      historical3mAvg: hist,
      currentMonthSpend: curr,
      reasoning,
    };
  });

  // Normalize non-savings items if total exceeds income so savings stays protected where possible
  const totalRaw = raw.reduce((s, r) => s + r.recommended, 0);
  const scale = totalRaw > income ? income / totalRaw : 1;

  const items: BudgetRecommendationItem[] = raw.map((r) => {
    const scaled = round2(r.recommended * scale);
    return {
      categoryName: r.categoryName,
      categoryType: r.categoryType,
      aiRecommendedAmount: scaled,
      percentage: round2((scaled / income) * 100),
      reasoning: r.reasoning,
      historical3mAvg: r.historical3mAvg,
      currentMonthSpend: r.currentMonthSpend,
    };
  });

  const dataBasisNote = hasSufficientHistory
    ? isAr
      ? 'تم إعداد الخطة اعتماداً على معاملاتك المسجلة لعدة أشهر واشتراكاتك وفواتيرك ودخلك الفعلي.'
      : 'Generated using your multi-month recorded transactions, active subscriptions, bills, and income.'
    : isAr
      ? 'لا تتوفر بيانات تاريخية كافية لعدة أشهر بعد: التوصيات المبدئية مبنية على ملفك المالي المعلن وفواتيرك وأهدافك، وستتحسن تلقائياً مع تسجيل المزيد من المعاملات.'
      : 'Insufficient multi-month transaction history yet: initial recommendations are grounded in your declared financial profile, bills, and goals and will improve automatically as transactions grow.';

  return { items, hasSufficientHistory, dataBasisNote };
}

export function buildForecastSeries(params: {
  startingSavings: number;
  currentMonthlySavings: number;
  aiMonthlySavings: number;
  whatIfMonthlySavings?: number;
}) {
  const horizons = [
    { label: 'Now', months: 0 },
    { label: '3M', months: 3 },
    { label: '6M', months: 6 },
    { label: '1Y', months: 12 },
    { label: '3Y', months: 36 },
    { label: '5Y', months: 60 },
  ];

  return horizons.map((h) => ({
    label: h.label,
    months: h.months,
    currentHabits: round2(Math.max(0, params.startingSavings + params.currentMonthlySavings * h.months)),
    aiPlan: round2(Math.max(0, params.startingSavings + params.aiMonthlySavings * h.months)),
    ...(params.whatIfMonthlySavings !== undefined
      ? {
          whatIfPlan: round2(
            Math.max(0, params.startingSavings + params.whatIfMonthlySavings * h.months)
          ),
        }
      : {}),
  }));
}

export function computeFinancialHealthScore(params: {
  monthlyIncome: number;
  monthlyExpenses: number;
  emergencyBalance: number;
  totalBudgetLimit: number;
  debtMonthly: number;
  goals: GoalRecord[];
  transactions: TransactionRecord[];
  lang?: AppLanguage;
}) {
  const isAr = params.lang === 'ar';
  const income = Math.max(params.monthlyIncome, 1);
  const netSavings = Math.max(0, params.monthlyIncome - params.monthlyExpenses);
  const savingsRate = netSavings / income;

  // 1. Savings Rate (max 25)
  const savingsRateScore = Math.min(25, Math.round((savingsRate / 0.2) * 25));

  // 2. Budget Adherence (max 20)
  const budgetRatio =
    params.totalBudgetLimit > 0 ? params.monthlyExpenses / params.totalBudgetLimit : 0.85;
  const budgetScore =
    budgetRatio <= 1
      ? 20
      : Math.max(0, Math.round(20 - (budgetRatio - 1) * 40));

  // 3. Emergency Coverage (max 20) — target 3 months of expenses
  const monthlyOut = Math.max(params.monthlyExpenses, income * 0.5, 500);
  const emergencyMonths = params.emergencyBalance / monthlyOut;
  const emergencyScore = Math.min(20, Math.round((emergencyMonths / 3) * 20));

  // 4. Recurring Commitments Ratio (max 15) — debt below 20% of income
  const debtRatio = params.debtMonthly / income;
  const commitmentScore =
    debtRatio <= 0.1
      ? 15
      : Math.max(0, Math.round(15 - ((debtRatio - 0.1) / 0.35) * 15));

  // 5. Goal Progress (max 10)
  const activeGoals = params.goals.filter((g) => g.status === 'active');
  const avgGoalPct =
    activeGoals.length > 0
      ? activeGoals.reduce(
          (s, g) => s + Math.min(1, toNum(g.currentAmount) / Math.max(1, toNum(g.targetAmount))),
          0
        ) / activeGoals.length
      : 0.4;
  const goalScore = Math.round(avgGoalPct * 10);

  // 6. Spending Consistency (max 10)
  const consistencyScore = params.transactions.length >= 4 ? 8 : 6;

  const totalScore = Math.min(
    100,
    Math.max(
      10,
      savingsRateScore + budgetScore + emergencyScore + commitmentScore + goalScore + consistencyScore
    )
  );

  return {
    score: totalScore,
    disclaimer: isAr
      ? 'يعكس مؤشر الصحة المالية في ذخيرة معدل الادخار، والالتزام بالميزانية، واحتياطي الطوارئ، والتقدم نحو الأهداف. وهو ليس تقييماً ائتمانياً.'
      : 'THAKHIRA Financial Health Score reflects your savings rate, budget adherence, emergency buffer, and goal momentum. It is not a credit score and does not indicate creditworthiness.',
    factors: isAr
      ? [
          { name: 'معدل الادخار', score: savingsRateScore, max: 25, detail: `تم ادخار ${Math.round(savingsRate * 100)}% من الدخل` },
          { name: 'الالتزام بالميزانية', score: budgetScore, max: 20, detail: `تم استخدام ${Math.round(budgetRatio * 100)}% من الميزانية` },
          { name: 'احتياطي الطوارئ', score: emergencyScore, max: 20, detail: `يغطي ${round2(emergencyMonths)} أشهر` },
          { name: 'التزامات الديون', score: commitmentScore, max: 15, detail: `${Math.round(debtRatio * 100)}% من الدخل في الأقساط` },
          { name: 'تقدم الأهداف', score: goalScore, max: 10, detail: `${activeGoals.length} أهداف نشطة قيد المتابعة` },
          { name: 'انتظام التتبع', score: consistencyScore, max: 10, detail: `${params.transactions.length} معاملة مسجلة` },
        ]
      : [
          { name: 'Savings Rate', score: savingsRateScore, max: 25, detail: `${Math.round(savingsRate * 100)}% of income saved` },
          { name: 'Budget Adherence', score: budgetScore, max: 20, detail: `${Math.round(budgetRatio * 100)}% of budget used` },
          { name: 'Emergency Reserve', score: emergencyScore, max: 20, detail: `${round2(emergencyMonths)} months covered` },
          { name: 'Debt Commitments', score: commitmentScore, max: 15, detail: `${Math.round(debtRatio * 100)}% of income in installments` },
          { name: 'Goal Momentum', score: goalScore, max: 10, detail: `${activeGoals.length} active goals tracked` },
          { name: 'Tracking Consistency', score: consistencyScore, max: 10, detail: `${params.transactions.length} transactions recorded` },
        ],
  };
}

export function buildPlainLanguageConclusions(params: {
  currency: string;
  monthlyIncome: number;
  monthlyExpensesThisMonth: number;
  monthlyExpensesLastMonth: number;
  categoryTotalsThisMonth: Record<string, number>;
  categoryTotalsLastMonth: Record<string, number>;
  safeToSpendMonthly: number;
  minBalanceBuffer: number;
  emergencyBalance: number;
  monthlySubscriptionsCost: number;
  activeSubscriptionCount: number;
  lang?: AppLanguage;
}): Array<{ title: string; detail: string; tone: 'info' | 'success' | 'warning' }> {
  const lang = params.lang ?? 'en';
  const isAr = lang === 'ar';
  const conclusions: Array<{ title: string; detail: string; tone: 'info' | 'success' | 'warning' }> = [];
  const cur = params.currency;

  // 1. Biggest month-over-month category change
  let biggestChangeCat = '';
  let biggestChangePct = 0;
  let biggestDeltaAbs = 0;

  for (const [cat, currAmt] of Object.entries(params.categoryTotalsThisMonth)) {
    const prevAmt = params.categoryTotalsLastMonth[cat] ?? 0;
    if (prevAmt >= 20 && currAmt > 0) {
      const pct = Math.round(((currAmt - prevAmt) / prevAmt) * 100);
      if (Math.abs(pct) >= 10 && Math.abs(currAmt - prevAmt) > biggestDeltaAbs) {
        biggestDeltaAbs = Math.abs(currAmt - prevAmt);
        biggestChangeCat = cat;
        biggestChangePct = pct;
      }
    }
  }

  if (biggestChangeCat) {
    const catDisplay = translateCategory(biggestChangeCat, lang);
    if (biggestChangePct > 0) {
      conclusions.push({
        title: isAr
          ? `ارتفع إنفاق ${catDisplay} بنسبة ${biggestChangePct}%`
          : `${biggestChangeCat} spending is up ${biggestChangePct}%`,
        detail: isAr
          ? `زاد إنفاقك في فئة ${catDisplay} بنسبة ${biggestChangePct}% مقارنة بالشهر الماضي.`
          : `Your ${biggestChangeCat.toLowerCase()} spending increased by ${biggestChangePct}% compared with last month.`,
        tone: 'warning',
      });
    } else {
      conclusions.push({
        title: isAr
          ? `انخفض إنفاق ${catDisplay} بنسبة ${Math.abs(biggestChangePct)}%`
          : `${biggestChangeCat} spending is down ${Math.abs(biggestChangePct)}%`,
        detail: isAr
          ? `أنفقت ${Math.abs(biggestChangePct)}% أقل في فئة ${catDisplay} مقارنة بالشهر الماضي.`
          : `You spent ${Math.abs(biggestChangePct)}% less on ${biggestChangeCat.toLowerCase()} compared with last month.`,
        tone: 'success',
      });
    }
  } else if (params.monthlyExpensesLastMonth > 0 && params.monthlyExpensesThisMonth > 0) {
    const overallPct = Math.round(
      ((params.monthlyExpensesThisMonth - params.monthlyExpensesLastMonth) /
        params.monthlyExpensesLastMonth) *
        100
    );
    conclusions.push({
      title: isAr
        ? overallPct > 0
          ? `ارتفع الإنفاق الشهري بنسبة ${overallPct}%`
          : `انخفض الإنفاق الشهري بنسبة ${Math.abs(overallPct)}%`
        : overallPct > 0
          ? `Monthly spending is up ${overallPct}%`
          : `Monthly spending is down ${Math.abs(overallPct)}%`,
      detail: isAr
        ? overallPct > 0
          ? `إجمالي إنفاقك هذا الشهر أعلى بنسبة ${overallPct}% مقارنة بالشهر الماضي.`
          : `إجمالي إنفاقك هذا الشهر أقل بنسبة ${Math.abs(overallPct)}% مقارنة بالشهر الماضي.`
        : overallPct > 0
          ? `Your overall spending so far this month is ${overallPct}% higher than last month.`
          : `You are spending ${Math.abs(overallPct)}% less overall compared with last month.`,
      tone: overallPct > 10 ? 'warning' : 'success',
    });
  }

  // 2. Practical savings opportunity from top flexible category
  const flexibleCats = ['Dining & Restaurants', 'Shopping', 'Entertainment', 'Subscriptions'];
  let topFlexCat = '';
  let topFlexVal = 0;
  for (const cat of flexibleCats) {
    const val = params.categoryTotalsThisMonth[cat] ?? 0;
    if (val > topFlexVal) {
      topFlexVal = val;
      topFlexCat = cat;
    }
  }
  if (topFlexCat && topFlexVal >= 40) {
    const possibleMonthlySave = Math.max(10, Math.round(topFlexVal * 0.2));
    const flexDisplay = translateCategory(topFlexCat, lang);
    conclusions.push({
      title: isAr
        ? `فرصة سهلة لتوفير ${possibleMonthlySave} ${cur} شهرياً`
        : `Easy way to save ${possibleMonthlySave} ${cur} more each month`,
      detail: isAr
        ? `يمكنك توفير نحو ${possibleMonthlySave} ${cur} شهرياً عبر تقليص مصروفات ${flexDisplay} بنسبة 20%.`
        : `You could save approximately ${possibleMonthlySave} ${cur} more each month by trimming ${topFlexCat.toLowerCase()} expenses by 20%.`,
      tone: 'info',
    });
  }

  // 3. Subscriptions yearly view
  if (params.activeSubscriptionCount > 0 && params.monthlySubscriptionsCost > 0) {
    const yearly = round2(params.monthlySubscriptionsCost * 12);
    conclusions.push({
      title: isAr
        ? `${params.activeSubscriptionCount} اشتراكات نشطة تكلّف ${yearly} ${cur}/سنوياً`
        : `${params.activeSubscriptionCount} active subscriptions cost ${yearly} ${cur}/year`,
      detail: isAr
        ? `تبلغ تكلفة اشتراكاتك المتكررة نحو ${round2(params.monthlySubscriptionsCost)} ${cur} كل شهر.`
        : `Your recurring memberships add up to about ${round2(params.monthlySubscriptionsCost)} ${cur} every month.`,
      tone: 'info',
    });
  }

  // 4. Safe-to-Spend & Emergency cushion
  if (params.monthlyIncome > 0) {
    const monthlyOut = Math.max(params.monthlyExpensesThisMonth, params.monthlyIncome * 0.5, 400);
    const monthsCovered = round2(params.emergencyBalance / monthlyOut);
    if (monthsCovered < 1) {
      conclusions.push({
        title: isAr ? 'عزّز احتياطي الطوارئ الخاص بك' : 'Build your rainy-day cushion',
        detail: isAr
          ? 'يغطي صندوق الطوارئ حالياً أقل من شهر واحد من مصروفاتك. إضافة مبلغ بسيط مع كل راتب تحميك من المفاجآت.'
          : 'Your emergency savings currently covers less than 1 month of expenses. Adding a small amount each payday helps protect you from surprises.',
        tone: 'warning',
      });
    } else {
      conclusions.push({
        title: isAr
          ? `احتياطي الطوارئ يغطي ~${monthsCovered} أشهر`
          : `Emergency cushion covers ~${monthsCovered} months`,
        detail: isAr
          ? `وبعد خصم الفواتير القادمة والرصيد المحمي (${round2(params.minBalanceBuffer)} ${cur})، يتبقى لك ${round2(params.safeToSpendMonthly)} ${cur} للإنفاق هذا الشهر.`
          : `Plus, after upcoming bills and your ${round2(params.minBalanceBuffer)} ${cur} safety buffer, you have ${round2(params.safeToSpendMonthly)} ${cur} left to spend this month.`,
        tone: 'success',
      });
    }
  }

  return conclusions.slice(0, 4);
}


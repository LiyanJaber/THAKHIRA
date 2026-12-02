import type { AppLanguage } from '../i18n/index.ts';
import { translateCategory } from '../i18n/index.ts';

export type QuestionIntent =
  | 'rent_affordability'
  | 'max_rent'
  | 'savings_target'
  | 'income_change'
  | 'overspending_check'
  | 'purchase_affordability'
  | 'safe_to_spend'
  | 'bills_subscriptions'
  | 'goals_debt'
  | 'top_category'
  | 'general';

export type PaymentFrequency = 'monthly' | 'annual' | 'weekly' | 'unknown';

export interface AskSnapshot {
  fullName: string;
  country: string;
  currency: string;
  language?: AppLanguage;
  monthlyIncome: number;
  monthlyExpenses: number;
  monthlyExpensesLastMonth?: number;
  availableBalance: number;
  totalBalance: number;
  totalSavingsBalance?: number;
  safeToSpendToday: number;
  suggestedWeeklyAllowance?: number;
  remainingDaysInMonth?: number;
  emergencyBalance: number;
  minBalanceBuffer?: number;
  monthlySubscriptionsCost: number;
  monthlyDebtInstallments: number;
  monthlyGoalCommitments?: number;
  unpaidBillsTotal: number;
  activeBudgetLimit?: number;
  categoryTotalsThisMonth: Record<string, number>;
  categoryTotalsLastMonth: Record<string, number>;
  goals: Array<{
    title: string;
    current: number;
    target: number;
    targetDate: string;
    monthlyContribution?: number;
  }>;
  debts?: Array<{
    name: string;
    monthlyInstallment: number;
    outstandingBalance: number;
    remainingInstallments: number;
  }>;
  transactionCount: number;
  hasSufficientHistory: boolean;
}

export interface QuestionAnalysis {
  intent: QuestionIntent;
  deterministicAnswer: string;
  structuredBriefForAi: string;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function normalizeDigits(text: string): string {
  return text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

function fmt(amount: number, currency: string): string {
  const rounded = round2(amount);
  const str = Number.isInteger(rounded)
    ? rounded.toLocaleString('en-US')
    : rounded.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${str} ${currency}`;
}

function fmtPct(val: number): string {
  const rounded = Math.round(val * 10) / 10;
  return `${rounded}%`;
}

function parseAmountToken(raw: string): number | null {
  const cleaned = raw.replace(/,/g, '').trim().toLowerCase();
  if (!cleaned) return null;
  const isK = cleaned.endsWith('k');
  const numStr = isK ? cleaned.slice(0, -1) : cleaned;
  const parsed = Number.parseFloat(numStr);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return round2(isK ? parsed * 1000 : parsed);
}

function extractAmounts(text: string): Array<{ value: number; index: number; raw: string }> {
  const normalized = normalizeDigits(text);
  const matches: Array<{ value: number; index: number; raw: string }> = [];
  const regex = /(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?\s*k?\b/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(normalized)) !== null) {
    const val = parseAmountToken(m[0]);
    if (val !== null) {
      matches.push({ value: val, index: m.index, raw: m[0] });
    }
  }
  return matches;
}

function detectFrequency(text: string): PaymentFrequency {
  const q = normalizeDigits(text).toLowerCase();
  if (
    /\b(annual|annually|yearly|per\s+year|a\s+year|\/\s*yr|\/\s*year|every\s+year)\b/.test(q) ||
    /(سنوي|سنوياً|سنويا|بالسنة|في\s+السنة|كل\s+سنة|للسنة)/.test(q)
  ) {
    return 'annual';
  }
  if (
    /\b(weekly|per\s+week|a\s+week|\/\s*wk|\/\s*week|every\s+week)\b/.test(q) ||
    /(أسبوعي|اسبوعي|أسبوعياً|اسبوعياً|بالأسبوع|في\s+الأسبوع|كل\s+أسبوع)/.test(q)
  ) {
    return 'weekly';
  }
  if (
    /\b(monthly|per\s+month|a\s+month|\/\s*mo|\/\s*month|every\s+month)\b/.test(q) ||
    /(شهري|شهرياً|شهريا|بالشهر|في\s+الشهر|كل\s+شهر)/.test(q)
  ) {
    return 'monthly';
  }
  return 'unknown';
}

function extractStatedSalary(text: string): number | null {
  const q = normalizeDigits(text);
  const patterns = [
    /(?:salary|income|paycheck|earn|make)\s+(?:is|of|=|:)?\s*(?:[a-z]{3}\s*)?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k)?/i,
    /(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k)?\s*(?:sar|gbp|usd|eur|aed|kwd|qar|bhd|omr)?\s*(?:monthly\s+)?(?:salary|income)/i,
    /(?:راتبي|الدخل|الراتب)\s*(?:هو|حوالي|تقريباً)?\s*(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k)?/i,
  ];
  for (const pat of patterns) {
    const m = pat.exec(q);
    if (m) {
      const val = parseAmountToken((m[1] || '') + (m[2] || ''));
      if (val !== null && val > 0) return val;
    }
  }
  return null;
}

function extractRentAmount(text: string, statedSalary: number | null): number | null {
  const q = normalizeDigits(text);
  const specificPatterns = [
    /(?:rent|lease|house|apartment|flat|housing)\s*(?:is|of|for|at|costs?)?\s*(?:[a-z]{3}\s*)?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k)?/i,
    /(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k)?\s*(?:sar|gbp|usd|eur|aed|kwd|qar|bhd|omr)?\s*(?:monthly|annual|annually|yearly|weekly|per\s+month|per\s+year)?\s*(?:rent|lease)/i,
    /(?:إيجار|استئجار|شقة|بيت|منزل|سكن)\s*(?:بـ|بقيمة|بمبلغ|هو|مقابل)?\s*(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k)?/i,
  ];
  for (const pat of specificPatterns) {
    const m = pat.exec(q);
    if (m) {
      const val = parseAmountToken((m[1] || '') + (m[2] || ''));
      if (val !== null && val > 0) return val;
    }
  }

  const all = extractAmounts(q);
  if (all.length === 0) return null;
  if (all.length === 1) return all[0].value;

  if (statedSalary !== null) {
    const nonSalary = all.find((a) => Math.abs(a.value - statedSalary) > 0.01);
    if (nonSalary) return nonSalary.value;
  }
  return all[0].value;
}

function hasRentKeywords(text: string): boolean {
  const q = normalizeDigits(text).toLowerCase();
  return (
    /\b(rent|renting|lease|house|apartment|flat|housing|landlord)\b/.test(q) ||
    /(إيجار|ايجار|استئجار|استاجر|أستأجر|شقة|بيت|منزل|سكن)/.test(q)
  );
}

function isMaxRentQuestion(text: string): boolean {
  const q = normalizeDigits(text).toLowerCase();
  if (/\b(what\s+if|if\s+the\s+rent|if\s+rent)\b/.test(q) || /(ماذا\s+لو|ولو)/.test(q)) {
    return false;
  }
  const salary = extractStatedSalary(q);
  if (extractRentAmount(q, salary) !== null) {
    return false;
  }
  return (
    /(how\s+much|what\s+rent|what\s+is\s+(?:a\s+)?(?:good|safe|realistic|max|maximum)|max|maximum|affordable\s+rent).*(rent|housing|apartment|house)/.test(
      q
    ) ||
    /(rent|housing).*(budget|limit|realistically\s+afford|should\s+i\s+pay)/.test(q) ||
    /(كم|ما\s+هو|أقصى|حد).*(إيجار|ايجار|سكن)/.test(q)
  );
}

function detectIntentAndFollowUp(
  question: string,
  chatHistory: Array<{ role: 'user' | 'assistant'; content: string }>
): { intent: QuestionIntent; effectiveText: string; inheritedRentAmount: number | null } {
  const q = normalizeDigits(question).toLowerCase();

  // Direct max-rent question
  if (isMaxRentQuestion(q)) {
    return { intent: 'max_rent', effectiveText: question, inheritedRentAmount: null };
  }

  // Rent affordability question
  if (hasRentKeywords(q)) {
    return { intent: 'rent_affordability', effectiveText: question, inheritedRentAmount: null };
  }

  // Follow-up clarifying frequency or salary on an active rent conversation
  const prevUserMsgs = chatHistory.filter((m) => m.role === 'user').slice(-3);
  const lastRentMsg = [...prevUserMsgs].reverse().find((m) => hasRentKeywords(m.content));
  const looksLikeFollowUp =
    /\b(what\s+if|how\s+about|and\s+if|annual|annually|yearly|monthly|weekly|per\s+year|per\s+month)\b/.test(
      q
    ) || /(ماذا\s+لو|ولو|سنوي|سنوياً|شهري|شهرياً|أسبوعي)/.test(q);

  if (
    lastRentMsg &&
    looksLikeFollowUp &&
    !/(salary|income|save|saving|spend|راتب|دخل|ادخار|توفير|إنفاق|صرف)/.test(q)
  ) {
    const prevSalary = extractStatedSalary(lastRentMsg.content);
    const prevRent = extractRentAmount(lastRentMsg.content, prevSalary);
    return {
      intent: 'rent_affordability',
      effectiveText: question,
      inheritedRentAmount: prevRent,
    };
  }

  // Income / salary change scenario
  if (
    /(salary|income|paycheck|pay|earnings|راتب|راتبي|دخل|دخلي).*(decrease|decreases|drop|drops|cut|fall|falls|lower|reduce|reduced|increase|increases|raise|ينخفض|انخفض|نقص|تراجع|خصم|يزيد|ارتفع)/.test(
      q
    ) ||
    /(decrease|drop|cut|reduce).*(salary|income|pay)/.test(q)
  ) {
    return { intent: 'income_change', effectiveText: question, inheritedRentAmount: null };
  }

  // Overspending check
  if (
    /(spending\s+too\s+much|overspend|overspending|spend\s+a\s+lot|too\s+much\s+money|burning\s+through|أنفق\s+كثيراً|أصرف\s+كثيراً|اصرف\s+كثير|إنفاقي\s+عالي|إسراف)/.test(
      q
    )
  ) {
    return { intent: 'overspending_check', effectiveText: question, inheritedRentAmount: null };
  }

  // Monthly savings feasibility or general saving advice
  if (/\b(save|saving|savings|put\s+aside)\b/.test(q) || /(ادخار|أدخر|ادخر|توفير|أوفر|اوفر)/.test(q)) {
    return { intent: 'savings_target', effectiveText: question, inheritedRentAmount: null };
  }

  // Subscriptions or upcoming bills
  if (
    /\b(subscription|subscriptions|bill|bills|due|upcoming)\b/.test(q) ||
    /(اشتراك|اشتراكات|فاتورة|فواتير|مستحقات)/.test(q)
  ) {
    return { intent: 'bills_subscriptions', effectiveText: question, inheritedRentAmount: null };
  }

  // Safe to spend today/week
  if (
    /\b(safe\s+to\s+spend|spend\s+today|daily\s+budget|this\s+week)\b/.test(q) ||
    /(الحد\s+الآمن|آمن\s+للإنفاق|أصرف\s+اليوم|هذا\s+الأسبوع)/.test(q)
  ) {
    return { intent: 'safe_to_spend', effectiveText: question, inheritedRentAmount: null };
  }

  // Top spending category
  if (
    /(which\s+category|top\s+category|most\s+of\s+my\s+spending|where\s+is\s+my\s+money\s+going)/.test(
      q
    ) || /(أي\s+فئة|أكثر\s+فئة|أين\s+تذهب|معظم\s+مصروفاتي)/.test(q)
  ) {
    return { intent: 'top_category', effectiveText: question, inheritedRentAmount: null };
  }

  // Goals or debts
  if (/\b(goal|goals|debt|debts|loan|loans)\b/.test(q) || /(هدف|أهداف|دين|ديون|قرض|قروض)/.test(q)) {
    return { intent: 'goals_debt', effectiveText: question, inheritedRentAmount: null };
  }

  // General purchase / affordability with a number or affordability verb
  if (
    /\b(afford|buy|purchase|spend|cost|costs)\b/.test(q) ||
    /(أستطيع|استطيع|أقدر|تحمل|شراء|أشتري)/.test(q)
  ) {
    return { intent: 'purchase_affordability', effectiveText: question, inheritedRentAmount: null };
  }

  return { intent: 'general', effectiveText: question, inheritedRentAmount: null };
}

function buildExpensesCaveat(s: AskSnapshot, isAr: boolean): string {
  const cur = s.currency;
  if (s.monthlyExpenses === 0 && s.transactionCount === 0) {
    return isAr
      ? `ملاحظة مهمة: حسابك يُظهر 0 ${cur} مصروفات مسجّلة هذا الشهر لأنك لم تسجّل معاملات إنفاق بعد — وهذا لا يعني عدم وجود مصاريف معيشية فعلية (مثل الطعام والمواصلات والمرافق).`
      : `Important missing data: your THAKHIRA log shows ${fmt(0, cur)} in recorded expense transactions because no spending has been logged yet — that does not mean you have zero living expenses (groceries, utilities, transport, etc. still count).`;
  }
  return '';
}

function analyzeRentAffordability(params: {
  question: string;
  inheritedRentAmount: number | null;
  s: AskSnapshot;
  bills: Array<{ title: string; amount: number; dueDate: string; isPaid: boolean }>;
  isAr: boolean;
}): QuestionAnalysis {
  const { question, inheritedRentAmount, s, bills, isAr } = params;
  const cur = s.currency;
  const statedSalary = extractStatedSalary(question);
  const effectiveIncome = statedSalary !== null ? statedSalary : s.monthlyIncome;
  const usingHypotheticalSalary =
    statedSalary !== null && Math.abs(statedSalary - s.monthlyIncome) > 0.01;
  const rentAmount = extractRentAmount(question, statedSalary) ?? inheritedRentAmount;
  const freq = detectFrequency(question);

  const goalsMonthly = s.monthlyGoalCommitments ?? 0;
  const debtMonthly = s.monthlyDebtInstallments;
  const subsMonthly = s.monthlySubscriptionsCost;
  const unpaidBills = bills.filter((b) => !b.isPaid);
  const unpaidBillsTotal = s.unpaidBillsTotal;
  const fixedNonBillMonthly = round2(debtMonthly + subsMonthly + goalsMonthly);
  const zeroLoggedExpenses = s.monthlyExpenses === 0 && s.transactionCount === 0;

  if (rentAmount === null || rentAmount <= 0) {
    return analyzeMaxRent({ s, bills, isAr });
  }

  // Case 1: Frequency not specified (e.g., "Can I rent a house for 5000?")
  if (freq === 'unknown') {
    const monthlyIfMonthly = rentAmount;
    const monthlyIfAnnual = round2(rentAmount / 12);
    const shareMonthly = effectiveIncome > 0 ? round2((monthlyIfMonthly / effectiveIncome) * 100) : 100;
    const shareAnnual = effectiveIncome > 0 ? round2((monthlyIfAnnual / effectiveIncome) * 100) : 100;
    const leftIfMonthly = round2(effectiveIncome - monthlyIfMonthly);
    const leftIfAnnual = round2(effectiveIncome - monthlyIfAnnual);
    const safeCeiling = round2(effectiveIncome * 0.3);

    const answer = isAr
      ? `إمكانية استئجار منزل بمبلغ ${fmt(rentAmount, cur)} تعتمد على ما إذا كان هذا المبلغ **شهرياً أم سنوياً**:

• **إذا كان الإيجار ${fmt(rentAmount, cur)} شهرياً:** **لا، غير مستدام مالياً.** سيستهلك ${fmtPct(shareMonthly)} من دخلك الشهري (${fmt(effectiveIncome, cur)})، ولن يتبقّ شيء (${fmt(leftIfMonthly, cur)}) لفواتيرك غير المدفوعة (${fmt(unpaidBillsTotal, cur)}) أو هدفك الادخاري (${fmt(goalsMonthly, cur)}/شهر) أو مصاريف المعيشة.
• **إذا كان الإيجار ${fmt(rentAmount, cur)} سنوياً:** يعادل **${fmt(monthlyIfAnnual, cur)}/شهرياً** (${fmtPct(shareAnnual)} من دخلك)، ويتبقى **${fmt(leftIfAnnual, cur)}/شهرياً** قبل الالتزامات — وهو مريح من حيث الدخل الشهري، لكن دفعه كاملاً دفعة واحدة يتجاوز رصيدك المتاح حالياً (${fmt(s.availableBalance, cur)}).

${buildExpensesCaveat(s, true)}
هل المبلغ (${fmt(rentAmount, cur)}) إيجار **شهري أم سنوي**، وهل يشمل فواتير المرافق؟`
      : `Whether ${fmt(rentAmount, cur)} is affordable depends on whether that rent is **monthly or annual**:

• **If ${fmt(rentAmount, cur)} is monthly:** **No — it is not financially sustainable.** It would consume ${fmtPct(shareMonthly)} of your ${fmt(effectiveIncome, cur)} monthly income, leaving ${fmt(leftIfMonthly, cur)} before your upcoming unpaid bills (${fmt(unpaidBillsTotal, cur)}), active savings goal (${fmt(goalsMonthly, cur)}/month), debt (${fmt(debtMonthly, cur)}), and everyday living costs.
• **If ${fmt(rentAmount, cur)} is annual:** That equals **${fmt(monthlyIfAnnual, cur)}/month** (${fmtPct(shareAnnual)} of your monthly income), leaving **${fmt(leftIfAnnual, cur)}/month** before other expenses — realistic on your income, though paying ${fmt(rentAmount, cur)} upfront as one lump sum exceeds your current main balance (${fmt(s.availableBalance, cur)}).

${buildExpensesCaveat(s, false)}
Quick clarification: is ${fmt(rentAmount, cur)} **monthly or annual**, and does it include utilities? (For reference, a realistic housing target on ${fmt(effectiveIncome, cur)}/month is usually around **${fmt(round2(effectiveIncome * 0.25), cur)}–${fmt(safeCeiling, cur)}/month**.)`;

    const brief = [
      `Intent: Rent affordability with MISSING payment frequency (monthly vs annual).`,
      `Proposed rent amount: ${fmt(rentAmount, cur)}.`,
      `Monthly income used: ${fmt(effectiveIncome, cur)} (recorded income: ${fmt(s.monthlyIncome, cur)}).`,
      `If monthly: ${fmtPct(shareMonthly)} of income, remaining ${fmt(leftIfMonthly, cur)} -> unsustainable.`,
      `If annual: ${fmt(monthlyIfAnnual, cur)}/mo (${fmtPct(shareAnnual)} of income), remaining ${fmt(leftIfAnnual, cur)}/mo -> income-affordable, upfront lump-sum (${fmt(rentAmount, cur)}) exceeds main available balance (${fmt(s.availableBalance, cur)}) and total balance (${fmt(s.totalBalance, cur)}).`,
      `Recorded commitments: unpaid upcoming bills=${fmt(unpaidBillsTotal, cur)} (${unpaidBills.length} bills), goal=${fmt(goalsMonthly, cur)}/mo, debt=${fmt(debtMonthly, cur)}/mo, subscriptions=${fmt(subsMonthly, cur)}/mo, emergency reserve=${fmt(s.emergencyBalance, cur)}.`,
      zeroLoggedExpenses
        ? `Missing data: 0 recorded expense transactions; do NOT assume zero actual living expenses.`
        : `Recorded expenses this month: ${fmt(s.monthlyExpenses, cur)}.`,
      `Must ask whether rent is monthly or annual (and whether utilities are included).`,
    ].join('\n');

    return { intent: 'rent_affordability', deterministicAnswer: answer, structuredBriefForAi: brief };
  }

  // Case 2: Frequency is known (monthly, annual, or weekly)
  const monthlyRent =
    freq === 'annual'
      ? round2(rentAmount / 12)
      : freq === 'weekly'
        ? round2((rentAmount * 52) / 12)
        : rentAmount;

  const sharePct = effectiveIncome > 0 ? round2((monthlyRent / effectiveIncome) * 100) : 100;
  const remainingAfterRent = round2(effectiveIncome - monthlyRent);
  const remainingAfterRentAndKnownMonthly = round2(
    remainingAfterRent - fixedNonBillMonthly - s.monthlyExpenses
  );
  const remainingIfBillsAreMonthly = round2(remainingAfterRentAndKnownMonthly - unpaidBillsTotal);
  const conservativeGuidelineMax = round2(effectiveIncome * 0.3);

  const freqLabelEn =
    freq === 'annual' ? 'annually' : freq === 'weekly' ? 'weekly' : 'monthly';
  const freqLabelAr =
    freq === 'annual' ? 'سنوياً' : freq === 'weekly' ? 'أسبوعياً' : 'شهرياً';

  const incomeNoteEn = usingHypotheticalSalary
    ? `Using your stated salary of ${fmt(effectiveIncome, cur)}/month (your recorded THAKHIRA income is ${fmt(s.monthlyIncome, cur)})`
    : `On your recorded monthly income of ${fmt(effectiveIncome, cur)}`;
  const incomeNoteAr = usingHypotheticalSalary
    ? `بافتراض الراتب المذكور (${fmt(effectiveIncome, cur)}/شهرياً)، علماً أن دخلك المسجل في ذخيرة هو ${fmt(s.monthlyIncome, cur)}`
    : `بناءً على دخلك الشهري المسجل (${fmt(effectiveIncome, cur)})`;

  let verdictEn = '';
  let verdictAr = '';
  let recEn = '';
  let recAr = '';

  if (effectiveIncome <= 0) {
    verdictEn = `I can't confirm this rent is affordable because your recorded monthly income is ${fmt(0, cur)}.`;
    verdictAr = `لا يمكن تأكيد القدرة على تحمل هذا الإيجار لأن دخلك الشهري المسجل هو ${fmt(0, cur)}.`;
    recEn = `Add your expected monthly income in THAKHIRA or share your monthly salary so I can calculate what percentage ${fmt(monthlyRent, cur)}/month represents.`;
    recAr = `أضف دخلك الشهري في ذخيرة أو أخبرني براتبك الشهري لأحسب لك نسبة الإيجار بدقة.`;
  } else if (monthlyRent >= effectiveIncome) {
    verdictEn = `**No — ${fmt(rentAmount, cur)} ${freqLabelEn} is not financially sustainable.** It takes **${fmtPct(sharePct)}** of your ${fmt(effectiveIncome, cur)} monthly income, leaving **${fmt(remainingAfterRent, cur)}** for everything else.`;
    verdictAr = `**لا — إيجار ${fmt(rentAmount, cur)} ${freqLabelAr} غير مستدام مالياً.** سيستهلك **${fmtPct(sharePct)}** من راتبك الشهري (${fmt(effectiveIncome, cur)})، ولا يتبقى سوى **${fmt(remainingAfterRent, cur)}** لبقية احتياجاتك.`;
    recEn = `A healthy housing ceiling on ${fmt(effectiveIncome, cur)}/month is typically around **${fmt(round2(effectiveIncome * 0.25), cur)}–${fmt(conservativeGuidelineMax, cur)}/month** (25%–30% of income) so you still have room for food, utilities, your ${fmt(unpaidBillsTotal, cur)} in upcoming bills, and your ${fmt(goalsMonthly, cur)}/month savings goal. Consider lower-cost housing, splitting rent with a roommate, or looking for an annual rate around ${fmt(round2(conservativeGuidelineMax * 12), cur)}/year or less.`;
    recAr = `النطاق الآمن للإيجار مع دخل ${fmt(effectiveIncome, cur)} يكون عادة بين **${fmt(round2(effectiveIncome * 0.25), cur)} و${fmt(conservativeGuidelineMax, cur)} شهرياً** (25%–30% من الدخل) لتغطية الطعام والمرافق والفواتير القادمة (${fmt(unpaidBillsTotal, cur)}) وهدفك الادخاري (${fmt(goalsMonthly, cur)}/شهر). يُفضّل البحث عن سكن بتكلفة أقل أو مشاركة السكن.`;
  } else if (sharePct > 35 || remainingAfterRentAndKnownMonthly <= 0) {
    verdictEn = `**That would stretch your budget too thin.** ${fmt(rentAmount, cur)} ${freqLabelEn} (${fmt(monthlyRent, cur)}/month) uses **${fmtPct(sharePct)}** of your income (${fmt(effectiveIncome, cur)}), leaving **${fmt(remainingAfterRent, cur)}/month** before bills, savings, and everyday expenses.`;
    verdictAr = `**هذا الإيجار سيضغط ميزانيتك بشكل حاد.** مبلغ ${fmt(rentAmount, cur)} ${freqLabelAr} (${fmt(monthlyRent, cur)}/شهرياً) يستهلك **${fmtPct(sharePct)}** من دخلك (${fmt(effectiveIncome, cur)})، ولا يترك إلا **${fmt(remainingAfterRent, cur)}/شهرياً** قبل الفواتير والادخار والمصاريف اليومية.`;
    recEn = `Try to keep monthly rent closer to **${fmt(conservativeGuidelineMax, cur)}/month** (~30% of income), or confirm whether utilities are included and how much of your ${fmt(unpaidBillsTotal, cur)} in upcoming unpaid bills repeats every month before committing.`;
    recAr = `حاول إبقاء الإيجار قريباً من **${fmt(conservativeGuidelineMax, cur)} شهرياً** (~30% من الدخل)، وتحقق مما إذا كانت المرافق مشمولة وكم يتكرر شهرياً من فواتيرك الحالية (${fmt(unpaidBillsTotal, cur)}) قبل الالتزام.`;
  } else {
    // Realistic on monthly cash flow (e.g. 5,000 SAR annually = 416.67 SAR/month = 8.3%)
    const lumpSumWarningEn =
      freq === 'annual' && s.availableBalance < rentAmount
        ? ` One important cash-flow check: if the landlord requires the full **${fmt(rentAmount, cur)}** upfront, your current main account balance (**${fmt(s.availableBalance, cur)}**, total across all accounts **${fmt(s.totalBalance, cur)}**) cannot cover it in one payment right now—especially with **${fmt(unpaidBillsTotal, cur)}** in unpaid upcoming bills.`
        : '';
    const lumpSumWarningAr =
      freq === 'annual' && s.availableBalance < rentAmount
        ? ` تنبيه مهم للسيولة: إذا اشترط المؤجر سداد كامل مبلغ **${fmt(rentAmount, cur)}** دفعة واحدة مقدماً، فإن رصيدك الرئيسي الحالي (**${fmt(s.availableBalance, cur)}**، وإجمالي حساباتك **${fmt(s.totalBalance, cur)}**) لا يكفي لدفعها الآن خصوصاً مع وجود **${fmt(unpaidBillsTotal, cur)}** فواتير غير مدفوعة.`
        : '';

    verdictEn = `**Yes, on your monthly income it is very affordable.** ${fmt(rentAmount, cur)} ${freqLabelEn} works out to **${fmt(monthlyRent, cur)}/month** — only **${fmtPct(sharePct)}** of your ${fmt(effectiveIncome, cur)} monthly income.${lumpSumWarningEn}`;
    verdictAr = `**نعم، من حيث دخلك الشهري يُعدّ هذا الإيجار مريحاً جداً.** مبلغ ${fmt(rentAmount, cur)} ${freqLabelAr} يعادل **${fmt(monthlyRent, cur)}/شهرياً** — أي **${fmtPct(sharePct)}** فقط من دخلك الشهري (${fmt(effectiveIncome, cur)}).${lumpSumWarningAr}`;

    recEn =
      freq === 'annual' && s.availableBalance < rentAmount
        ? `Check if you can pay in monthly or quarterly installments (${fmt(monthlyRent, cur)}/month), clear or budget for your ${fmt(unpaidBillsTotal, cur)} in upcoming bills first, and make sure you know whether utilities are extra.`
        : `Verify whether utilities are included and leave buffer in the remaining ${fmt(remainingAfterRentAndKnownMonthly, cur)}/month for groceries, transport, and any recurring bills.`;
    recAr =
      freq === 'annual' && s.availableBalance < rentAmount
        ? `تحقق من إمكانية السداد على دفعات شهرية أو ربع سنوية (${fmt(monthlyRent, cur)}/شهر)، ورتّب سداد الفواتير القادمة (${fmt(unpaidBillsTotal, cur)}) أولاً مع التأكد مما إذا كانت المرافق مشمولة.`
        : `تأكد مما إذا كانت فواتير الماء والكهرباء مشمولة، واحتفظ بهامش من المبلغ المتبقي (${fmt(remainingAfterRentAndKnownMonthly, cur)}/شهر) لمصاريف الطعام والمواصلات والفواتير.`;
  }

  const knownLinesEn: string[] = [];
  knownLinesEn.push(`• ${incomeNoteEn}, **${fmt(monthlyRent, cur)}/month** leaves **${fmt(remainingAfterRent, cur)}/month** after rent alone.`);
  if (fixedNonBillMonthly > 0 || s.monthlyExpenses > 0) {
    knownLinesEn.push(
      `• After active obligations (${fmt(goalsMonthly, cur)} goal, ${fmt(debtMonthly, cur)} debt, ${fmt(subsMonthly, cur)} subscriptions${s.monthlyExpenses > 0 ? `, ${fmt(s.monthlyExpenses, cur)} logged expenses` : ''}), **${fmt(remainingAfterRentAndKnownMonthly, cur)}/month** remains.`
    );
  }
  if (unpaidBillsTotal > 0) {
    knownLinesEn.push(
      `• You also have **${fmt(unpaidBillsTotal, cur)}** in unpaid bills due soon against **${fmt(s.availableBalance, cur)}** in your main account (plus **${fmt(s.emergencyBalance, cur)}** in emergency savings).${effectiveIncome > 0 && remainingIfBillsAreMonthly < 0 ? ` If those bills recur monthly alongside this rent, monthly outflow would exceed income by **${fmt(Math.abs(remainingIfBillsAreMonthly), cur)}**.` : ''}`
    );
  }

  const knownLinesAr: string[] = [];
  knownLinesAr.push(`• ${incomeNoteAr}، يتبقّى **${fmt(remainingAfterRent, cur)}/شهرياً** بعد الإيجار (${fmt(monthlyRent, cur)}/شهرياً).`);
  if (fixedNonBillMonthly > 0 || s.monthlyExpenses > 0) {
    knownLinesAr.push(
      `• بعد خصم الالتزامات الجارية (${fmt(goalsMonthly, cur)} للهدف الادخاري، ${fmt(debtMonthly, cur)} أقساط ديون، ${fmt(subsMonthly, cur)} اشتراكات${s.monthlyExpenses > 0 ? `، ${fmt(s.monthlyExpenses, cur)} مصروفات مسجلة` : ''}) يتبقى **${fmt(remainingAfterRentAndKnownMonthly, cur)}/شهرياً**.`
    );
  }
  if (unpaidBillsTotal > 0) {
    knownLinesAr.push(
      `• لديك أيضاً **${fmt(unpaidBillsTotal, cur)}** فواتير قادمة غير مدفوعة مقابل **${fmt(s.availableBalance, cur)}** في رصيد الحساب الرئيسي (و**${fmt(s.emergencyBalance, cur)}** في احتياطي الطوارئ).${effectiveIncome > 0 && remainingIfBillsAreMonthly < 0 ? ` وإذا كانت هذه الفواتير تتكرر شهرياً مع هذا الإيجار فسيحدث عجز شهري قدره **${fmt(Math.abs(remainingIfBillsAreMonthly), cur)}**.` : ''}`
    );
  }

  const missingEn = zeroLoggedExpenses
    ? `Missing info: ${fmt(0, cur)} in expense transactions are logged so far (groceries, utilities, transport aren't tracked yet), and utilities/payment schedule aren't specified.`
    : `Also confirm whether utilities, maintenance, or a security deposit are extra.`;
  const missingAr = zeroLoggedExpenses
    ? `بيانات غير مكتملة: لم تسجّل مصروفات معيشية بعد (${fmt(0, cur)} مسجّلة، وهو لا يعني غياب مصاريف الطعام والمواصلات)، ولم يُذكر هل المرافق مشمولة أم لا.`
    : `يُستحسن التأكد مما إذا كانت المرافق أو رسوم التأمين إضافية.`;

  const answer = isAr
    ? `${verdictAr}\n\n${knownLinesAr.join('\n')}\n\n${missingAr}\n\n**التوصية:** ${recAr}`
    : `${verdictEn}\n\n${knownLinesEn.join('\n')}\n\n${missingEn}\n\n**Recommendation:** ${recEn}`;

  const brief = [
    `Intent: Rent affordability (${freqLabelEn}).`,
    `Proposed rent: ${fmt(rentAmount, cur)} ${freqLabelEn} -> monthly equivalent ${fmt(monthlyRent, cur)}/mo (${fmtPct(sharePct)} of ${fmt(effectiveIncome, cur)} income).`,
    `Remaining after rent alone: ${fmt(remainingAfterRent, cur)}/mo.`,
    `Remaining after rent + recorded goal (${fmt(goalsMonthly, cur)}) + debt (${fmt(debtMonthly, cur)}) + subs (${fmt(subsMonthly, cur)}) + logged expenses (${fmt(s.monthlyExpenses, cur)}): ${fmt(remainingAfterRentAndKnownMonthly, cur)}/mo.`,
    `Main available balance (distinct from income!): ${fmt(s.availableBalance, cur)}; total balance: ${fmt(s.totalBalance, cur)}; emergency reserve: ${fmt(s.emergencyBalance, cur)}.`,
    `Upcoming unpaid bills (next 30d): ${fmt(unpaidBillsTotal, cur)} across ${unpaidBills.length} bill(s).`,
    zeroLoggedExpenses
      ? `CRITICAL: Monthly recorded expenses are 0 — explicitly state this does NOT mean zero living costs.`
      : `Recorded monthly expenses: ${fmt(s.monthlyExpenses, cur)}.`,
    freq === 'annual' && s.availableBalance < rentAmount
      ? `Cash-flow check: Monthly equivalent is affordable, but single upfront lump sum (${fmt(rentAmount, cur)}) exceeds available balance (${fmt(s.availableBalance, cur)}).`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  return { intent: 'rent_affordability', deterministicAnswer: answer, structuredBriefForAi: brief };
}

function analyzeMaxRent(params: {
  s: AskSnapshot;
  bills: Array<{ title: string; amount: number; dueDate: string; isPaid: boolean }>;
  isAr: boolean;
}): QuestionAnalysis {
  const { s, isAr } = params;
  const cur = s.currency;
  const income = s.monthlyIncome;
  const goals = s.monthlyGoalCommitments ?? 0;
  const fixedCommitments = round2(s.monthlyDebtInstallments + s.monthlySubscriptionsCost + goals);
  const conservativeMonthly = round2(Math.max(0, income * 0.25));
  const standardMaxMonthly = round2(Math.max(0, income * 0.3));
  const conservativeAnnual = round2(conservativeMonthly * 12);
  const standardMaxAnnual = round2(standardMaxMonthly * 12);
  const remainingAt30 = round2(income - standardMaxMonthly - fixedCommitments);
  const remainingAt25 = round2(income - conservativeMonthly - fixedCommitments);
  const zeroLogged = s.monthlyExpenses === 0 && s.transactionCount === 0;

  if (income <= 0) {
    const answer = isAr
      ? `لا يمكنني تحديد حد إيجار واقعي بدقة الآن لأن دخلك الشهري المسجل في ذخيرة هو ${fmt(0, cur)}. أضف مصدر دخلك الشهري أو أخبرني بقيمة راتبك الشهري، وسأحسب لك السقف المناسب فوراً.`
      : `I can't calculate a realistic rent ceiling yet because your recorded monthly income in THAKHIRA is ${fmt(0, cur)}. Add your salary in Income or tell me your monthly income and I'll calculate an exact range.`;
    return {
      intent: 'max_rent',
      deterministicAnswer: answer,
      structuredBriefForAi: 'Intent: Max affordable rent, but recorded monthlyIncome is 0. Ask for monthly income.',
    };
  }

  const answer = isAr
    ? `بناءً على دخلك الشهري المسجل (**${fmt(income, cur)}**)، يمكنك بشكل واقعي استهداف إيجار يتراوح بين **${fmt(conservativeMonthly, cur)} و${fmt(standardMaxMonthly, cur)} شهرياً** (أي ما يعادل **${fmt(conservativeAnnual, cur)} إلى ${fmt(standardMaxAnnual, cur)} سنوياً**).

• **كيف حُسب النطاق:** القاعدة العملية المتوازنة هي تخصيص 25%–30% من الدخل للسكن؛ عند 25% (${fmt(conservativeMonthly, cur)}) يتبقى لك **${fmt(remainingAt25, cur)}/شهرياً** بعد التزاماتك المسجلة (${fmt(fixedCommitments, cur)} للهدف الادخاري والديون والاشتراكات)، وعند 30% (${fmt(standardMaxMonthly, cur)}) يتبقى **${fmt(remainingAt30, cur)}/شهرياً**.
• **وضع السيولة الحالي:** لديك حالياً **${fmt(s.unpaidBillsTotal, cur)}** فواتير قادمة غير مدفوعة مقابل **${fmt(s.availableBalance, cur)}** في رصيد الحساب الرئيسي (و**${fmt(s.emergencyBalance, cur)}** في احتياطي الطوارئ).
• **معلومة مهمة مفقودة:** ${zeroLogged ? `لا توجد مصروفات معيشية مسجّلة حتى الآن (${fmt(0, cur)})، لذا يجب أن يكفي المبلغ المتبقي بعد الإيجار لتغطية الطعام والمواصلات والمرافق والوقود.` : `مصروفاتك المسجلة هذا الشهر حالياً ${fmt(s.monthlyExpenses, cur)}.`}

**التوصية:** استهدف الإيجار الأقرب إلى **${fmt(conservativeMonthly, cur)}/شهرياً** خاصة إذا لم يشمل المرافق، وسجّل فواتيرك الثابتة المتكررة ومصاريفك اليومية قبل رفع السقف إلى ${fmt(standardMaxMonthly, cur)}/شهرياً.`
    : `On your recorded monthly income of **${fmt(income, cur)}**, a realistic rent range is **${fmt(conservativeMonthly, cur)} to ${fmt(standardMaxMonthly, cur)} per month** (or **${fmt(conservativeAnnual, cur)} to ${fmt(standardMaxAnnual, cur)} per year**).

• **How this works:** Using the standard 25%–30% housing guideline (an estimate, not a guarantee), keeping rent at 25% (**${fmt(conservativeMonthly, cur)}/month**) leaves **${fmt(remainingAt25, cur)}/month** after your ${fmt(fixedCommitments, cur)} in recorded monthly commitments (${fmt(goals, cur)} goal, ${fmt(s.monthlyDebtInstallments, cur)} debt, ${fmt(s.monthlySubscriptionsCost, cur)} subscriptions). At 30% (**${fmt(standardMaxMonthly, cur)}/month**), **${fmt(remainingAt30, cur)}/month** remains for everything else.
• **Short-term cash check:** You currently have **${fmt(s.unpaidBillsTotal, cur)}** in unpaid upcoming bills against **${fmt(s.availableBalance, cur)}** in your main account (plus **${fmt(s.emergencyBalance, cur)}** in emergency savings), so be cautious with upfront deposits.
• **What's missing:** ${zeroLogged ? `Your transaction log currently shows ${fmt(0, cur)} in monthly expenses — that doesn't mean zero living costs, so groceries, utilities, and transport must still fit comfortably inside the remaining ${fmt(remainingAt25, cur)}–${fmt(remainingAt30, cur)}.` : `Your logged spending this month is ${fmt(s.monthlyExpenses, cur)}, so verify whether utilities or transport push you near that remainder.`}

**Recommendation:** Aim closer to **${fmt(conservativeMonthly, cur)}/month** (around **${fmt(conservativeAnnual, cur)}/year**) unless utilities are included and your recurring living expenses fit well below ${fmt(remainingAt30, cur)}/month.`;

  const brief = [
    `Intent: Maximum realistic affordable rent.`,
    `Monthly income: ${fmt(income, cur)}.`,
    `25%-30% housing benchmark (rule of thumb): ${fmt(conservativeMonthly, cur)}-${fmt(standardMaxMonthly, cur)}/mo (${fmt(conservativeAnnual, cur)}-${fmt(standardMaxAnnual, cur)}/yr).`,
    `Recorded monthly commitments: goal=${fmt(goals, cur)}, debt=${fmt(s.monthlyDebtInstallments, cur)}, subscriptions=${fmt(s.monthlySubscriptionsCost, cur)} (total ${fmt(fixedCommitments, cur)}).`,
    `Remaining after 25% rent + commitments: ${fmt(remainingAt25, cur)}/mo. Remaining after 30% rent + commitments: ${fmt(remainingAt30, cur)}/mo.`,
    `Cash check: main balance=${fmt(s.availableBalance, cur)}, upcoming unpaid bills=${fmt(s.unpaidBillsTotal, cur)}, emergency=${fmt(s.emergencyBalance, cur)}.`,
    zeroLogged ? `Zero logged expense transactions: explicitly remind user living expenses still need room.` : `Logged monthly expenses: ${fmt(s.monthlyExpenses, cur)}.`,
  ].join('\n');

  return { intent: 'max_rent', deterministicAnswer: answer, structuredBriefForAi: brief };
}

function analyzeSavingsTarget(params: {
  question: string;
  s: AskSnapshot;
  isAr: boolean;
}): QuestionAnalysis {
  const { question, s, isAr } = params;
  const cur = s.currency;
  const amounts = extractAmounts(question);
  const statedSalary = extractStatedSalary(question);
  const income = statedSalary ?? s.monthlyIncome;
  const targetAmount =
    amounts.find((a) => statedSalary === null || Math.abs(a.value - statedSalary) > 0.01)?.value ??
    null;

  const goalsMonthly = s.monthlyGoalCommitments ?? 0;
  const fixedNonBill = round2(s.monthlyDebtInstallments + s.monthlySubscriptionsCost);
  const zeroLogged = s.monthlyExpenses === 0 && s.transactionCount === 0;

  if (targetAmount === null || targetAmount <= 0) {
    // General "How can I save more without cutting essentials?"
    const target20 = round2(income * 0.2);
    const gapTo20 = round2(Math.max(0, target20 - goalsMonthly));
    const sortedCats = Object.entries(s.categoryTotalsThisMonth).sort((a, b) => b[1] - a[1]);
    const topDiscretionary = sortedCats.find(
      ([cat]) => !['Rent', 'Utilities', 'Bills', 'Healthcare', 'Debt'].includes(cat)
    );

    const answer = isAr
      ? `أفضل طريقة لزيادة ادخارك على دخل **${fmt(income, cur)}** دون المساس بالأساسيات هي حجز الادخار فور نزول الراتب وضبط التزاماتك القادمة أولاً:

• **وضعك الحالي:** تدخر حالياً وفق خطة هدفك **${fmt(goalsMonthly, cur)}/شهرياً** (${fmtPct(income > 0 ? (goalsMonthly / income) * 100 : 0)} من الدخل)، ولديك احتياطي طوارئ **${fmt(s.emergencyBalance, cur)}**. الوصول إلى هدف 20% (**${fmt(target20, cur)}/شهرياً**) يعني زيادة الادخار بمقدار **${fmt(gapTo20, cur)}/شهرياً** إذا سمحت مصروفاتك الفعلية بذلك.
• **أولوية السيولة هذا الشهر:** لديك **${fmt(s.unpaidBillsTotal, cur)}** فواتير غير مدفوعة مقابل **${fmt(s.availableBalance, cur)}** في حسابك الرئيسي، لذلك يجب تغطية الفواتير الأساسية قبل تحويل مدخرات إضافية.
• **ما الذي ينقصنا لنعطيك رقماً أدق؟** ${zeroLogged ? `لم تُسجّل مصروفات معيشية بعد في ذخيرة؛ تسجيل مصاريف الطعام والمواصلات والترفيه لمدة أسبوعين سيكشف فوراً أين يمكنك توفير مبلغ إضافي دون المساس بالأساسيات.` : topDiscretionary ? `أعلى فئة غير أساسية لديك هذا الشهر هي **${translateCategory(topDiscretionary[0], 'ar')}** (${fmt(topDiscretionary[1], cur)}) — خفضها بنسبة 15%–20% يوفر نحو **${fmt(round2(topDiscretionary[1] * 0.15), cur)}–${fmt(round2(topDiscretionary[1] * 0.2), cur)}/شهرياً**.` : `اشتراكاتك المسجلة تكلف **${fmt(s.monthlySubscriptionsCost, cur)}/شهرياً**، ومراجعتها بداية سهلة.`}

**التوصية:** سدّد الفواتير القادمة أولاً، وسجّل مصاريفك الأسبوعية، ثم فعّل تحويلاً تلقائياً صغيراً (مثلاً +100 إلى +250 ${cur}) عند استلام الراتب إلى حساب الادخار أو الطوارئ.`
      : `On your **${fmt(income, cur)}** monthly income, you can raise savings safely without cutting essentials by locking in payday transfers once your bills and real living costs are clear:

• **Where your savings stand:** Your active goal sets aside **${fmt(goalsMonthly, cur)}/month** (${fmtPct(income > 0 ? (goalsMonthly / income) * 100 : 0)} of income), and your emergency reserve is **${fmt(s.emergencyBalance, cur)}**. Reaching a 20% target (**${fmt(target20, cur)}/month**) would mean adding **${fmt(gapTo20, cur)}/month**.
• **Immediate priority:** You currently have **${fmt(s.unpaidBillsTotal, cur)}** in unpaid upcoming bills against **${fmt(s.availableBalance, cur)}** in your main account, so covering those upcoming bills comes before extra transfers.
• **Where the extra room comes from:** ${zeroLogged ? `You have ${fmt(0, cur)} in logged expense transactions right now, so I can't pinpoint non-essential leaks yet. Logging 2 weeks of food, delivery, shopping, and transport spending will show exactly what can be trimmed safely.` : topDiscretionary ? `Your largest discretionary category this month is **${topDiscretionary[0]}** (${fmt(topDiscretionary[1], cur)}) — trimming it by 15%–20% frees roughly **${fmt(round2(topDiscretionary[1] * 0.15), cur)}–${fmt(round2(topDiscretionary[1] * 0.2), cur)}/month** without touching essentials.` : `Reviewing your **${fmt(s.monthlySubscriptionsCost, cur)}/month** in subscriptions is a quick win without affecting necessities.`}

**Recommendation:** Clear your ${fmt(s.unpaidBillsTotal, cur)} upcoming bills, track everyday non-essential spending for two weeks, and automate a modest increase on payday instead of waiting to save what's left at month-end.`;

    return {
      intent: 'savings_target',
      deterministicAnswer: answer,
      structuredBriefForAi: `Intent: General advice to save more without cutting essentials.\nIncome=${fmt(income, cur)}, activeGoal=${fmt(goalsMonthly, cur)}/mo, 20% target=${fmt(target20, cur)}, emergency=${fmt(s.emergencyBalance, cur)}, unpaidBills=${fmt(s.unpaidBillsTotal, cur)}, mainBalance=${fmt(s.availableBalance, cur)}, loggedExpenses=${fmt(s.monthlyExpenses, cur)}, subs=${fmt(s.monthlySubscriptionsCost, cur)}.`,
    };
  }

  // Specific monthly savings target (e.g., "Can I save 1,000 SAR every month?")
  const pctOfIncome = income > 0 ? round2((targetAmount / income) * 100) : 100;
  const leftIfStandalone = round2(income - targetAmount - fixedNonBill - s.monthlyExpenses);
  const leftIfPlusExistingGoal = round2(leftIfStandalone - goalsMonthly);
  const leftAfterBillsToo = round2(leftIfStandalone - s.unpaidBillsTotal);

  let answer = '';
  if (income <= 0) {
    answer = isAr
      ? `لا يمكن تقييم ادخار **${fmt(targetAmount, cur)} شهرياً** حالياً لأن دخلك الشهري المسجل هو ${fmt(0, cur)}. أضف دخلك الشهري لنحسب المبلغ المتبقي بعد الادخار.`
      : `I can't evaluate saving **${fmt(targetAmount, cur)}/month** yet because your recorded monthly income is ${fmt(0, cur)}.`;
  } else if (leftIfStandalone <= 0) {
    answer = isAr
      ? `**لا، ادخار ${fmt(targetAmount, cur)} شهرياً غير واقعي بأرقامك الحالية.** يمثل هذا المبلغ ${fmtPct(pctOfIncome)} من دخلك (${fmt(income, cur)})، وبعد مصروفاتك والتزاماتك المسجلة لن يتبقى رصيد كافٍ (${fmt(leftIfStandalone, cur)}).`
      : `**No — saving ${fmt(targetAmount, cur)}/month isn't realistic right now.** It takes ${fmtPct(pctOfIncome)} of your ${fmt(income, cur)} income and leaves ${fmt(leftIfStandalone, cur)} after your logged expenses and fixed commitments.`;
  } else if (zeroLogged) {
    answer = isAr
      ? `**قد يكون ادخار ${fmt(targetAmount, cur)} شهرياً ممكناً على دخلك (${fmt(income, cur)})، لكن لا يمكن تأكيده بعد لأن مصاريفك المعيشية غير مسجّلة.**

• **الحساب الأساسي:** مبلغ ${fmt(targetAmount, cur)} يساوي **${fmtPct(pctOfIncome)}** من راتبك (${fmt(income, cur)})، ما يترك **${fmt(leftIfStandalone, cur)}/شهرياً** لتغطية السكن والطعام والمرافق والمواصلات والفواتير${goalsMonthly > 0 ? ` — أو **${fmt(leftIfPlusExistingGoal, cur)}/شهرياً** إذا كان هذا المبلغ إضافياً فوق هدفك الحالي (${fmt(goalsMonthly, cur)}/شهرياً، ليصبح الإجمالي ${fmt(targetAmount + goalsMonthly, cur)}/شهرياً)` : ''}.
• **تنبيه مهم حول فواتيرك الحالية:** لديك الآن **${fmt(s.unpaidBillsTotal, cur)}** فواتير قادمة غير مدفوعة مقابل **${fmt(s.availableBalance, cur)}** فقط في الحساب الرئيسي. إذا كانت فاتورة بقيمة ${fmt(s.unpaidBillsTotal, cur)} تتكرر كل شهر، فلن يتبقى بعد ادخار ${fmt(targetAmount, cur)} سوى **${fmt(leftAfterBillsToo, cur)}/شهرياً** لبقية المعيشة!
• **معلومة مفقودة:** حسابك يُظهر ${fmt(0, cur)} مصروفات مسجلة، وهذا لا يعني عدم وجود مصاريف شهرية فعلية.

**التوصية:** ${goalsMonthly > 0 ? `أوضح لي أولاً هل ${fmt(targetAmount, cur)} يشمل هدفك الحالي (${fmt(goalsMonthly, cur)}/شهرياً) أم أنه مبلغ إضافي، ` : ''}وغطِّ فواتيرك القادمة (${fmt(s.unpaidBillsTotal, cur)}) أولاً، وإذا كانت مصاريف معيشتك الشهرية لا تتجاوز **${fmt(leftIfStandalone, cur)}** فابدأ بتحويل ${fmt(targetAmount, cur)} تلقائياً يوم نزول الراتب.`
      : `**Saving ${fmt(targetAmount, cur)}/month may be possible on your ${fmt(income, cur)} salary, but I cannot confirm it yet because your everyday monthly expenses aren't logged—and your current cash is tight.**

• **The math:** ${fmt(targetAmount, cur)} is **${fmtPct(pctOfIncome)}** of your **${fmt(income, cur)}** monthly income, leaving **${fmt(leftIfStandalone, cur)}/month** for rent, food, utilities, transport, and bills${goalsMonthly > 0 ? ` (or **${fmt(leftIfPlusExistingGoal, cur)}/month** if you want to save ${fmt(targetAmount, cur)} *on top of* your active **${fmt(goalsMonthly, cur)}/month** goal, which would total ${fmt(targetAmount + goalsMonthly, cur)}/month)` : ''}.
• **Bills & cash reality check:** You currently have **${fmt(s.unpaidBillsTotal, cur)}** in unpaid upcoming bills against **${fmt(s.availableBalance, cur)}** in your main account. If bills around ${fmt(s.unpaidBillsTotal, cur)} recur monthly, saving ${fmt(targetAmount, cur)} would leave just **${fmt(leftAfterBillsToo, cur)}/month** (or ${fmt(round2(leftAfterBillsToo - goalsMonthly), cur)} including your active goal) for everything else.
• **Missing information:** ${fmt(0, cur)} in recorded transactions does not mean zero living costs.

**Recommendation:** First confirm whether your recurring monthly expenses (including rent and those upcoming bills) stay under **${fmt(leftIfStandalone, cur)}/month**${goalsMonthly > 0 ? ` — and let me know if the ${fmt(targetAmount, cur)} includes your existing ${fmt(goalsMonthly, cur)}/month goal` : ''}. Clear the ${fmt(s.unpaidBillsTotal, cur)} unpaid bills first, then automate the savings transfer on payday.`;
  } else {
    const feasible = leftAfterBillsToo >= 0 && leftIfPlusExistingGoal > 0;
    answer = isAr
      ? `${feasible ? `**نعم، ادخار ${fmt(targetAmount, cur)} شهرياً يبدو قابلاً للتنفيذ.**` : `**الأمر ضيق، وقد تحتاج لتقليل بعض المصروفات للوصول إلى ${fmt(targetAmount, cur)} شهرياً.**`}

• **الحساب:** من دخل ${fmt(income, cur)}، بعد خصم مصروفاتك المسجلة (${fmt(s.monthlyExpenses, cur)}) والتزامات الديون والاشتراكات (${fmt(fixedNonBill, cur)}) وهدف الادخار (${fmt(targetAmount, cur)}) يتبقى **${fmt(leftIfStandalone, cur)}/شهرياً** (${fmt(leftIfPlusExistingGoal, cur)} مع هدفك الحالي البالغ ${fmt(goalsMonthly, cur)}).
• **مقارنة بالفواتير القادمة:** لديك **${fmt(s.unpaidBillsTotal, cur)}** فواتير غير مدفوعة مقابل رصيد رئيسي **${fmt(s.availableBalance, cur)}**.

**التوصية:** ${feasible ? 'غطِّ الفواتير القادمة ثم حوّل المبلغ في بداية الشهر مباشرة.' : `ابدأ بمبلغ أقل مؤقتاً مثل ${fmt(round2(Math.max(100, leftIfStandalone * 0.5)), cur)}/شهرياً حتى تنخفض التزاماتك أو مصاريفك.`} `
      : `${feasible ? `**Yes — saving ${fmt(targetAmount, cur)}/month looks achievable.**` : `**It looks tight right now based on your recorded expenses and upcoming bills.**`}

• **The math:** Saving **${fmt(targetAmount, cur)}/month** (${fmtPct(pctOfIncome)} of your ${fmt(income, cur)} income) after ${fmt(s.monthlyExpenses, cur)} in logged expenses and ${fmt(fixedNonBill, cur)} in debt/subscriptions leaves **${fmt(leftIfStandalone, cur)}/month** (or **${fmt(leftIfPlusExistingGoal, cur)}/month** alongside your existing ${fmt(goalsMonthly, cur)}/month goal).
• **Short-term bills:** Keep an eye on **${fmt(s.unpaidBillsTotal, cur)}** in unpaid bills due soon compared with your **${fmt(s.availableBalance, cur)}** main balance.

**Recommendation:** ${feasible ? 'Cover upcoming bills first, then automate the transfer on payday.' : 'Consider starting with a smaller automatic transfer until upcoming bills are cleared and monthly cash flow has extra buffer.'}`;
  }

  const brief = [
    `Intent: Monthly savings target evaluation (${fmt(targetAmount, cur)}/mo = ${fmtPct(pctOfIncome)} of ${fmt(income, cur)} income).`,
    `Remaining for all expenses & bills if standalone target: ${fmt(leftIfStandalone, cur)}/mo.`,
    goalsMonthly > 0
      ? `Active goal already commits ${fmt(goalsMonthly, cur)}/mo; remaining if target is IN ADDITION to active goal: ${fmt(leftIfPlusExistingGoal, cur)}/mo.`
      : '',
    `Unpaid upcoming bills: ${fmt(s.unpaidBillsTotal, cur)} vs main balance ${fmt(s.availableBalance, cur)}.`,
    `If ${fmt(s.unpaidBillsTotal, cur)} bills repeat monthly alongside ${fmt(targetAmount, cur)} savings: ${fmt(leftAfterBillsToo, cur)}/mo left.`,
    zeroLogged ? `Zero logged expense transactions: explicitly state remaining amount must still cover unrecorded living costs.` : `Logged monthly expenses: ${fmt(s.monthlyExpenses, cur)}.`,
  ]
    .filter(Boolean)
    .join('\n');

  return { intent: 'savings_target', deterministicAnswer: answer, structuredBriefForAi: brief };
}

function analyzeIncomeChange(params: {
  question: string;
  s: AskSnapshot;
  isAr: boolean;
}): QuestionAnalysis {
  const { question, s, isAr } = params;
  const cur = s.currency;
  const q = normalizeDigits(question).toLowerCase();
  const baseIncome = s.monthlyIncome;
  const isIncrease =
    /\b(increase|increases|raise|higher|goes\s+up)\b/.test(q) ||
    /(يزيد|زيادة|يرتفع|علاوة)/.test(q);

  const pctMatch = /(\d+(?:\.\d+)?)\s*(%|percent|بالمئة|بالمائة|في\s+المئة)/i.exec(q);
  const pct = pctMatch ? Number.parseFloat(pctMatch[1]) : null;
  const amounts = extractAmounts(q);

  let newIncome = baseIncome;
  let delta = 0;

  if (pct !== null && Number.isFinite(pct)) {
    delta = round2((baseIncome * pct) / 100) * (isIncrease ? 1 : -1);
    newIncome = round2(Math.max(0, baseIncome + delta));
  } else if (amounts.length > 0 && amounts[0].value > 0) {
    // If question specifies a new salary directly vs a change amount
    if (/(by|drop\s+of|cut\s+of|بمقدار)/.test(q)) {
      delta = amounts[0].value * (isIncrease ? 1 : -1);
      newIncome = round2(Math.max(0, baseIncome + delta));
    } else {
      newIncome = amounts[0].value;
      delta = round2(newIncome - baseIncome);
    }
  } else {
    const answer = isAr
      ? `كم نسبة أو مقدار التغيّر في راتبك الشهري الحالي (${fmt(baseIncome, cur)}) الذي تريد اختباره؟ (مثلاً: انخفاض 20% أو راتب جديد ${fmt(round2(baseIncome * 0.8), cur)}) وسأحسب لك الأثر على التزاماتك وأهدافك فوراً.`
      : `By how much (percentage or ${cur} amount) would your ${fmt(baseIncome, cur)} salary change? Let me know and I'll calculate the exact impact on your obligations and goals.`;
    return {
      intent: 'income_change',
      deterministicAnswer: answer,
      structuredBriefForAi: `Intent: Income change scenario without percentage/amount. Recorded income=${fmt(baseIncome, cur)}. Ask user for % or amount.`,
    };
  }

  const goalsMonthly = s.monthlyGoalCommitments ?? 0;
  const fixedNonBill = round2(s.monthlyDebtInstallments + s.monthlySubscriptionsCost + goalsMonthly);
  const afterFixed = round2(newIncome - fixedNonBill - s.monthlyExpenses);
  const afterBillsIfRecurring = round2(afterFixed - s.unpaidBillsTotal);
  const billsShareNew = newIncome > 0 ? round2((s.unpaidBillsTotal / newIncome) * 100) : 100;
  const zeroLogged = s.monthlyExpenses === 0 && s.transactionCount === 0;
  const changeWordEn = delta < 0 ? 'decrease' : 'increase';
  const changeWordAr = delta < 0 ? 'انخفاض' : 'زيادة';

  const answerAr = `**${delta < 0 ? 'سينخفض' : 'سيرتفع'} دخلك الشهري بمقدار ${fmt(Math.abs(delta), cur)}، من ${fmt(baseIncome, cur)} إلى ${fmt(newIncome, cur)}/شهرياً**${delta < 0 && s.unpaidBillsTotal > 0 ? ` — ما يجعل التغطية المريحة لفواتيرك الحالية (${fmt(s.unpaidBillsTotal, cur)}) ومصاريف المعيشة أكثر ضيقاً.` : '.'}

• **التأثير بالأرقام:**
  – الدخل الجديد: **${fmt(newIncome, cur)}/شهرياً** (${pct !== null ? `${changeWordAr} ${pct}%` : `${changeWordAr} ${fmt(Math.abs(delta), cur)}`}).
  – بعد التزاماتك الشهرية المسجلة (${fmt(goalsMonthly, cur)} هدف ادخاري، ${fmt(s.monthlyDebtInstallments, cur)} ديون، ${fmt(s.monthlySubscriptionsCost, cur)} اشتراكات${s.monthlyExpenses > 0 ? `، ${fmt(s.monthlyExpenses, cur)} مصروفات مسجلة` : ''}) يتبقى **${fmt(afterFixed, cur)}/شهرياً**.
  – فواتيرك غير المدفوعة الحالية (**${fmt(s.unpaidBillsTotal, cur)}**) تعادل وحدها **${fmtPct(billsShareNew)}** من الراتب الجديد (${newIncome > 0 ? `وإذا كانت فواتير شهرية متكررة فسيبقى بعد خصمها ${fmt(afterBillsIfRecurring, cur)}/شهرياً فقط لبقية المعيشة` : ''}).
  – احتياطي الطوارئ لديك حالياً **${fmt(s.emergencyBalance, cur)}** (والرصيد الرئيسي **${fmt(s.availableBalance, cur)}**)، وهو هامش أمان محدود إذا تزامنت عدة فواتير.
${zeroLogged ? `• **بيانات غير مكتملة:** لا توجد مصروفات معيشية مسجّلة (${fmt(0, cur)})، لذا فإن هامش ${fmt(afterFixed, cur)} يجب أن يتحمّل أيضاً الطعام والمرافق والمواصلات.` : ''}

**التوصية:** ${delta < 0 ? `أعطِ الأولوية لتغطية الفواتير الأساسية، وقلّص أو علّق تحويل الهدف الادخاري (${fmt(goalsMonthly, cur)}/شهرياً) مؤقتاً إذا احتجت سيولة، وأعدّ ميزانية طارئة لا تتجاوز ${fmt(newIncome, cur)} مع تعزيز احتياطي الطوارئ (${fmt(s.emergencyBalance, cur)}) تدريجياً.` : `وجّه جزءاً من الزيادة (${fmt(delta, cur)}/شهرياً) أولاً لتغطية فواتيرك القادمة وتعزيز احتياطي الطوارئ (${fmt(s.emergencyBalance, cur)}) قبل رفع مصاريفك الثابتة.`}`;

  const answerEn = `**Your monthly income would ${changeWordEn} by ${fmt(Math.abs(delta), cur)}, from ${fmt(baseIncome, cur)} to ${fmt(newIncome, cur)}/month**${delta < 0 && s.unpaidBillsTotal > 0 ? ` — leaving noticeably less room for your **${fmt(s.unpaidBillsTotal, cur)}** in upcoming bills and everyday costs.` : '.'}

• **The exact impact:**
  – **New monthly income:** **${fmt(newIncome, cur)}** (${pct !== null ? `${pct}% ${changeWordEn}` : `${fmt(Math.abs(delta), cur)} ${changeWordEn}`}).
  – **After recorded monthly commitments** (${fmt(goalsMonthly, cur)} goal, ${fmt(s.monthlyDebtInstallments, cur)} debt, ${fmt(s.monthlySubscriptionsCost, cur)} subscriptions${s.monthlyExpenses > 0 ? `, ${fmt(s.monthlyExpenses, cur)} logged expenses` : ''}): **${fmt(afterFixed, cur)}/month** remains for living expenses and bills.
  – **Pressure from upcoming bills:** Your current **${fmt(s.unpaidBillsTotal, cur)}** in unpaid bills equals **${fmtPct(billsShareNew)}** of a ${fmt(newIncome, cur)} salary${s.unpaidBillsTotal > 0 ? ` (if similar bills repeat monthly, only **${fmt(afterBillsIfRecurring, cur)}/month** would remain for food, housing, and transport)` : ''}.
  – **Safety buffer:** Your **${fmt(s.emergencyBalance, cur)}** emergency reserve and **${fmt(s.availableBalance, cur)}** main balance provide only a modest short-term cushion.
${zeroLogged ? `• **Missing data:** ${fmt(0, cur)} in recorded expenses does not mean zero living costs — factor in groceries, utilities, and commuting.` : ''}

**Recommendation:** ${delta < 0 ? `Prioritize essential bills first, consider temporarily pausing or lowering your **${fmt(goalsMonthly, cur)}/month** goal contribution if cash flow tightens, and cap monthly commitments well below **${fmt(newIncome, cur)}** while protecting your ${fmt(s.emergencyBalance, cur)} emergency reserve.` : `Use part of the **${fmt(delta, cur)}/month** increase to clear your ${fmt(s.unpaidBillsTotal, cur)} upcoming bills and build your ${fmt(s.emergencyBalance, cur)} emergency reserve before taking on new fixed commitments.`}`;

  const brief = [
    `Intent: Income change simulation (${pct !== null ? `${delta < 0 ? '-' : '+'}${pct}%` : `${fmt(delta, cur)}`}).`,
    `Previous income: ${fmt(baseIncome, cur)} -> New income: ${fmt(newIncome, cur)} (delta: ${fmt(delta, cur)}).`,
    `Remaining after goal (${fmt(goalsMonthly, cur)}), debt (${fmt(s.monthlyDebtInstallments, cur)}), subs (${fmt(s.monthlySubscriptionsCost, cur)}), logged expenses (${fmt(s.monthlyExpenses, cur)}): ${fmt(afterFixed, cur)}/mo.`,
    `Unpaid upcoming bills (${fmt(s.unpaidBillsTotal, cur)}) = ${fmtPct(billsShareNew)} of new income; remaining if bills recur monthly = ${fmt(afterBillsIfRecurring, cur)}.`,
    `Cash: main balance=${fmt(s.availableBalance, cur)}, emergency=${fmt(s.emergencyBalance, cur)}.`,
    zeroLogged ? `Zero logged expenses: remind user living costs still apply.` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    intent: 'income_change',
    deterministicAnswer: isAr ? answerAr : answerEn,
    structuredBriefForAi: brief,
  };
}

function analyzeOverspending(params: {
  s: AskSnapshot;
  isAr: boolean;
}): QuestionAnalysis {
  const { s, isAr } = params;
  const cur = s.currency;
  const income = s.monthlyIncome;
  const exp = s.monthlyExpenses;
  const lastExp = s.monthlyExpensesLastMonth ?? 0;
  const goals = s.monthlyGoalCommitments ?? 0;

  // When 0 transactions are logged, NEVER conclude the user isn't spending!
  if (exp === 0 && s.transactionCount === 0) {
    const billsPct = income > 0 ? round2((s.unpaidBillsTotal / income) * 100) : 0;
    const cashGap = round2(Math.max(0, s.unpaidBillsTotal - s.availableBalance));

    const answer = isAr
      ? `**لا أستطيع الجزم حالياً بأنك تنفق أكثر من اللازم لأن سجلك في ذخيرة يحتوي على 0 معاملة إنفاق حتى الآن.** عدم تسجيل المصروفات (${fmt(0, cur)}) لا يعني عدم وجود إنفاق فعلي.

• **ما تكشفه سجلاتك الحالية فعلاً:**
  – لديك **${fmt(s.unpaidBillsTotal, cur)}** فواتير قادمة غير مدفوعة (تمثل **${fmtPct(billsPct)}** من دخلك الشهري البالغ ${fmt(income, cur)}).
  – رصيدك المتاح في الحساب الرئيسي هو **${fmt(s.availableBalance, cur)}** فقط${cashGap > 0 ? ` — أي أن الفواتير القادمة تتجاوز السيولة المتاحة في الحساب الرئيسي بمقدار **${fmt(cashGap, cur)}**` : ''}.
  – لديك التزام هدف ادخاري قدره **${fmt(goals, cur)}/شهرياً** واحتياطي طوارئ قدره **${fmt(s.emergencyBalance, cur)}**.

**التوصية:** سجّل مصروفاتك الفعلية (الإيجار، البقالة، المرافق، المواصلات، والمشتريات اليومية) خلال الأسبوعين القادمين حتى أتمكن من مقارنة إنفاقك الحقيقي بدخلك (${fmt(income, cur)}) وتحديد الفئات المرتفعة بدقة.`
      : `**I can't confirm whether you're overspending yet because you have 0 expense transactions logged in THAKHIRA.** Having ${fmt(0, cur)} in recorded expenses doesn't mean you aren't spending — it just means your everyday spending hasn't been entered yet.

• **What your saved records do show:**
  – You have **${fmt(s.unpaidBillsTotal, cur)}** in unpaid upcoming bills, which already equals **${fmtPct(billsPct)}** of your **${fmt(income, cur)}** monthly income.
  – Your main account currently holds **${fmt(s.availableBalance, cur)}**${cashGap > 0 ? ` — meaning your upcoming bills exceed your main cash balance by **${fmt(cashGap, cur)}**` : ''}.
  – Your active savings goal commits **${fmt(goals, cur)}/month**, and your emergency reserve stands at **${fmt(s.emergencyBalance, cur)}**.

**Recommendation:** Log your real expenses (rent, groceries, utilities, transport, and discretionary spending) for the next 2–4 weeks. Once those are recorded, I can tell you exactly whether your spending ratio is healthy against your ${fmt(income, cur)} income and which categories are driving it up.`;

    return {
      intent: 'overspending_check',
      deterministicAnswer: answer,
      structuredBriefForAi: `Intent: Overspending check with ZERO logged expense transactions.\nMUST NOT claim spending is 0 or healthy — state honestly that 0 transactions are logged, while highlighting that ${fmt(s.unpaidBillsTotal, cur)} in unpaid bills (${fmtPct(billsPct)} of ${fmt(income, cur)} income) exceeds main balance (${fmt(s.availableBalance, cur)}) by ${fmt(cashGap, cur)}.`,
    };
  }

  const totalOutflow = round2(exp + s.monthlyDebtInstallments);
  const ratio = income > 0 ? round2((totalOutflow / income) * 100) : 100;
  const net = round2(income - totalOutflow);
  const topCats = Object.entries(s.categoryTotalsThisMonth).sort((a, b) => b[1] - a[1]);
  const topTextEn = topCats
    .slice(0, 2)
    .map(([k, v]) => `${k} (${fmt(v, cur)})`)
    .join(' and ');
  const topTextAr = topCats
    .slice(0, 2)
    .map(([k, v]) => `${translateCategory(k, 'ar')} (${fmt(v, cur)})`)
    .join(' و');

  const momDiff = lastExp > 0 ? round2(exp - lastExp) : null;
  const isOver = ratio > 85 || net < 0;
  const isElevated = !isOver && ratio > 70;

  const verdictEn = isOver
    ? `**Yes — your current spending pace is too high relative to your ${fmt(income, cur)} monthly income.**`
    : isElevated
      ? `**You're not in deficit yet, but your spending is running tight at ${fmtPct(ratio)} of income.**`
      : `**No — based on your logged transactions, your spending looks well controlled at ${fmtPct(ratio)} of income.**`;

  const verdictAr = isOver
    ? `**نعم — وتيرة إنفاقك الحالية مرتفعة مقارنة بدخلك الشهري (${fmt(income, cur)}).**`
    : isElevated
      ? `**لم تدخل في عجز بعد، لكن مصروفاتك ضيقة وتصل إلى ${fmtPct(ratio)} من دخلك.**`
      : `**لا — وفقاً لمعاملاتك المسجلة، إنفاقك منضبط حالياً عند ${fmtPct(ratio)} من دخلك.**`;

  const answer = isAr
    ? `${verdictAr}\n\n• **تفاصيل الشهر:** أنفقت **${fmt(exp, cur)}**${s.monthlyDebtInstallments > 0 ? ` بالإضافة إلى **${fmt(s.monthlyDebtInstallments, cur)}** أقساط ديون` : ''}، ليصبح ${net >= 0 ? `الفائض المتبقي **${fmt(net, cur)}**` : `العجز **${fmt(Math.abs(net), cur)}**`}.${momDiff !== null ? ` (${momDiff >= 0 ? `بزيادة ${fmt(momDiff, cur)}` : `بانخفاض ${fmt(Math.abs(momDiff), cur)}`} مقارنة بالشهر الماضي).` : ''}${topTextAr ? `\n• **أكبر الفئات تأثيراً:** ${topTextAr}.` : ''}${s.unpaidBillsTotal > 0 ? `\n• **تذكير:** لا تنسَ أن لديك **${fmt(s.unpaidBillsTotal, cur)}** فواتير غير مدفوعة قادمة.` : ''}\n\n**التوصية:** ${isOver || isElevated ? `ركّز على خفض الإنفاق في ${topTextAr || 'الفئات غير الأساسية'} بنسبة 15% وأجّل المصروفات الاختيارية حتى تغطي فواتيرك القادمة.` : `حافظ على هذا المسار وتأكد من تغطية الفواتير القادمة (${fmt(s.unpaidBillsTotal, cur)}) قبل التوسع في الإنفاق الاختياري.`}`
    : `${verdictEn}\n\n• **The numbers:** You've logged **${fmt(exp, cur)}** in expenses this month${s.monthlyDebtInstallments > 0 ? ` plus **${fmt(s.monthlyDebtInstallments, cur)}** in debt payments` : ''} out of **${fmt(income, cur)}** income, leaving ${net >= 0 ? `a **${fmt(net, cur)}** surplus` : `a **${fmt(Math.abs(net), cur)}** shortfall`}.${momDiff !== null ? ` That is ${momDiff >= 0 ? `up ${fmt(momDiff, cur)}` : `down ${fmt(Math.abs(momDiff), cur)}`} vs last month.` : ''}${topTextEn ? `\n• **Biggest drivers:** ${topTextEn}.` : ''}${s.unpaidBillsTotal > 0 ? `\n• **Upcoming bills:** Factor in **${fmt(s.unpaidBillsTotal, cur)}** still unpaid.` : ''}\n\n**Recommendation:** ${isOver || isElevated ? `Focus on trimming ${topTextEn || 'discretionary categories'} by 15% and pause non-essential spending until upcoming bills are covered.` : `Stay disciplined and keep room for your ${fmt(s.unpaidBillsTotal, cur)} in unpaid bills and ${fmt(goals, cur)}/month goal.`}`;

  return {
    intent: 'overspending_check',
    deterministicAnswer: answer,
    structuredBriefForAi: `Intent: Overspending check.\nIncome=${fmt(income, cur)}, loggedExpenses=${fmt(exp, cur)}, debt=${fmt(s.monthlyDebtInstallments, cur)}, ratio=${fmtPct(ratio)}, net=${fmt(net, cur)}, topCategories=${topTextEn || 'none'}, unpaidBills=${fmt(s.unpaidBillsTotal, cur)}.`,
  };
}

function analyzeTargetedOther(params: {
  intent: QuestionIntent;
  question: string;
  s: AskSnapshot;
  subscriptions: Array<{ name: string; amount: number; frequency: string }>;
  bills: Array<{ title: string; amount: number; dueDate: string; isPaid: boolean }>;
  isAr: boolean;
}): QuestionAnalysis {
  const { intent, question, s, subscriptions, bills, isAr } = params;
  const cur = s.currency;

  if (intent === 'safe_to_spend') {
    const buffer = s.minBalanceBuffer ?? 250;
    const weekly = s.suggestedWeeklyAllowance ?? round2(s.safeToSpendToday * 7);
    const uncommitted = round2(
      Math.max(0, s.availableBalance - s.unpaidBillsTotal - s.monthlyDebtInstallments - buffer)
    );
    const shortfall = round2(
      Math.max(0, s.unpaidBillsTotal + s.monthlyDebtInstallments + buffer - s.availableBalance)
    );
    const answer = isAr
      ? s.safeToSpendToday > 0
        ? `**المبلغ الآمن للإنفاق اليومي هو ${fmt(s.safeToSpendToday, cur)}/يومياً** (أو نحو **${fmt(weekly, cur)}/أسبوعياً** لما تبقى من الشهر).

• **كيف حُسب:** رصيدك الرئيسي **${fmt(s.availableBalance, cur)}** مطروحاً منه الفواتير القادمة (**${fmt(s.unpaidBillsTotal, cur)}**) والديون (**${fmt(s.monthlyDebtInstallments, cur)}**) وحدّ الأمان الاحتياطي (**${fmt(buffer, cur)}**) يترك **${fmt(uncommitted, cur)}** للإنفاق المرن خلال الأيام المتبقية (${s.remainingDaysInMonth ?? 15} يوماً).`
        : `**الحد الآمن للإنفاق الاختياري اليوم هو ${fmt(0, cur)}** لأن التزاماتك القادمة تتجاوز رصيد حسابك الرئيسي حالياً.

• **السبب بالأرقام:** لديك **${fmt(s.availableBalance, cur)}** في الحساب الرئيسي، بينما تحتاج **${fmt(s.unpaidBillsTotal, cur)}** للفواتير غير المدفوعة و**${fmt(s.monthlyDebtInstallments, cur)}** للديون و**${fmt(buffer, cur)}** كحد أمان — أي بعجز قدره **${fmt(shortfall, cur)}** قبل نزول دخلك القادم.
• **التوصية:** جمّد المصروفات غير الضرورية حتى تستلم راتبك القادم وتغطي الفواتير غير المدفوعة.`
      : s.safeToSpendToday > 0
        ? `**Your Safe-to-Spend estimate is ${fmt(s.safeToSpendToday, cur)} today** (about **${fmt(weekly, cur)}/week** for the rest of the month).

• **How it's calculated:** Starting from your **${fmt(s.availableBalance, cur)}** main balance, after reserving **${fmt(s.unpaidBillsTotal, cur)}** for unpaid bills, **${fmt(s.monthlyDebtInstallments, cur)}** for debt payments, and your **${fmt(buffer, cur)}** minimum buffer, you have **${fmt(uncommitted, cur)}** of discretionary room across the remaining ${s.remainingDaysInMonth ?? 15} days.`
        : `**Your Safe-to-Spend estimate today is ${fmt(0, cur)}** because your upcoming bills and safety buffer exceed your current main account cash.

• **Why:** Your main account holds **${fmt(s.availableBalance, cur)}**, while upcoming unpaid bills (**${fmt(s.unpaidBillsTotal, cur)}**), debt payments (**${fmt(s.monthlyDebtInstallments, cur)}**), and your **${fmt(buffer, cur)}** buffer add up to **${fmt(shortfall, cur)}** more than your current main balance.
• **Recommendation:** Hold off on non-essential purchases until your next paycheck arrives and covers the ${fmt(s.unpaidBillsTotal, cur)} in unpaid bills.`;

    return {
      intent,
      deterministicAnswer: answer,
      structuredBriefForAi: `Intent: Safe to spend today/week. safeToSpendToday=${fmt(s.safeToSpendToday, cur)}, mainBalance=${fmt(s.availableBalance, cur)}, unpaidBills=${fmt(s.unpaidBillsTotal, cur)}, debt=${fmt(s.monthlyDebtInstallments, cur)}, buffer=${fmt(buffer, cur)}.`,
    };
  }

  if (intent === 'bills_subscriptions') {
    const unpaid = bills.filter((b) => !b.isPaid);
    const billsPreviewEn = unpaid
      .slice(0, 5)
      .map((b) => `${b.title} (${fmt(b.amount, cur)}, due ${b.dueDate})`)
      .join('; ');
    const billsPreviewAr = unpaid
      .slice(0, 5)
      .map((b) => `${b.title} (${fmt(b.amount, cur)}، الاستحقاق ${b.dueDate})`)
      .join('؛ ');
    const subsPreview = subscriptions
      .slice(0, 5)
      .map((sub) => `${sub.name} (${fmt(sub.amount, cur)}/${sub.frequency})`)
      .join(isAr ? '، ' : ', ');

    const answer = isAr
      ? `**لديك ${unpaid.length} فاتورة قادمة غير مدفوعة بإجمالي ${fmt(s.unpaidBillsTotal, cur)}** و**${subscriptions.length} اشتراكاً نشطاً بتكلفة ${fmt(s.monthlySubscriptionsCost, cur)}/شهرياً**.

${unpaid.length > 0 ? `• **أبرز الفواتير القادمة:** ${billsPreviewAr}.` : '• لا توجد فواتير غير مدفوعة مسجلة.'}
${subscriptions.length > 0 ? `\n• **الاشتراكات:** ${subsPreview}.` : '\n• لا توجد اشتراكات متكررة مسجلة حالياً.'}
• **تنبيه السيولة:** رصيدك الرئيسي **${fmt(s.availableBalance, cur)}**${s.unpaidBillsTotal > s.availableBalance ? ` أقل من الفواتير المستحقة بمقدار **${fmt(round2(s.unpaidBillsTotal - s.availableBalance), cur)}**، لذا خصص الدفعة القادمة من راتبك لها أولاً.` : ' يكفي لتغطية هذه الفواتير.'}`
      : `**You have ${unpaid.length} unpaid upcoming bill(s) totaling ${fmt(s.unpaidBillsTotal, cur)}** and **${subscriptions.length} tracked subscription(s) at ${fmt(s.monthlySubscriptionsCost, cur)}/month**.

${unpaid.length > 0 ? `• **Upcoming unpaid bills:** ${billsPreviewEn}.` : '• No unpaid bills are currently scheduled.'}
${subscriptions.length > 0 ? `\n• **Subscriptions:** ${subsPreview}.` : '\n• No active subscriptions are recorded.'}
• **Cash readiness:** Your main balance is **${fmt(s.availableBalance, cur)}**${s.unpaidBillsTotal > s.availableBalance ? ` — **${fmt(round2(s.unpaidBillsTotal - s.availableBalance), cur)}** short of covering all unpaid bills at once, so set aside part of your next paycheck for the earliest due dates.` : ' — enough to cover these unpaid bills.'}`;

    return {
      intent,
      deterministicAnswer: answer,
      structuredBriefForAi: `Intent: Upcoming bills & subscriptions. unpaidBills=${unpaid.length} totaling ${fmt(s.unpaidBillsTotal, cur)} (${billsPreviewEn || 'none'}), subs=${subscriptions.length} totaling ${fmt(s.monthlySubscriptionsCost, cur)}/mo, mainBalance=${fmt(s.availableBalance, cur)}.`,
    };
  }

  if (intent === 'top_category') {
    const entries = Object.entries(s.categoryTotalsThisMonth).sort((a, b) => b[1] - a[1]);
    const answer =
      entries.length === 0
        ? isAr
          ? `**لم تسجّل أي معاملات مصروفات هذا الشهر بعد،** لذا لا توجد فئة إنفاق أعلى حتى الآن. لديك مع ذلك **${fmt(s.unpaidBillsTotal, cur)}** فواتير قادمة غير مدفوعة؛ سجّل مصروفاتك اليومية في صفحة المعاملات وسأحدد لك أعلى الفئات فوراً.`
          : `**No category leads your spending yet because you have 0 expense transactions recorded this month.** You do have **${fmt(s.unpaidBillsTotal, cur)}** in unpaid upcoming bills; once you log a few purchases, I'll show which category takes the largest share.`
        : isAr
          ? `**أكثر فئة استهلاكاً لميزانيتك هذا الشهر هي ${translateCategory(entries[0][0], 'ar')} بمبلغ ${fmt(entries[0][1], cur)}** (${fmtPct(s.monthlyExpenses > 0 ? (entries[0][1] / s.monthlyExpenses) * 100 : 0)} من مصروفات الشهر البالغة ${fmt(s.monthlyExpenses, cur)}).${entries.length > 1 ? ` تليها فئة **${translateCategory(entries[1][0], 'ar')}** (${fmt(entries[1][1], cur)}).` : ''}`
          : `**Your top spending category this month is ${entries[0][0]} at ${fmt(entries[0][1], cur)}** (${fmtPct(s.monthlyExpenses > 0 ? (entries[0][1] / s.monthlyExpenses) * 100 : 0)} of your ${fmt(s.monthlyExpenses, cur)} logged monthly spending).${entries.length > 1 ? ` Next is **${entries[1][0]}** (${fmt(entries[1][1], cur)}).` : ''}`;

    return {
      intent,
      deterministicAnswer: answer,
      structuredBriefForAi: `Intent: Top spending category. categoryTotalsThisMonth=${JSON.stringify(s.categoryTotalsThisMonth)}, totalMonthlyExpenses=${fmt(s.monthlyExpenses, cur)}, unpaidBills=${fmt(s.unpaidBillsTotal, cur)}.`,
    };
  }

  if (intent === 'purchase_affordability') {
    const amounts = extractAmounts(question);
    const cost = amounts[0]?.value ?? null;
    if (cost === null || cost <= 0) {
      const answer = isAr
        ? `ما قيمة المبلغ أو المشتريات التي تفكر فيها؟ أخبرني بالتكلفة وسأقارنها فوراً برصيدك المتاح (${fmt(s.availableBalance, cur)}) والتزاماتك القادمة (${fmt(s.unpaidBillsTotal, cur)}).`
        : `What is the price of the purchase you're considering? Share the amount and I'll check it against your ${fmt(s.availableBalance, cur)} main balance, ${fmt(s.unpaidBillsTotal, cur)} in unpaid bills, and monthly cash flow.`;
      return {
        intent,
        deterministicAnswer: answer,
        structuredBriefForAi: `Intent: Purchase affordability without an amount. Ask user for the cost.`,
      };
    }

    const buffer = s.minBalanceBuffer ?? 250;
    const freeCash = round2(s.availableBalance - s.unpaidBillsTotal - s.monthlyDebtInstallments - buffer);
    const affordableNow = freeCash >= cost;
    const answer = isAr
      ? affordableNow
        ? `**نعم، يغطي رصيدك الحالي شراء بقيمة ${fmt(cost, cur)}** مع الإبقاء على فواتيرك القادمة (${fmt(s.unpaidBillsTotal, cur)}) وحد الأمان (${fmt(buffer, cur)})، ويتبقى لك بعده **${fmt(round2(freeCash - cost), cur)}** من الرصيد المرن في الحساب الرئيسي.`
        : `**لا يُنصح بدفع ${fmt(cost, cur)} من رصيدك الحالي الآن.** رصيد الحساب الرئيسي هو **${fmt(s.availableBalance, cur)}**، وبعد خصم الفواتير القادمة غير المدفوعة (**${fmt(s.unpaidBillsTotal, cur)}**) والديون (**${fmt(s.monthlyDebtInstallments, cur)}**) وحد الأمان (**${fmt(buffer, cur)}**) لا يوجد فائض نقدي حر${freeCash > 0 ? ` يكفي إلا لـ **${fmt(freeCash, cur)}**` : ' حالياً'}. تأكد من سداد الفواتير القادمة أولاً قبل الشراء.`
      : affordableNow
        ? `**Yes — your current main balance can cover ${fmt(cost, cur)}.** After setting aside **${fmt(s.unpaidBillsTotal, cur)}** for unpaid bills, **${fmt(s.monthlyDebtInstallments, cur)}** for debt, and your **${fmt(buffer, cur)}** buffer, you have **${fmt(freeCash, cur)}** uncommitted, leaving **${fmt(round2(freeCash - cost), cur)}** after this purchase.`
        : `**No — paying ${fmt(cost, cur)} right now would strain your cash.** Although your main account has **${fmt(s.availableBalance, cur)}**, you have **${fmt(s.unpaidBillsTotal, cur)}** in unpaid upcoming bills, **${fmt(s.monthlyDebtInstallments, cur)}** in debt payments, and a **${fmt(buffer, cur)}** buffer — leaving ${freeCash > 0 ? `only **${fmt(freeCash, cur)}** uncommitted` : `**${fmt(0, cur)}** uncommitted cash`}. Hold off until your next paycheck clears those bills.`;

    return {
      intent,
      deterministicAnswer: answer,
      structuredBriefForAi: `Intent: One-off purchase affordability (${fmt(cost, cur)}). mainBalance=${fmt(s.availableBalance, cur)}, unpaidBills=${fmt(s.unpaidBillsTotal, cur)}, debt=${fmt(s.monthlyDebtInstallments, cur)}, buffer=${fmt(buffer, cur)}, uncommittedCash=${fmt(Math.max(0, freeCash), cur)}, affordableNow=${affordableNow}.`,
    };
  }

  if (intent === 'goals_debt') {
    const goalLines = s.goals.map((g) => {
      const rem = round2(Math.max(0, g.target - g.current));
      const mc = g.monthlyContribution ?? 0;
      const months = mc > 0 ? Math.ceil(rem / mc) : null;
      return isAr
        ? `• **${g.title}:** تم جمع ${fmt(g.current, cur)} من أصل ${fmt(g.target, cur)} (المتبقي ${fmt(rem, cur)}، بمساهمة ${fmt(mc, cur)}/شهر${months ? ` ≈ ${months} شهراً لإكماله` : ''}).`
        : `• **${g.title}:** ${fmt(g.current, cur)} saved toward ${fmt(g.target, cur)} (${fmt(rem, cur)} left${mc > 0 ? `, ~${months} months at ${fmt(mc, cur)}/month` : ''}).`;
    });
    const answer = isAr
      ? `${goalLines.length > 0 ? goalLines.join('\n') : 'لا توجد أهداف ادخارية مسجلة حالياً.'}\n• **أقساط الديون الشهرية:** ${fmt(s.monthlyDebtInstallments, cur)} | **احتياطي الطوارئ:** ${fmt(s.emergencyBalance, cur)}.`
      : `${goalLines.length > 0 ? goalLines.join('\n') : 'No active savings goals are recorded right now.'}\n• **Monthly debt payments:** ${fmt(s.monthlyDebtInstallments, cur)} | **Emergency reserve:** ${fmt(s.emergencyBalance, cur)}.`;

    return {
      intent,
      deterministicAnswer: answer,
      structuredBriefForAi: `Intent: Goals & Debt check. goals=${JSON.stringify(s.goals)}, debtMonthly=${fmt(s.monthlyDebtInstallments, cur)}, emergency=${fmt(s.emergencyBalance, cur)}.`,
    };
  }

  // General fallback: conversational, direct, zero boilerplate slogans
  const answer = isAr
    ? `يمكنني مساعدتك في تقييم قراراتك المالية بأرقامك الفعلية — مثل ما إذا كان إيجار أو قسط معين مناسباً لدخلك (${fmt(s.monthlyIncome, cur)})، أو مقدار ما يمكنك ادخاره شهرياً، أو أثر تغيّر الراتب على فواتيرك القادمة (${fmt(s.unpaidBillsTotal, cur)}). اكتب سؤالك المحدد أو المبلغ والفترة الزمنية وسأحسبها لك مباشرة.`
    : `Tell me the specific decision or scenario you're weighing—such as a monthly or annual rent amount, a monthly savings target, a big purchase, or a salary change—and I'll run the exact numbers against your **${fmt(s.monthlyIncome, cur)}** income, **${fmt(s.unpaidBillsTotal, cur)}** in upcoming bills, and **${fmt(s.availableBalance, cur)}** main balance.`;

  return {
    intent: 'general',
    deterministicAnswer: answer,
    structuredBriefForAi: `Intent: General financial question ("${question}"). Answer the user's question directly and conversationally using verified numbers without repeating a dashboard summary card.`,
  };
}

export function analyzeFinancialQuestion(params: {
  question: string;
  snapshot: AskSnapshot;
  subscriptions: Array<{ name: string; amount: number; frequency: string }>;
  bills: Array<{ title: string; amount: number; dueDate: string; isPaid: boolean }>;
  chatHistory: Array<{ role: 'user' | 'assistant'; content: string }>;
  lang: AppLanguage;
}): QuestionAnalysis {
  const isAr = params.lang === 'ar';
  const { intent, effectiveText, inheritedRentAmount } = detectIntentAndFollowUp(
    params.question,
    params.chatHistory
  );

  switch (intent) {
    case 'rent_affordability':
      return analyzeRentAffordability({
        question: effectiveText,
        inheritedRentAmount,
        s: params.snapshot,
        bills: params.bills,
        isAr,
      });
    case 'max_rent':
      return analyzeMaxRent({
        s: params.snapshot,
        bills: params.bills,
        isAr,
      });
    case 'savings_target':
      return analyzeSavingsTarget({
        question: effectiveText,
        s: params.snapshot,
        isAr,
      });
    case 'income_change':
      return analyzeIncomeChange({
        question: effectiveText,
        s: params.snapshot,
        isAr,
      });
    case 'overspending_check':
      return analyzeOverspending({
        s: params.snapshot,
        isAr,
      });
    default:
      return analyzeTargetedOther({
        intent,
        question: effectiveText,
        s: params.snapshot,
        subscriptions: params.subscriptions,
        bills: params.bills,
        isAr,
      });
  }
}

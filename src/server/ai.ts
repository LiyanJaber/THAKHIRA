import { GoogleGenAI, Type } from '@google/genai';
import { analyzeFinancialQuestion, type AskSnapshot } from './ask-advisor.ts';
import type { BudgetRecommendationItem } from './finance-engine.ts';
import type { AppLanguage } from '../i18n/index.ts';

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim() === '') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface FinancialSnapshotForAi extends AskSnapshot {}

export async function enhanceBudgetWithGemini(params: {
  snapshot: FinancialSnapshotForAi;
  baselineItems: BudgetRecommendationItem[];
}): Promise<{
  items: BudgetRecommendationItem[];
  overallInsight: string;
  usedAi: boolean;
}> {
  const lang: AppLanguage = params.snapshot.language === 'ar' ? 'ar' : 'en';
  const isAr = lang === 'ar';
  const ai = getAiClient();
  if (!ai) {
    return {
      items: params.baselineItems,
      overallInsight: isAr
        ? 'تم حساب مخصصات الميزانية بدقة من دخلك المسجل والتزاماتك الثابتة ومعايير الفئات.'
        : 'Budget allocations were calculated deterministically from your recorded income, fixed obligations, and category benchmarks.',
      usedAi: false,
    };
  }

  try {
    const prompt = `
You are THAKHIRA (ذخيرة)'s financial planning engine. Review the user's ACTUAL financial snapshot and deterministic budget baseline below.
CRITICAL RULES:
1. NEVER invent transactions, merchants, or spending trends that are not present in the provided JSON data.
2. If hasSufficientHistory is false, explicitly state that recommendations are based on declared profile/obligations and will refine as transaction history grows.
3. Each recommended amount must be >= 0 and total spending + savings must stay within monthlyIncome (${params.snapshot.monthlyIncome} ${params.snapshot.currency}).
4. Keep each categoryName EXACTLY identical to the baseline categoryName key (in English) so the database mapping stays exact.
5. ${
      isAr
        ? 'Write overallInsight and every category reasoning in clear, natural, everyday Arabic (العربية) suitable for ordinary banking users.'
        : 'Provide concise, actionable, plain-English reasoning for each category.'
    }

Financial Snapshot:
${JSON.stringify(params.snapshot)}

Deterministic Baseline:
${JSON.stringify(params.baselineItems)}
`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'You are an analytical personal finance planner for THAKHIRA (ذخيرة). Return strictly grounded JSON matching the schema. Never fabricate history or guarantee investment returns.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            overallInsight: { type: Type.STRING },
            categories: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  categoryName: { type: Type.STRING },
                  recommendedAmount: { type: Type.NUMBER },
                  reasoning: { type: Type.STRING },
                },
                required: ['categoryName', 'recommendedAmount', 'reasoning'],
              },
            },
          },
          required: ['overallInsight', 'categories'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      overallInsight?: string;
      categories?: Array<{
        categoryName: string;
        recommendedAmount: number;
        reasoning: string;
      }>;
    };

    if (!parsed.categories || parsed.categories.length === 0) {
      throw new Error('Empty AI categories');
    }

    // Validate AI numbers against income & essential obligations
    const incomeCap = Math.max(params.snapshot.monthlyIncome, 1);
    const merged: BudgetRecommendationItem[] = params.baselineItems.map((base) => {
      const aiMatch = parsed.categories?.find(
        (c) => c.categoryName.toLowerCase() === base.categoryName.toLowerCase()
      );
      if (!aiMatch) return base;

      let amt =
        Number.isFinite(aiMatch.recommendedAmount) && aiMatch.recommendedAmount >= 0
          ? Math.round(aiMatch.recommendedAmount * 100) / 100
          : base.aiRecommendedAmount;

      // Never allow AI to undercut essential fixed obligations by > 15%
      if (base.categoryType === 'essential' && amt < base.aiRecommendedAmount * 0.85) {
        amt = base.aiRecommendedAmount;
      }

      return {
        ...base,
        aiRecommendedAmount: amt,
        percentage: Math.round((amt / incomeCap) * 10000) / 100,
        reasoning: aiMatch.reasoning?.trim() || base.reasoning,
      };
    });

    // Enforce total <= incomeCap
    const totalSum = merged.reduce((s, i) => s + i.aiRecommendedAmount, 0);
    const finalItems =
      totalSum > incomeCap
        ? merged.map((item) => {
            const adj = Math.round(item.aiRecommendedAmount * (incomeCap / totalSum) * 100) / 100;
            return {
              ...item,
              aiRecommendedAmount: adj,
              percentage: Math.round((adj / incomeCap) * 10000) / 100,
            };
          })
        : merged;

    return {
      items: finalItems,
      overallInsight:
        parsed.overallInsight?.trim() ||
        (isAr
          ? 'تم تحديث الميزانية الشخصية استناداً إلى ملفك المالي الحقيقي ومعاملاتك المسجلة.'
          : 'Personalized budget refined from your real financial profile and recorded transactions.'),
      usedAi: true,
    };
  } catch (error) {
    console.error('Gemini budget enhancement fallback triggered:', error);
    return {
      items: params.baselineItems,
      overallInsight: isAr
        ? 'تم حساب الميزانية وفق القواعد المالية الحتمية لالتزاماتك وتاريخ إنفاقك.'
        : 'Budget calculated using deterministic obligation and historical rules (AI commentary temporarily unavailable).',
      usedAi: false,
    };
  }
}

export async function askSpendGuardAssistant(params: {
  question: string;
  snapshot: FinancialSnapshotForAi;
  recentTransactions: Array<{
    date: string;
    type: string;
    category: string;
    merchant: string;
    amount: number;
  }>;
  subscriptions: Array<{ name: string; amount: number; frequency: string }>;
  bills: Array<{ title: string; amount: number; dueDate: string; isPaid: boolean }>;
  chatHistory: Array<{ role: 'user' | 'assistant'; content: string }>;
}): Promise<{ answer: string; usedAi: boolean }> {
  const lang: AppLanguage = params.snapshot.language === 'ar' ? 'ar' : 'en';
  const isAr = lang === 'ar';
  const ai = getAiClient();

  const analysis = analyzeFinancialQuestion({
    question: params.question,
    snapshot: params.snapshot,
    subscriptions: params.subscriptions,
    bills: params.bills,
    chatHistory: params.chatHistory,
    lang,
  });

  if (!ai) {
    return {
      answer: analysis.deterministicAnswer,
      usedAi: false,
    };
  }

  try {
    const contextBlock = `
Deterministic Backend Pre-Calculation (TRUST THESE EXACT NUMBERS — DO NOT RECALCULATE OR CONTRADICT):
${analysis.structuredBriefForAi}

Confirmed User Financial Records (${params.snapshot.currency}):
- Recorded Monthly Income: ${params.snapshot.monthlyIncome} ${params.snapshot.currency}
- Recorded Expenses This Month: ${params.snapshot.monthlyExpenses} ${params.snapshot.currency} (${params.snapshot.transactionCount} transaction(s) logged)
- Recorded Expenses Last Month: ${params.snapshot.monthlyExpensesLastMonth ?? 0} ${params.snapshot.currency}
- Main Account Available Balance (distinct from income): ${params.snapshot.availableBalance} ${params.snapshot.currency}
- Total Balance Across Accounts: ${params.snapshot.totalBalance} ${params.snapshot.currency}
- Emergency Reserve: ${params.snapshot.emergencyBalance} ${params.snapshot.currency}
- Minimum Balance Buffer: ${params.snapshot.minBalanceBuffer ?? 250} ${params.snapshot.currency}
- Safe-to-Spend Today (Estimate): ${params.snapshot.safeToSpendToday} ${params.snapshot.currency}
- Upcoming Unpaid Bills (next 30d): ${params.snapshot.unpaidBillsTotal} ${params.snapshot.currency}
- Monthly Debt Installments: ${params.snapshot.monthlyDebtInstallments} ${params.snapshot.currency}
- Monthly Subscription Cost: ${params.snapshot.monthlySubscriptionsCost} ${params.snapshot.currency}
- Active Monthly Savings Goal Commitments: ${params.snapshot.monthlyGoalCommitments ?? 0} ${params.snapshot.currency}
- Category Spending This Month: ${JSON.stringify(params.snapshot.categoryTotalsThisMonth)}
- Active Savings Goals: ${JSON.stringify(params.snapshot.goals)}
- Subscriptions: ${JSON.stringify(params.subscriptions)}
- Upcoming Bills: ${JSON.stringify(params.bills)}
- Recent Transactions: ${JSON.stringify(params.recentTransactions.slice(0, 12))}
`;

    const historyText = params.chatHistory
      .slice(-8)
      .map((m) => `${m.role === 'user' ? 'User' : 'THAKHIRA'}: ${m.content}`)
      .join('\n');

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `${contextBlock}\n\nRecent conversation:\n${historyText}\n\nUser Question: ${params.question}`,
      config: {
        systemInstruction: `You are Ask THAKHIRA (اسأل ذخيرة), a practical personal finance advisor inside THAKHIRA.
CRITICAL INSTRUCTIONS:
1. Start immediately with a DIRECT answer to the user's specific question (Yes / No / Depends / It's tight / Not enough data yet). Do NOT start with a generic summary of dashboard numbers.
2. Rely on the Deterministic Backend Pre-Calculation for all arithmetic. Never invent transactions, balances, or expenses, and never overwrite or alter recorded numbers.
3. Keep available balance (${params.snapshot.availableBalance} ${params.snapshot.currency}) strictly distinct from monthly income (${params.snapshot.monthlyIncome} ${params.snapshot.currency}).
4. If recorded expenses are 0 (${params.snapshot.transactionCount} transactions), NEVER assume the user has zero real living expenses — explicitly point out what is unrecorded.
5. Distinguish recorded facts from rule-of-thumb benchmarks/estimates or hypothetical numbers from the user's question. If a key detail is missing (such as monthly vs. annual rent or whether utilities are included), ask one short clarifying question.
6. End with a clear, practical recommendation tailored to the user's question. Avoid robotic dashboard recaps or generic closing lines like "Ask about affordability for a targeted calculation."
7. ${
          isAr
            ? 'Respond strictly in clear, natural, conversational Arabic (العربية) while keeping exact verified numbers and currency codes.'
            : 'Respond in clear, natural, conversational English.'
        }`,
      },
    });

    const text = response.text?.trim();
    if (!text) {
      throw new Error('Empty Gemini response');
    }
    return { answer: text, usedAi: true };
  } catch (error) {
    console.error('Ask THAKHIRA fallback triggered:', error);
    return {
      answer: analysis.deterministicAnswer,
      usedAi: false,
    };
  }
}

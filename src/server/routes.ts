import { Router, type Response, type NextFunction } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  auditLogs,
  bankAccounts,
  bills,
  budgetAllocations,
  budgets,
  chatMessages,
  debitCards,
  debts,
  financialAlerts,
  financialScenarios,
  incomeSources,
  notifications,
  profiles,
  recurringIncome,
  savingsGoals,
  subscriptions,
  userPreferences,
} from '../db/schema.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { convertCurrency, SUPPORTED_CURRENCIES } from '../shared/currencies.ts';
import {
  AccountLinkingError,
  addTransactionAtomic,
  completeOnboardingAtomic,
  contributeToGoalAtomic,
  deleteTransactionAtomic,
  executeAllocationProposal,
  generateAndSaveBudgetsForUser,
  getUserWorkspace,
  payBillAtomic,
  payDebtInstallmentAtomic,
  recordIncomeAndPropose,
  refreshSmartAlerts,
  seedDemoProfileForUser,
  transferFundsAtomic,
  updateTransactionAtomic,
} from './db-helpers.ts';
import {
  buildForecastSeries,
  normalizeMonthlySubscriptionCost,
  round2,
  toNum,
} from './finance-engine.ts';
import { askSpendGuardAssistant, type FinancialSnapshotForAi } from './ai.ts';

export const apiRouter = Router();

const SUPPORTED_CURRENCY_SET = new Set(SUPPORTED_CURRENCIES.map((c) => c.code));
const currencyCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine((val) => SUPPORTED_CURRENCY_SET.has(val), { message: 'Unsupported currency code.' });

// Simple sliding-window in-memory rate limiter for sensitive & AI routes
const rateBuckets = new Map<string, number[]>();
function rateLimit(maxRequests: number, windowMs: number) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    const key = `${req.user?.uid ?? req.ip}:${req.path}`;
    const now = Date.now();
    if (rateBuckets.size > 500) {
      for (const [bucketKey, timestamps] of rateBuckets.entries()) {
        if (timestamps.every((t) => now - t >= windowMs)) {
          rateBuckets.delete(bucketKey);
        }
      }
    }
    const hits = (rateBuckets.get(key) ?? []).filter((t) => now - t < windowMs);
    if (hits.length >= maxRequests) {
      return res.status(429).json({
        error: 'Too many requests. Please wait a moment before trying again.',
      });
    }
    hits.push(now);
    rateBuckets.set(key, hits);
    next();
  };
}

apiRouter.use(requireAuth);

// 1. Workspace bootstrap
apiRouter.get('/workspace', async (req: AuthRequest, res: Response) => {
  try {
    const workspace = await getUserWorkspace(req.profileId!);
    res.json(workspace);
  } catch (error) {
    console.error('GET /api/workspace failed:', error);
    res.status(500).json({ error: 'Failed to load financial workspace.' });
  }
});

// 2. Onboarding & Profile Settings
const onboardingSchema = z.object({
  fullName: z.string().min(1).max(120),
  country: z.string().min(1).max(80),
  currency: currencyCodeSchema,
  language: z
    .string()
    .min(2)
    .max(10)
    .default('en')
    .transform((v) => (v === 'ar' ? 'ar' : 'en')),
  budgetingFrequency: z.enum(['monthly', 'weekly']).default('monthly'),
  monthlySalary: z.number().min(0).max(10000000).default(0),
  salaryFrequency: z.string().default('monthly'),
  expectedSalaryDay: z.number().int().min(1).max(31).default(25),
  additionalIncome: z.number().min(0).max(10000000).default(0),
  bonusExpected: z.number().min(0).max(10000000).default(0),
  obligations: z.object({
    rent: z.number().min(0).default(0),
    utilities: z.number().min(0).default(0),
    internetPhone: z.number().min(0).default(0),
    transportation: z.number().min(0).default(0),
    installments: z.number().min(0).default(0),
    otherRecurring: z.number().min(0).default(0),
  }),
  goals: z
    .array(
      z.object({
        title: z.string().min(1).max(120),
        category: z.string().default('Savings'),
        targetAmount: z.number().positive(),
        targetDate: z.string().min(4),
        monthlyContribution: z.number().min(0).default(50),
      })
    )
    .default([]),
  currentSavings: z.number().min(0).default(0),
  existingAccountBalance: z.number().min(0).default(0),
  existingDebtBalance: z.number().min(0).default(0),
  existingDebtInstallment: z.number().min(0).default(0),
});

apiRouter.post('/onboarding/complete', async (req: AuthRequest, res: Response) => {
  try {
    const parsed = onboardingSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid onboarding details.', details: parsed.error.flatten() });
    }
    await completeOnboardingAtomic(req.profileId!, parsed.data);
    const workspace = await getUserWorkspace(req.profileId!);
    res.json(workspace);
  } catch (error) {
    console.error('POST /api/onboarding/complete failed:', error);
    res.status(500).json({ error: 'Failed to save onboarding information.' });
  }
});

apiRouter.post('/demo/seed', rateLimit(10, 60000), async (req: AuthRequest, res: Response) => {
  try {
    await seedDemoProfileForUser(req.profileId!);
    const workspace = await getUserWorkspace(req.profileId!);
    res.json(workspace);
  } catch (error) {
    console.error('POST /api/demo/seed failed:', error);
    res.status(500).json({ error: 'Failed to populate demo workspace.' });
  }
});

const settingsSchema = z.object({
  fullName: z.string().min(1).max(120).optional(),
  country: z.string().min(1).max(80).optional(),
  currency: currencyCodeSchema.optional(),
  language: z
    .string()
    .min(2)
    .max(10)
    .transform((v) => (v === 'ar' ? 'ar' : 'en'))
    .optional(),
  budgetingFrequency: z.enum(['monthly', 'weekly']).optional(),
  financialPriorities: z.array(z.string()).optional(),
  aiRecommendationStyle: z.enum(['conservative', 'balanced', 'growth']).optional(),
  aiEnabled: z.boolean().optional(),
  notifyBudgetAlerts: z.boolean().optional(),
  notifyBillReminders: z.boolean().optional(),
  notifySalaryArrivals: z.boolean().optional(),
  notifyGoalUpdates: z.boolean().optional(),
  minBalanceBuffer: z.number().min(0).max(1000000).optional(),
  activeBudgetMode: z.enum(['ai', 'custom', 'hybrid']).optional(),
  themePreference: z.enum(['light', 'dark', 'system']).optional(),
  monthlySalary: z.number().min(0).max(10000000).optional(),
  salaryFrequency: z.enum(['weekly', 'biweekly', 'monthly']).optional(),
  expectedSalaryDay: z.number().int().min(1).max(31).optional(),
});

apiRouter.patch('/settings', async (req: AuthRequest, res: Response) => {
  try {
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid settings input.' });
    }
    const d = parsed.data;
    const profileId = req.profileId!;

    await db.transaction(async (tx) => {
      const existingProfiles = await tx
        .select()
        .from(profiles)
        .where(eq(profiles.id, profileId))
        .limit(1);
      const activeCurrency = d.currency ?? existingProfiles[0]?.currency ?? 'GBP';

      const profileUpdates: Record<string, unknown> = { updatedAt: new Date() };
      if (d.fullName !== undefined) profileUpdates.fullName = d.fullName;
      if (d.country !== undefined) profileUpdates.country = d.country;
      // Updating display currency does NOT alter stored transaction amounts!
      if (d.currency !== undefined) profileUpdates.currency = d.currency;
      if (d.language !== undefined) profileUpdates.language = d.language;
      if (d.budgetingFrequency !== undefined) profileUpdates.budgetingFrequency = d.budgetingFrequency;

      await tx.update(profiles).set(profileUpdates).where(eq(profiles.id, profileId));

      const prefUpdates: Record<string, unknown> = { updatedAt: new Date() };
      if (d.financialPriorities !== undefined) prefUpdates.financialPriorities = d.financialPriorities;
      if (d.aiRecommendationStyle !== undefined) prefUpdates.aiRecommendationStyle = d.aiRecommendationStyle;
      if (d.aiEnabled !== undefined) prefUpdates.aiEnabled = d.aiEnabled;
      if (d.notifyBudgetAlerts !== undefined) prefUpdates.notifyBudgetAlerts = d.notifyBudgetAlerts;
      if (d.notifyBillReminders !== undefined) prefUpdates.notifyBillReminders = d.notifyBillReminders;
      if (d.notifySalaryArrivals !== undefined) prefUpdates.notifySalaryArrivals = d.notifySalaryArrivals;
      if (d.notifyGoalUpdates !== undefined) prefUpdates.notifyGoalUpdates = d.notifyGoalUpdates;
      if (d.minBalanceBuffer !== undefined) prefUpdates.minBalanceBuffer = d.minBalanceBuffer.toFixed(2);
      if (d.activeBudgetMode !== undefined) prefUpdates.activeBudgetMode = d.activeBudgetMode;
      if (d.themePreference !== undefined) prefUpdates.themePreference = d.themePreference;

      await tx.update(userPreferences).set(prefUpdates).where(eq(userPreferences.userId, profileId));

      if (d.activeBudgetMode !== undefined) {
        const targetBudgets = await tx
          .select({ id: budgets.id })
          .from(budgets)
          .where(and(eq(budgets.userId, profileId), eq(budgets.planType, d.activeBudgetMode)))
          .limit(1);
        if (targetBudgets.length > 0) {
          await tx
            .update(budgets)
            .set({ isActive: false, updatedAt: new Date() })
            .where(eq(budgets.userId, profileId));
          await tx
            .update(budgets)
            .set({ isActive: true, updatedAt: new Date() })
            .where(eq(budgets.id, targetBudgets[0].id));
        }
      }

      if (
        d.monthlySalary !== undefined ||
        d.salaryFrequency !== undefined ||
        d.expectedSalaryDay !== undefined
      ) {
        const existingSalaries = await tx
          .select()
          .from(incomeSources)
          .where(and(eq(incomeSources.userId, profileId), eq(incomeSources.sourceType, 'salary')))
          .orderBy(incomeSources.id)
          .limit(1);

        if (existingSalaries.length > 0) {
          const sal = existingSalaries[0];
          const nextAmt =
            d.monthlySalary !== undefined
              ? round2(d.monthlySalary).toFixed(2)
              : sal.expectedAmount;
          const nextFreq = d.salaryFrequency ?? sal.frequency;
          const nextDay = d.expectedSalaryDay ?? sal.expectedDay;

          await tx
            .update(incomeSources)
            .set({
              expectedAmount: nextAmt,
              currency: activeCurrency,
              frequency: nextFreq,
              expectedDay: nextDay,
              isActive: Number.parseFloat(nextAmt) > 0,
            })
            .where(eq(incomeSources.id, sal.id));

          await tx
            .update(recurringIncome)
            .set({
              amount: nextAmt,
              currency: activeCurrency,
              frequency: nextFreq,
            })
            .where(eq(recurringIncome.incomeSourceId, sal.id));
        } else if ((d.monthlySalary ?? 0) > 0) {
          const [createdSal] = await tx
            .insert(incomeSources)
            .values({
              userId: profileId,
              name: 'Primary Monthly Salary',
              sourceType: 'salary',
              expectedAmount: round2(d.monthlySalary!).toFixed(2),
              currency: activeCurrency,
              frequency: d.salaryFrequency ?? 'monthly',
              expectedDay: d.expectedSalaryDay ?? 25,
              isActive: true,
            })
            .returning();

          const today = new Date();
          const nextDate = new Date(
            today.getFullYear(),
            today.getMonth() + 1,
            Math.min(28, d.expectedSalaryDay ?? 25)
          )
            .toISOString()
            .slice(0, 10);

          await tx.insert(recurringIncome).values({
            userId: profileId,
            incomeSourceId: createdSal.id,
            amount: round2(d.monthlySalary!).toFixed(2),
            currency: activeCurrency,
            frequency: d.salaryFrequency ?? 'monthly',
            nextDepositDate: nextDate,
            autoProposeAllocation: true,
          });
        }
      }
    });

    const shouldRefreshBudgets =
      d.monthlySalary !== undefined ||
      d.currency !== undefined ||
      d.language !== undefined ||
      d.minBalanceBuffer !== undefined ||
      d.aiRecommendationStyle !== undefined ||
      d.financialPriorities !== undefined ||
      d.budgetingFrequency !== undefined;

    if (shouldRefreshBudgets) {
      await generateAndSaveBudgetsForUser(profileId, false);
    } else if (
      d.themePreference === undefined ||
      Object.keys(d).some((k) => k !== 'themePreference')
    ) {
      await refreshSmartAlerts(profileId);
    }

    const workspace = await getUserWorkspace(profileId);
    res.json(workspace);
  } catch (error) {
    console.error('PATCH /api/settings failed:', error);
    res.status(500).json({ error: 'Failed to update settings.' });
  }
});

// 3. Banking, Cards & Transfers
const cardPatchSchema = z.object({
  isFrozen: z.boolean().optional(),
  dailyLimit: z.number().min(10).max(50000).optional(),
  monthlyLimit: z.number().min(50).max(200000).optional(),
});

apiRouter.patch('/cards/:id', async (req: AuthRequest, res: Response) => {
  try {
    const cardId = Number.parseInt(String(req.params.id), 10);
    const parsed = cardPatchSchema.safeParse(req.body);
    if (!Number.isFinite(cardId) || !parsed.success) {
      return res.status(400).json({ error: 'Invalid card update request.' });
    }

    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (parsed.data.isFrozen !== undefined) updates.isFrozen = parsed.data.isFrozen;
    if (parsed.data.dailyLimit !== undefined) updates.dailyLimit = parsed.data.dailyLimit.toFixed(2);
    if (parsed.data.monthlyLimit !== undefined) updates.monthlyLimit = parsed.data.monthlyLimit.toFixed(2);

    const updated = await db
      .update(debitCards)
      .set(updates)
      .where(and(eq(debitCards.id, cardId), eq(debitCards.userId, req.profileId!)))
      .returning();

    if (updated.length === 0) return res.status(404).json({ error: 'Card not found.' });
    res.json(updated[0]);
  } catch (error) {
    console.error('PATCH /api/cards/:id failed:', error);
    res.status(500).json({ error: 'Failed to update debit card.' });
  }
});

const transferSchema = z.object({
  fromAccountId: z.number().int().positive(),
  toAccountId: z.number().int().positive().optional(),
  externalBeneficiary: z.string().max(120).optional(),
  amount: z.number().positive().max(1000000),
  note: z.string().max(240).optional(),
  idempotencyKey: z.string().min(6).max(120),
});

apiRouter.post('/transfers', rateLimit(20, 60000), async (req: AuthRequest, res: Response) => {
  try {
    const parsed = transferSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid transfer details.' });
    }
    const result = await transferFundsAtomic(req.profileId!, parsed.data);
    const workspace = await getUserWorkspace(req.profileId!);
    res.json({ ...result, workspace });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Transfer failed.' });
  }
});

// 4. Transactions
const txCreateSchema = z.object({
  accountId: z.number().int().positive().optional(),
  type: z.enum(['income', 'expense']),
  amount: z.number().positive().max(10000000),
  category: z.string().min(1).max(60),
  merchantOrSource: z.string().min(1).max(120),
  description: z.string().max(300).optional(),
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  isCardTransaction: z.boolean().optional(),
});

apiRouter.post('/transactions', rateLimit(40, 60000), async (req: AuthRequest, res: Response) => {
  try {
    const parsed = txCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid transaction payload.' });
    }
    const created = await addTransactionAtomic(req.profileId!, parsed.data);
    const workspace = await getUserWorkspace(req.profileId!);
    res.status(201).json({ transaction: created, workspace });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Failed to create transaction.' });
  }
});

const txUpdateSchema = z.object({
  amount: z.number().positive().max(10000000).optional(),
  category: z.string().min(1).max(60).optional(),
  merchantOrSource: z.string().min(1).max(120).optional(),
  description: z.string().max(300).optional(),
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

apiRouter.patch('/transactions/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = Number.parseInt(String(req.params.id), 10);
    const parsed = txUpdateSchema.safeParse(req.body);
    if (!Number.isFinite(id) || !parsed.success) {
      return res.status(400).json({ error: 'Invalid transaction edit.' });
    }
    const updated = await updateTransactionAtomic(req.profileId!, id, parsed.data);
    const workspace = await getUserWorkspace(req.profileId!);
    res.json({ transaction: updated, workspace });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Failed to edit transaction.' });
  }
});

apiRouter.delete('/transactions/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = Number.parseInt(String(req.params.id), 10);
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid transaction ID.' });
    await deleteTransactionAtomic(req.profileId!, id);
    const workspace = await getUserWorkspace(req.profileId!);
    res.json({ workspace });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Failed to delete transaction.' });
  }
});

// 5. Income Management & Salary/Bonus Allocation Workflow
const incomeRecordSchema = z.object({
  accountId: z.number().int().positive().optional(),
  amount: z.number().positive().max(10000000),
  sourceType: z.enum(['salary', 'bonus', 'commission', 'freelance', 'other']),
  sourceName: z.string().min(1).max(120),
  description: z.string().max(300).optional(),
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  idempotencyKey: z.string().min(6).max(120),
});

apiRouter.post('/income/deposit', rateLimit(20, 60000), async (req: AuthRequest, res: Response) => {
  try {
    const parsed = incomeRecordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid income deposit details.' });
    }
    const result = await recordIncomeAndPropose(req.profileId!, parsed.data);
    const workspace = await getUserWorkspace(req.profileId!);
    res.status(201).json({ ...result, workspace });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Income deposit failed.' });
  }
});

const incomeSourceSchema = z.object({
  name: z.string().min(1).max(120),
  sourceType: z.enum(['salary', 'bonus', 'commission', 'freelance', 'other']),
  expectedAmount: z.number().positive().max(10000000),
  currency: currencyCodeSchema.default('GBP'),
  frequency: z.enum(['weekly', 'biweekly', 'monthly', 'one_time']).default('monthly'),
  expectedDay: z.number().int().min(1).max(31).default(25),
});

apiRouter.post('/income/sources', async (req: AuthRequest, res: Response) => {
  try {
    const parsed = incomeSourceSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid income source.' });
    const d = parsed.data;

    const [created] = await db
      .insert(incomeSources)
      .values({
        userId: req.profileId!,
        name: d.name,
        sourceType: d.sourceType,
        expectedAmount: d.expectedAmount.toFixed(2),
        currency: d.currency,
        frequency: d.frequency,
        expectedDay: d.expectedDay,
        isActive: true,
      })
      .returning();

    if (d.frequency !== 'one_time') {
      const today = new Date();
      const nextDate = new Date(today.getFullYear(), today.getMonth() + 1, Math.min(28, d.expectedDay))
        .toISOString()
        .slice(0, 10);
      await db.insert(recurringIncome).values({
        userId: req.profileId!,
        incomeSourceId: created.id,
        amount: d.expectedAmount.toFixed(2),
        currency: d.currency,
        frequency: d.frequency,
        nextDepositDate: nextDate,
        autoProposeAllocation: true,
      });
    }

    await generateAndSaveBudgetsForUser(req.profileId!, false);
    const workspace = await getUserWorkspace(req.profileId!);
    res.status(201).json({ incomeSource: created, workspace });
  } catch (error) {
    console.error('POST /api/income/sources failed:', error);
    res.status(500).json({ error: 'Failed to create income source.' });
  }
});

const incomeSourcePatchSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  expectedAmount: z.number().positive().max(10000000).optional(),
  frequency: z.enum(['weekly', 'biweekly', 'monthly', 'one_time']).optional(),
  expectedDay: z.number().int().min(1).max(31).optional(),
  isActive: z.boolean().optional(),
});

apiRouter.patch('/income/sources/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = Number.parseInt(String(req.params.id), 10);
    const parsed = incomeSourcePatchSchema.safeParse(req.body);
    if (!Number.isFinite(id) || !parsed.success) {
      return res.status(400).json({ error: 'Invalid income source update.' });
    }
    const d = parsed.data;
    const updates: Record<string, unknown> = {};
    if (d.name !== undefined) updates.name = d.name;
    if (d.expectedAmount !== undefined) updates.expectedAmount = round2(d.expectedAmount).toFixed(2);
    if (d.frequency !== undefined) updates.frequency = d.frequency;
    if (d.expectedDay !== undefined) updates.expectedDay = d.expectedDay;
    if (d.isActive !== undefined) updates.isActive = d.isActive;

    const updated = await db
      .update(incomeSources)
      .set(updates)
      .where(and(eq(incomeSources.id, id), eq(incomeSources.userId, req.profileId!)))
      .returning();

    if (updated.length === 0) return res.status(404).json({ error: 'Income source not found.' });

    if (d.expectedAmount !== undefined || d.frequency !== undefined) {
      await db
        .update(recurringIncome)
        .set({
          ...(d.expectedAmount !== undefined ? { amount: round2(d.expectedAmount).toFixed(2) } : {}),
          ...(d.frequency !== undefined ? { frequency: d.frequency } : {}),
        })
        .where(eq(recurringIncome.incomeSourceId, id));
    }

    await generateAndSaveBudgetsForUser(req.profileId!, false);
    const workspace = await getUserWorkspace(req.profileId!);
    res.json({ incomeSource: updated[0], workspace });
  } catch (error) {
    console.error('PATCH /api/income/sources/:id failed:', error);
    res.status(500).json({ error: 'Failed to update income source.' });
  }
});

apiRouter.delete('/income/sources/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = Number.parseInt(String(req.params.id), 10);
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid ID.' });
    const deleted = await db
      .delete(incomeSources)
      .where(and(eq(incomeSources.id, id), eq(incomeSources.userId, req.profileId!)))
      .returning();
    if (deleted.length === 0) return res.status(404).json({ error: 'Income source not found.' });
    await generateAndSaveBudgetsForUser(req.profileId!, false);
    const workspace = await getUserWorkspace(req.profileId!);
    res.json({ workspace });
  } catch (error) {
    res.status(500).json({ error: 'Failed to remove income source.' });
  }
});

const allocationDecisionSchema = z.object({
  action: z.enum(['approve', 'reject']),
  editedItems: z
    .array(
      z.object({
        key: z.string(),
        label: z.string(),
        targetAccountType: z.enum(['main', 'savings', 'emergency', 'goal_pot']),
        suggestedAmount: z.number(),
        editedAmount: z.number().min(0),
        percentage: z.number(),
        reasoning: z.string(),
        goalId: z.number().optional(),
      })
    )
    .optional(),
});

apiRouter.post('/allocations/:id/decide', rateLimit(20, 60000), async (req: AuthRequest, res: Response) => {
  try {
    const id = Number.parseInt(String(req.params.id), 10);
    const parsed = allocationDecisionSchema.safeParse(req.body);
    if (!Number.isFinite(id) || !parsed.success) {
      return res.status(400).json({ error: 'Invalid allocation decision.' });
    }
    const executed = await executeAllocationProposal(
      req.profileId!,
      id,
      parsed.data.action,
      parsed.data.editedItems
    );
    const workspace = await getUserWorkspace(req.profileId!);
    res.json({ allocation: executed, workspace });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Allocation failed.' });
  }
});

// 6. AI Budget & Custom Budget Planner
apiRouter.post('/budgets/generate-ai', rateLimit(10, 60000), async (req: AuthRequest, res: Response) => {
  try {
    const result = await generateAndSaveBudgetsForUser(req.profileId!, true);
    const workspace = await getUserWorkspace(req.profileId!);
    res.json({ ...result, workspace });
  } catch (error) {
    res.status(500).json({ error: 'Failed to generate AI budget.' });
  }
});

const saveBudgetSchema = z.object({
  planType: z.enum(['ai', 'custom', 'hybrid']),
  period: z.enum(['monthly', 'weekly']).default('monthly'),
  items: z.array(
    z.object({
      categoryName: z.string().min(1),
      categoryType: z.enum(['essential', 'discretionary', 'savings', 'debt']),
      allocatedAmount: z.number().min(0),
      priority: z.number().int().min(1).max(20).default(5),
    })
  ),
  activatePlan: z.boolean().default(true),
});

apiRouter.post('/budgets/save', async (req: AuthRequest, res: Response) => {
  try {
    const parsed = saveBudgetSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid budget allocations.' });
    const profileId = req.profileId!;
    const { planType, period, items, activatePlan } = parsed.data;

    const totalSpendingLimit = round2(
      items.filter((i) => i.categoryType !== 'savings').reduce((s, i) => s + i.allocatedAmount, 0)
    );
    const savingsTarget = round2(
      items.filter((i) => i.categoryType === 'savings').reduce((s, i) => s + i.allocatedAmount, 0)
    );
    const totalAll = Math.max(1, totalSpendingLimit + savingsTarget);

    await db.transaction(async (tx) => {
      const profileRows = await tx.select().from(profiles).where(eq(profiles.id, profileId)).limit(1);
      const cur = profileRows[0]?.currency || 'GBP';

      const existing = await tx
        .select()
        .from(budgets)
        .where(and(eq(budgets.userId, profileId), eq(budgets.planType, planType)))
        .limit(1);

      let budgetId: number;
      if (existing.length > 0) {
        budgetId = existing[0].id;
        await tx
          .update(budgets)
          .set({
            period,
            totalLimit: totalSpendingLimit.toFixed(2),
            savingsTarget: savingsTarget.toFixed(2),
            currency: cur,
            isActive: activatePlan,
            updatedAt: new Date(),
          })
          .where(eq(budgets.id, budgetId));
        await tx.delete(budgetAllocations).where(eq(budgetAllocations.budgetId, budgetId));
      } else {
        const [created] = await tx
          .insert(budgets)
          .values({
            userId: profileId,
            name:
              planType === 'custom'
                ? 'My Custom Budget'
                : planType === 'hybrid'
                  ? 'Hybrid Blended Plan'
                  : 'AI Recommended Plan',
            planType,
            period,
            totalLimit: totalSpendingLimit.toFixed(2),
            savingsTarget: savingsTarget.toFixed(2),
            currency: cur,
            isActive: activatePlan,
          })
          .returning();
        budgetId = created.id;
      }

      if (activatePlan) {
        await tx
          .update(budgets)
          .set({ isActive: false, updatedAt: new Date() })
          .where(eq(budgets.userId, profileId));
        await tx
          .update(budgets)
          .set({ isActive: true, updatedAt: new Date() })
          .where(eq(budgets.id, budgetId));
        await tx
          .update(userPreferences)
          .set({ activeBudgetMode: planType, updatedAt: new Date() })
          .where(eq(userPreferences.userId, profileId));
      }

      await tx.insert(budgetAllocations).values(
        items.map((item) => ({
          userId: profileId,
          budgetId,
          categoryName: item.categoryName,
          categoryType: item.categoryType,
          allocatedAmount: round2(item.allocatedAmount).toFixed(2),
          aiRecommendedAmount: round2(item.allocatedAmount).toFixed(2),
          percentage: round2((item.allocatedAmount / totalAll) * 100).toFixed(2),
          aiReasoning:
            planType === 'custom'
              ? 'Custom user-controlled limit.'
              : 'Combined personal and AI preference.',
          priority: item.priority,
        }))
      );
    });

    await refreshSmartAlerts(profileId);
    const workspace = await getUserWorkspace(profileId);
    res.json({ workspace });
  } catch (error) {
    console.error('POST /api/budgets/save failed:', error);
    res.status(500).json({ error: 'Failed to save budget plan.' });
  }
});

// 7. Savings Goals
const goalCreateSchema = z.object({
  title: z.string().min(1).max(120),
  category: z.string().min(1).max(60),
  targetAmount: z.number().positive().max(100000000),
  currentAmount: z.number().min(0).max(100000000).default(0),
  targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  monthlyContribution: z.number().min(0).max(10000000).default(100),
  priority: z.number().int().min(1).max(10).default(3),
});

apiRouter.post('/goals', async (req: AuthRequest, res: Response) => {
  try {
    const parsed = goalCreateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid goal details.' });
    const d = parsed.data;

    const accounts = await db
      .select()
      .from(bankAccounts)
      .where(eq(bankAccounts.userId, req.profileId!));
    const isEmergencyGoal = d.category.trim().toLowerCase().includes('emergency');
    const savAcc =
      (isEmergencyGoal ? accounts.find((a) => a.accountType === 'emergency') : undefined) ??
      accounts.find((a) => a.accountType === 'savings') ??
      accounts[0];

    await db.insert(savingsGoals).values({
      userId: req.profileId!,
      accountId: savAcc?.id ?? null,
      title: d.title,
      category: d.category,
      targetAmount: round2(d.targetAmount).toFixed(2),
      currentAmount: round2(d.currentAmount).toFixed(2),
      targetDate: d.targetDate,
      monthlyContribution: round2(d.monthlyContribution).toFixed(2),
      priority: d.priority,
      status: d.currentAmount >= d.targetAmount ? 'completed' : 'active',
    });

    await refreshSmartAlerts(req.profileId!);
    const workspace = await getUserWorkspace(req.profileId!);
    res.status(201).json({ workspace });
  } catch (error) {
    res.status(500).json({ error: 'Failed to create savings goal.' });
  }
});

const goalContribSchema = z.object({
  amount: z.number().positive().max(10000000),
  contributionType: z.enum(['deposit', 'withdrawal']),
  note: z.string().max(240).optional(),
});

apiRouter.post('/goals/:id/contribute', rateLimit(25, 60000), async (req: AuthRequest, res: Response) => {
  try {
    const goalId = Number.parseInt(String(req.params.id), 10);
    const parsed = goalContribSchema.safeParse(req.body);
    if (!Number.isFinite(goalId) || !parsed.success) {
      return res.status(400).json({ error: 'Invalid goal contribution.' });
    }
    await contributeToGoalAtomic(req.profileId!, goalId, parsed.data);
    const workspace = await getUserWorkspace(req.profileId!);
    res.json({ workspace });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Goal update failed.' });
  }
});

apiRouter.delete('/goals/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = Number.parseInt(String(req.params.id), 10);
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid ID.' });
    const deleted = await db
      .delete(savingsGoals)
      .where(and(eq(savingsGoals.id, id), eq(savingsGoals.userId, req.profileId!)))
      .returning();
    if (deleted.length === 0) return res.status(404).json({ error: 'Savings goal not found.' });
    await refreshSmartAlerts(req.profileId!);
    const workspace = await getUserWorkspace(req.profileId!);
    res.json({ workspace });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete goal.' });
  }
});

// 8. Subscriptions
const subCreateSchema = z.object({
  name: z.string().min(1).max(120),
  amount: z.number().positive().max(100000),
  currency: currencyCodeSchema.default('GBP'),
  billingFrequency: z.enum(['weekly', 'monthly', 'quarterly', 'yearly']),
  nextPaymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  category: z.string().min(1).max(60).default('Subscriptions'),
});

apiRouter.post('/subscriptions', async (req: AuthRequest, res: Response) => {
  try {
    const parsed = subCreateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid subscription.' });
    const d = parsed.data;
    const monthlyEquiv = normalizeMonthlySubscriptionCost(d.amount, d.billingFrequency);

    await db.insert(subscriptions).values({
      userId: req.profileId!,
      name: d.name,
      amount: round2(d.amount).toFixed(2),
      currency: d.currency,
      billingFrequency: d.billingFrequency,
      nextPaymentDate: d.nextPaymentDate,
      category: d.category,
      isActive: true,
      isFlaggedExpensive: monthlyEquiv >= 50,
    });

    await refreshSmartAlerts(req.profileId!);
    const workspace = await getUserWorkspace(req.profileId!);
    res.status(201).json({ workspace });
  } catch (error) {
    res.status(500).json({ error: 'Failed to add subscription.' });
  }
});

apiRouter.patch('/subscriptions/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = Number.parseInt(String(req.params.id), 10);
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid ID.' });
    const isActive = typeof req.body?.isActive === 'boolean' ? req.body.isActive : undefined;
    if (isActive === undefined) return res.status(400).json({ error: 'Missing isActive flag.' });

    const updated = await db
      .update(subscriptions)
      .set({ isActive, updatedAt: new Date() })
      .where(and(eq(subscriptions.id, id), eq(subscriptions.userId, req.profileId!)))
      .returning();
    if (updated.length === 0) return res.status(404).json({ error: 'Subscription not found.' });

    await refreshSmartAlerts(req.profileId!);
    const workspace = await getUserWorkspace(req.profileId!);
    res.json({ workspace });
  } catch (error) {
    res.status(500).json({ error: 'Failed to update subscription.' });
  }
});

apiRouter.delete('/subscriptions/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = Number.parseInt(String(req.params.id), 10);
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid ID.' });
    const deleted = await db
      .delete(subscriptions)
      .where(and(eq(subscriptions.id, id), eq(subscriptions.userId, req.profileId!)))
      .returning();
    if (deleted.length === 0) return res.status(404).json({ error: 'Subscription not found.' });
    await refreshSmartAlerts(req.profileId!);
    const workspace = await getUserWorkspace(req.profileId!);
    res.json({ workspace });
  } catch (error) {
    res.status(500).json({ error: 'Failed to remove subscription.' });
  }
});

// 9. Bills & Debts / Installments
const billCreateSchema = z.object({
  title: z.string().min(1).max(120),
  category: z.string().min(1).max(60).default('Utilities'),
  amount: z.number().positive().max(1000000),
  currency: currencyCodeSchema.default('GBP'),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  frequency: z.enum(['monthly', 'quarterly', 'yearly', 'one_time']).default('monthly'),
  isEssential: z.boolean().default(true),
});

apiRouter.post('/bills', async (req: AuthRequest, res: Response) => {
  try {
    const parsed = billCreateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid bill details.' });
    const d = parsed.data;
    await db.insert(bills).values({
      userId: req.profileId!,
      title: d.title,
      category: d.category,
      amount: round2(d.amount).toFixed(2),
      currency: d.currency,
      dueDate: d.dueDate,
      frequency: d.frequency,
      isEssential: d.isEssential,
      isPaid: false,
    });
    await refreshSmartAlerts(req.profileId!);
    const workspace = await getUserWorkspace(req.profileId!);
    res.status(201).json({ workspace });
  } catch (error) {
    res.status(500).json({ error: 'Failed to create bill.' });
  }
});

apiRouter.post('/bills/:id/pay', rateLimit(25, 60000), async (req: AuthRequest, res: Response) => {
  try {
    const id = Number.parseInt(String(req.params.id), 10);
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid bill ID.' });

    await payBillAtomic(req.profileId!, id);
    const workspace = await getUserWorkspace(req.profileId!);
    res.json({ workspace });
  } catch (error) {
    if (error instanceof AccountLinkingError) {
      return res.status(error.status).json({ error: error.message });
    }
    res.status(400).json({ error: error instanceof Error ? error.message : 'Failed to pay bill.' });
  }
});

apiRouter.delete('/bills/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = Number.parseInt(String(req.params.id), 10);
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid ID.' });
    const deleted = await db
      .delete(bills)
      .where(and(eq(bills.id, id), eq(bills.userId, req.profileId!)))
      .returning();
    if (deleted.length === 0) return res.status(404).json({ error: 'Bill not found.' });
    await refreshSmartAlerts(req.profileId!);
    const workspace = await getUserWorkspace(req.profileId!);
    res.json({ workspace });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete bill.' });
  }
});

const debtCreateSchema = z.object({
  name: z.string().min(1).max(120),
  lender: z.string().max(120).default(''),
  debtType: z.enum(['installment', 'loan', 'credit_card', 'mortgage']).default('installment'),
  totalPrincipal: z.number().positive().max(100000000),
  outstandingBalance: z.number().positive().max(100000000),
  monthlyInstallment: z.number().positive().max(1000000),
  interestRate: z.number().min(0).max(100).default(0),
  dueDay: z.number().int().min(1).max(31).default(15),
  nextDueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  remainingInstallments: z.number().int().min(1).max(600),
  repaymentTerms: z.string().max(240).default('Standard monthly installment'),
});

apiRouter.post('/debts', async (req: AuthRequest, res: Response) => {
  try {
    const parsed = debtCreateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid debt entry.' });
    const d = parsed.data;
    await db.insert(debts).values({
      userId: req.profileId!,
      name: d.name,
      lender: d.lender,
      debtType: d.debtType,
      totalPrincipal: round2(d.totalPrincipal).toFixed(2),
      outstandingBalance: round2(d.outstandingBalance).toFixed(2),
      monthlyInstallment: round2(d.monthlyInstallment).toFixed(2),
      interestRate: d.interestRate.toFixed(3),
      dueDay: d.dueDay,
      nextDueDate: d.nextDueDate,
      remainingInstallments: d.remainingInstallments,
      repaymentTerms: d.repaymentTerms,
    });
    await refreshSmartAlerts(req.profileId!);
    const workspace = await getUserWorkspace(req.profileId!);
    res.status(201).json({ workspace });
  } catch (error) {
    res.status(500).json({ error: 'Failed to record debt.' });
  }
});

apiRouter.post('/debts/:id/pay-installment', rateLimit(20, 60000), async (req: AuthRequest, res: Response) => {
  try {
    const id = Number.parseInt(String(req.params.id), 10);
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid ID.' });

    await payDebtInstallmentAtomic(req.profileId!, id);
    const workspace = await getUserWorkspace(req.profileId!);
    res.json({ workspace });
  } catch (error) {
    if (error instanceof AccountLinkingError) {
      return res.status(error.status).json({ error: error.message });
    }
    res.status(400).json({ error: error instanceof Error ? error.message : 'Payment failed.' });
  }
});

apiRouter.delete('/debts/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = Number.parseInt(String(req.params.id), 10);
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid ID.' });
    const deleted = await db
      .delete(debts)
      .where(and(eq(debts.id, id), eq(debts.userId, req.profileId!)))
      .returning();
    if (deleted.length === 0) return res.status(404).json({ error: 'Debt record not found.' });
    await refreshSmartAlerts(req.profileId!);
    const workspace = await getUserWorkspace(req.profileId!);
    res.json({ workspace });
  } catch (error) {
    res.status(500).json({ error: 'Failed to remove debt record.' });
  }
});

// 10. Alerts & Notifications
apiRouter.post('/alerts/:id/read', async (req: AuthRequest, res: Response) => {
  try {
    const id = Number.parseInt(String(req.params.id), 10);
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid ID.' });
    const updated = await db
      .update(financialAlerts)
      .set({ isRead: true })
      .where(and(eq(financialAlerts.id, id), eq(financialAlerts.userId, req.profileId!)))
      .returning();
    if (updated.length === 0) return res.status(404).json({ error: 'Alert not found.' });
    const workspace = await getUserWorkspace(req.profileId!);
    res.json({ workspace });
  } catch (error) {
    res.status(500).json({ error: 'Failed to mark alert read.' });
  }
});

apiRouter.post('/notifications/read-all', async (req: AuthRequest, res: Response) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.userId, req.profileId!));
    await db
      .update(financialAlerts)
      .set({ isRead: true })
      .where(eq(financialAlerts.userId, req.profileId!));
    const workspace = await getUserWorkspace(req.profileId!);
    res.json({ workspace });
  } catch (error) {
    res.status(500).json({ error: 'Failed to mark notifications read.' });
  }
});

// 11. What-If Financial Scenarios (read-only simulation with optional saved snapshot; NEVER modifies balances/transactions!)
const scenarioSaveSchema = z.object({
  name: z.string().min(1).max(120),
  salaryChangePct: z.number().min(-90).max(500).default(0),
  expenseDeltaMonthly: z.number().min(-50000).max(50000).default(0),
  rentDeltaMonthly: z.number().min(-50000).max(50000).default(0),
  oneTimeBonus: z.number().min(0).max(1000000).default(0),
  extraSavingsPct: z.number().min(-50).max(80).default(0),
});

apiRouter.post('/scenarios', async (req: AuthRequest, res: Response) => {
  try {
    const parsed = scenarioSaveSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid scenario parameters.' });
    const d = parsed.data;
    const ws = await getUserWorkspace(req.profileId!);

    const simIncome = ws.analytics.effectiveMonthlyIncome * (1 + d.salaryChangePct / 100);
    const simExpenses = Math.max(
      0,
      ws.analytics.monthlyExpensesThisMonth + d.expenseDeltaMonthly + d.rentDeltaMonthly
    );
    const baseNet = Math.max(0, simIncome - simExpenses);
    const extraSave = simIncome * (d.extraSavingsPct / 100);
    const simMonthlySavings = round2(Math.max(0, baseNet + extraSave));

    const series = buildForecastSeries({
      startingSavings: ws.analytics.totalSavingsBalance + d.oneTimeBonus,
      currentMonthlySavings: ws.analytics.currentMonthlySavings,
      aiMonthlySavings: ws.analytics.aiRecommendedMonthlySavings,
      whatIfMonthlySavings: simMonthlySavings,
    });

    const getVal = (label: string) =>
      series.find((p) => p.label === label)?.whatIfPlan ?? 0;

    const [saved] = await db
      .insert(financialScenarios)
      .values({
        userId: req.profileId!,
        name: d.name,
        scenarioType: 'what_if',
        assumptions: d,
        projected3m: getVal('3M').toFixed(2),
        projected6m: getVal('6M').toFixed(2),
        projected1y: getVal('1Y').toFixed(2),
        projected3y: getVal('3Y').toFixed(2),
        projected5y: getVal('5Y').toFixed(2),
      })
      .returning();

    const workspace = await getUserWorkspace(req.profileId!);
    res.status(201).json({ scenario: saved, series, workspace });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save financial scenario.' });
  }
});

// 12. Ask THAKHIRA AI Assistant
const askSchema = z.object({
  question: z.string().min(2).max(1000),
  language: z.enum(['en', 'ar']).optional(),
});

apiRouter.post('/ai/ask', rateLimit(15, 60000), async (req: AuthRequest, res: Response) => {
  try {
    const parsed = askSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Please enter a valid question.' });
    const profileId = req.profileId!;
    const ws = await getUserWorkspace(profileId);
    const cur = ws.profile.currency;
    const requestedLang =
      parsed.data.language ?? (ws.profile.language === 'ar' ? 'ar' : 'en');

    const snapshot: FinancialSnapshotForAi = {
      fullName: ws.profile.fullName,
      country: ws.profile.country,
      currency: cur,
      language: requestedLang,
      monthlyIncome: ws.analytics.effectiveMonthlyIncome,
      monthlyExpenses: ws.analytics.monthlyExpensesThisMonth,
      monthlyExpensesLastMonth: ws.analytics.monthlyExpensesLastMonth,
      availableBalance: ws.analytics.safeToSpend.mainAvailableBalance,
      totalBalance: ws.analytics.totalAccountBalance,
      totalSavingsBalance: ws.analytics.totalSavingsBalance,
      safeToSpendToday: ws.analytics.safeToSpend.safeToSpendToday,
      suggestedWeeklyAllowance: ws.analytics.safeToSpend.suggestedWeeklyAllowance,
      remainingDaysInMonth: ws.analytics.safeToSpend.remainingDaysInMonth,
      emergencyBalance: ws.analytics.emergencyBalance,
      minBalanceBuffer: ws.analytics.safeToSpend.minBalanceBuffer,
      monthlySubscriptionsCost: ws.analytics.monthlySubscriptionsCost,
      monthlyDebtInstallments: ws.analytics.monthlyDebtInstallments,
      monthlyGoalCommitments: ws.analytics.safeToSpend.monthlyGoalCommitments,
      unpaidBillsTotal: ws.analytics.safeToSpend.upcomingUnpaidBills,
      categoryTotalsThisMonth: ws.analytics.categoryTotalsThisMonth,
      categoryTotalsLastMonth: ws.analytics.categoryTotalsLastMonth,
      goals: ws.savingsGoals.map((g) => ({
        title: g.title,
        current: toNum(g.currentAmount),
        target: toNum(g.targetAmount),
        targetDate: g.targetDate,
        monthlyContribution: toNum(g.monthlyContribution),
      })),
      debts: ws.debts.map((d) => ({
        name: d.name,
        monthlyInstallment: toNum(d.monthlyInstallment),
        outstandingBalance: toNum(d.outstandingBalance),
        remainingInstallments: d.remainingInstallments,
      })),
      transactionCount: ws.transactions.length,
      hasSufficientHistory: ws.transactions.length >= 6,
    };

    const result = await askSpendGuardAssistant({
      question: parsed.data.question,
      snapshot,
      recentTransactions: ws.transactions.map((t) => ({
        date: t.transactionDate,
        type: t.type,
        category: t.category,
        merchant: t.merchantOrSource,
        amount: convertCurrency(toNum(t.amount), t.currency, cur),
      })),
      subscriptions: ws.subscriptions.map((s) => ({
        name: s.name,
        amount: toNum(s.amount),
        frequency: s.billingFrequency,
      })),
      bills: ws.bills.map((b) => ({
        title: b.title,
        amount: toNum(b.amount),
        dueDate: b.dueDate,
        isPaid: b.isPaid,
      })),
      chatHistory: ws.chatMessages.map((m) => ({
        role: m.role === 'user' ? 'user' : 'assistant',
        content: m.content,
      })),
    });

    await db.insert(chatMessages).values([
      {
        userId: profileId,
        role: 'user',
        content: parsed.data.question,
      },
      {
        userId: profileId,
        role: 'assistant',
        content: result.answer,
        referencedMetrics: {
          currency: cur,
          monthlyIncome: snapshot.monthlyIncome,
          monthlyExpenses: snapshot.monthlyExpenses,
          safeToSpendToday: snapshot.safeToSpendToday,
          usedAi: result.usedAi,
        },
      },
    ]);

    const updatedMessages = await db
      .select()
      .from(chatMessages)
      .where(eq(chatMessages.userId, profileId))
      .orderBy(chatMessages.id)
      .limit(50);

    res.json({ answer: result.answer, usedAi: result.usedAi, messages: updatedMessages });
  } catch (error) {
    console.error('POST /api/ai/ask failed:', error);
    res.status(500).json({ error: 'Unable to answer right now. Please try again.' });
  }
});

apiRouter.delete('/ai/chat', async (req: AuthRequest, res: Response) => {
  try {
    await db.delete(chatMessages).where(eq(chatMessages.userId, req.profileId!));
    res.json({ cleared: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to clear chat history.' });
  }
});

// Audit log endpoint for transparency
apiRouter.get('/audit-logs', async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.userId, req.profileId!))
      .orderBy(desc(auditLogs.createdAt))
      .limit(30);
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to load audit log.' });
  }
});

import { and, asc, desc, eq, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  bankAccounts,
  bills,
  budgetAllocations,
  budgetCategories,
  budgets,
  chatMessages,
  debitCards,
  debts,
  financialAlerts,
  financialInsights,
  financialScenarios,
  incomeSources,
  notifications,
  profiles,
  recurringIncome,
  salaryAllocations,
  savingsContributions,
  savingsGoals,
  subscriptions,
  transactions,
  userPreferences,
  type AllocationProposalItem,
} from '../db/schema.ts';
import { convertCurrency } from '../shared/currencies.ts';
import {
  buildDeterministicAllocationProposal,
  buildDeterministicBudgetRecommendations,
  buildForecastSeries,
  buildPlainLanguageConclusions,
  computeFinancialHealthScore,
  computeSafeToSpend,
  getMonthPrefix,
  normalizeMonthlySubscriptionCost,
  round2,
  toNum,
} from './finance-engine.ts';
import { enhanceBudgetWithGemini, type FinancialSnapshotForAi } from './ai.ts';
import { normalizeLanguage, translateCategory } from '../i18n/index.ts';

function dateStr(daysOffset = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return d.toISOString().slice(0, 10);
}

function makeAccountNumber(seed: number, suffix: string): string {
  const num = String(10000000 + ((seed * 7919) % 89999999));
  return `SG-${suffix}-${num.slice(0, 4)}-${num.slice(4, 8)}`;
}

export async function getOrCreateProfile(
  uid: string,
  email: string,
  fullName = '',
  options?: {
    passwordHash?: string | null;
    language?: string;
    emailVerified?: boolean;
    emailVerifiedAt?: Date | null;
  }
) {
  try {
    const existing = await db.select().from(profiles).where(eq(profiles.uid, uid)).limit(1);
    if (existing.length > 0) {
      return existing[0];
    }

    return await db.transaction(async (tx) => {
      const normalizedLang = options?.language ? normalizeLanguage(options.language) : 'en';
      const inserted = await tx
        .insert(profiles)
        .values({
          uid,
          email: email || 'user@thakhira.app',
          fullName: fullName || (email ? email.split('@')[0] : 'THAKHIRA User'),
          passwordHash: options?.passwordHash ?? null,
          emailVerified: options?.emailVerified ?? false,
          emailVerifiedAt: options?.emailVerifiedAt ?? null,
          country: 'United Kingdom',
          currency: 'GBP',
          language: normalizedLang,
          budgetingFrequency: 'monthly',
          onboardingCompleted: false,
          onboardingStep: 1,
        })
        .onConflictDoUpdate({
          target: profiles.uid,
          set: { email: email || 'user@thakhira.app', updatedAt: new Date() },
        })
        .returning();

      const profile = inserted[0];

      // Ensure user preferences exist
      await tx
        .insert(userPreferences)
        .values({
          userId: profile.id,
          financialPriorities: ['emergency_fund', 'savings', 'bills'],
          aiRecommendationStyle: 'balanced',
          aiEnabled: true,
          minBalanceBuffer: '250.00',
          activeBudgetMode: 'ai',
        })
        .onConflictDoNothing({ target: userPreferences.userId });

      // Ensure core simulated accounts exist
      const existingAccounts = await tx
        .select()
        .from(bankAccounts)
        .where(eq(bankAccounts.userId, profile.id));

      if (existingAccounts.length === 0) {
        const mainAcc = await tx
          .insert(bankAccounts)
          .values({
            userId: profile.id,
            accountName: 'Main Everyday Account',
            accountType: 'main',
            accountIdentifier: makeAccountNumber(profile.id, 'CHK'),
            currency: profile.currency,
            availableBalance: '0.00',
            totalBalance: '0.00',
            isPrimary: true,
            isSimulated: true,
          })
          .returning();

        await tx.insert(bankAccounts).values([
          {
            userId: profile.id,
            accountName: 'Savings Vault',
            accountType: 'savings',
            accountIdentifier: makeAccountNumber(profile.id + 11, 'SAV'),
            currency: profile.currency,
            availableBalance: '0.00',
            totalBalance: '0.00',
            isPrimary: false,
            isSimulated: true,
          },
          {
            userId: profile.id,
            accountName: 'Emergency Reserve',
            accountType: 'emergency',
            accountIdentifier: makeAccountNumber(profile.id + 29, 'EMG'),
            currency: profile.currency,
            availableBalance: '0.00',
            totalBalance: '0.00',
            isPrimary: false,
            isSimulated: true,
          },
        ]);

        await tx.insert(debitCards).values({
          userId: profile.id,
          accountId: mainAcc[0].id,
          cardLabel: 'THAKHIRA Virtual Debit',
          last4: String(1000 + ((profile.id * 373) % 8999)),
          brand: 'THAKHIRA Debit',
          expiryDisplay: '09/29',
          isFrozen: false,
          dailyLimit: '500.00',
          monthlyLimit: '3000.00',
        });
      }

      return profile;
    });
  } catch (error) {
    console.error('Database error in getOrCreateProfile:', error);
    throw new Error('Unable to initialize user profile.', { cause: error });
  }
}

export class AccountLinkingError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'AccountLinkingError';
    this.status = status;
    this.code = code;
  }
}

export async function resolveOrCreateFirebaseProfile(params: {
  firebaseUid: string;
  email: string;
  fullName?: string;
  emailVerified: boolean;
  signInProvider?: string;
}) {
  const firebaseUid = params.firebaseUid.trim();
  const normalizedEmail = params.email.trim().toLowerCase();
  const safeName = (params.fullName || '').trim();
  const emailVerified = params.emailVerified === true;

  if (!firebaseUid) {
    throw new AccountLinkingError('Missing Firebase user identifier.', 401, 'INVALID_FIREBASE_UID');
  }

  try {
    return await db.transaction(async (tx) => {
      // Serialize concurrent sign-in requests for the same email or Firebase UID
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${`thakhira_fb_uid:${firebaseUid}`}))`
      );
      if (normalizedEmail) {
        await tx.execute(
          sql`SELECT pg_advisory_xact_lock(hashtext(${`thakhira_email:${normalizedEmail}`}))`
        );
      }

      const now = new Date();

      // 1. Check if a profile is already linked to this exact Firebase UID (via google_uid or uid)
      const existingByUidRows = await tx
        .select()
        .from(profiles)
        .where(or(eq(profiles.googleUid, firebaseUid), eq(profiles.uid, firebaseUid)))
        .orderBy(asc(profiles.id))
        .limit(1);

      if (existingByUidRows.length > 0) {
        const existing = existingByUidRows[0];
        const updates: Partial<typeof profiles.$inferInsert> = {};

        if (!existing.googleUid) {
          updates.googleUid = firebaseUid;
          updates.googleLinkedAt = existing.googleLinkedAt ?? now;
        }
        if (emailVerified && !existing.emailVerified) {
          updates.emailVerified = true;
          updates.emailVerifiedAt = existing.emailVerifiedAt ?? now;
        }
        if (!existing.fullName && safeName) {
          updates.fullName = safeName;
        }

        if (Object.keys(updates).length > 0) {
          updates.updatedAt = now;
          const [updated] = await tx
            .update(profiles)
            .set(updates)
            .where(eq(profiles.id, existing.id))
            .returning();
          return updated ?? existing;
        }
        return existing;
      }

      // 2. Check if an existing account already owns this email address
      if (normalizedEmail) {
        const existingByEmailRows = await tx
          .select()
          .from(profiles)
          .where(sql`lower(trim(${profiles.email})) = ${normalizedEmail}`)
          .orderBy(asc(profiles.id))
          .limit(1);

        if (existingByEmailRows.length > 0) {
          const existing = existingByEmailRows[0];

          // Never link to an existing account unless Google verified the email
          if (!emailVerified) {
            throw new AccountLinkingError(
              'Please verify your Google email address before linking it to an existing account.',
              403,
              'GOOGLE_EMAIL_NOT_VERIFIED'
            );
          }

          // Never overwrite an account already linked to a different Google UID
          if (existing.googleUid && existing.googleUid !== firebaseUid) {
            throw new AccountLinkingError(
              'This email address is already linked to another Google account.',
              409,
              'GOOGLE_ACCOUNT_CONFLICT'
            );
          }

          // Link Google UID strictly to the existing profile while preserving id, uid, passwordHash, and all financial data
          const [linked] = await tx
            .update(profiles)
            .set({
              googleUid: firebaseUid,
              googleLinkedAt: existing.googleLinkedAt ?? now,
              emailVerified: true,
              emailVerifiedAt: existing.emailVerifiedAt ?? now,
              fullName: existing.fullName || safeName || normalizedEmail.split('@')[0],
              updatedAt: now,
            })
            .where(eq(profiles.id, existing.id))
            .returning();

          await tx.insert(auditLogs).values({
            userId: existing.id,
            action: 'account_linked_google',
            entityType: 'profile',
            entityId: String(existing.id),
            details: {
              provider: params.signInProvider || 'google.com',
              email: normalizedEmail,
              preservedLocalCredentials: Boolean(existing.passwordHash),
            },
          });

          return linked ?? existing;
        }
      }

      // 3. New Google Sign-In user: require verified email before creating a profile
      if (!normalizedEmail || !emailVerified) {
        throw new AccountLinkingError(
          'A verified Google email address is required to sign in.',
          403,
          'GOOGLE_EMAIL_NOT_VERIFIED'
        );
      }

      const [profile] = await tx
        .insert(profiles)
        .values({
          uid: firebaseUid,
          googleUid: firebaseUid,
          googleLinkedAt: now,
          email: normalizedEmail,
          emailVerified: true,
          emailVerifiedAt: now,
          fullName: safeName || normalizedEmail.split('@')[0] || 'THAKHIRA User',
          country: 'United Kingdom',
          currency: 'GBP',
          language: 'en',
          budgetingFrequency: 'monthly',
          onboardingCompleted: false,
          onboardingStep: 1,
        })
        .returning();

      await tx
        .insert(userPreferences)
        .values({
          userId: profile.id,
          financialPriorities: ['emergency_fund', 'savings', 'bills'],
          aiRecommendationStyle: 'balanced',
          aiEnabled: true,
          minBalanceBuffer: '250.00',
          activeBudgetMode: 'ai',
        })
        .onConflictDoNothing({ target: userPreferences.userId });

      const existingAccounts = await tx
        .select()
        .from(bankAccounts)
        .where(eq(bankAccounts.userId, profile.id));

      if (existingAccounts.length === 0) {
        const mainAcc = await tx
          .insert(bankAccounts)
          .values({
            userId: profile.id,
            accountName: 'Main Everyday Account',
            accountType: 'main',
            accountIdentifier: makeAccountNumber(profile.id, 'CHK'),
            currency: profile.currency,
            availableBalance: '0.00',
            totalBalance: '0.00',
            isPrimary: true,
            isSimulated: true,
          })
          .returning();

        await tx.insert(bankAccounts).values([
          {
            userId: profile.id,
            accountName: 'Savings Vault',
            accountType: 'savings',
            accountIdentifier: makeAccountNumber(profile.id + 11, 'SAV'),
            currency: profile.currency,
            availableBalance: '0.00',
            totalBalance: '0.00',
            isPrimary: false,
            isSimulated: true,
          },
          {
            userId: profile.id,
            accountName: 'Emergency Reserve',
            accountType: 'emergency',
            accountIdentifier: makeAccountNumber(profile.id + 29, 'EMG'),
            currency: profile.currency,
            availableBalance: '0.00',
            totalBalance: '0.00',
            isPrimary: false,
            isSimulated: true,
          },
        ]);

        await tx.insert(debitCards).values({
          userId: profile.id,
          accountId: mainAcc[0].id,
          cardLabel: 'THAKHIRA Virtual Debit',
          last4: String(1000 + ((profile.id * 373) % 8999)),
          brand: 'THAKHIRA Debit',
          expiryDisplay: '09/29',
          isFrozen: false,
          dailyLimit: '500.00',
          monthlyLimit: '3000.00',
        });
      }

      return profile;
    });
  } catch (error) {
    if (error instanceof AccountLinkingError) {
      throw error;
    }
    console.error('Database error in resolveOrCreateFirebaseProfile:', error);
    throw new Error('Unable to initialize or link user profile.', { cause: error });
  }
}

export async function getUserWorkspace(profileId: number) {
  try {
    const [
      profileRows,
      prefRows,
      accountRows,
      cardRows,
      txRows,
      incomeSourceRows,
      recurringIncomeRows,
      budgetRows,
      allocationRows,
      goalRows,
      subRows,
      billRows,
      debtRows,
      salaryAllocRows,
      alertRows,
      insightRows,
      scenarioRows,
      notificationRows,
      chatRows,
    ] = await Promise.all([
      db.select().from(profiles).where(eq(profiles.id, profileId)).limit(1),
      db.select().from(userPreferences).where(eq(userPreferences.userId, profileId)).limit(1),
      db.select().from(bankAccounts).where(eq(bankAccounts.userId, profileId)).orderBy(bankAccounts.id),
      db.select().from(debitCards).where(eq(debitCards.userId, profileId)).orderBy(debitCards.id),
      db
        .select()
        .from(transactions)
        .where(eq(transactions.userId, profileId))
        .orderBy(desc(transactions.transactionDate), desc(transactions.id))
        .limit(250),
      db.select().from(incomeSources).where(eq(incomeSources.userId, profileId)).orderBy(incomeSources.id),
      db.select().from(recurringIncome).where(eq(recurringIncome.userId, profileId)).orderBy(recurringIncome.id),
      db.select().from(budgets).where(eq(budgets.userId, profileId)).orderBy(budgets.id),
      db.select().from(budgetAllocations).where(eq(budgetAllocations.userId, profileId)).orderBy(budgetAllocations.id),
      db.select().from(savingsGoals).where(eq(savingsGoals.userId, profileId)).orderBy(savingsGoals.priority, savingsGoals.id),
      db.select().from(subscriptions).where(eq(subscriptions.userId, profileId)).orderBy(subscriptions.nextPaymentDate),
      db.select().from(bills).where(eq(bills.userId, profileId)).orderBy(bills.dueDate),
      db.select().from(debts).where(eq(debts.userId, profileId)).orderBy(debts.nextDueDate),
      db
        .select()
        .from(salaryAllocations)
        .where(eq(salaryAllocations.userId, profileId))
        .orderBy(desc(salaryAllocations.createdAt)),
      db
        .select()
        .from(financialAlerts)
        .where(eq(financialAlerts.userId, profileId))
        .orderBy(desc(financialAlerts.createdAt))
        .limit(30),
      db
        .select()
        .from(financialInsights)
        .where(eq(financialInsights.userId, profileId))
        .orderBy(desc(financialInsights.createdAt))
        .limit(20),
      db
        .select()
        .from(financialScenarios)
        .where(eq(financialScenarios.userId, profileId))
        .orderBy(desc(financialScenarios.createdAt)),
      db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, profileId))
        .orderBy(desc(notifications.createdAt))
        .limit(30),
      db
        .select()
        .from(chatMessages)
        .where(eq(chatMessages.userId, profileId))
        .orderBy(chatMessages.id)
        .limit(50),
    ]);

    const profile = profileRows[0];
    const preferences = prefRows[0];
    if (!profile) {
      throw new Error('Profile not found');
    }

    const cur = profile.currency || 'GBP';
    const lang = normalizeLanguage(profile.language);
    const now = new Date();
    const thisMonth = getMonthPrefix(0, now);
    const lastMonth = getMonthPrefix(-1, now);

    const monthlyIncomeThisMonth = round2(
      txRows
        .filter((t) => t.type === 'income' && t.transactionDate.startsWith(thisMonth))
        .reduce((s, t) => s + convertCurrency(toNum(t.amount), t.currency, cur), 0)
    );

    const declaredMonthlyIncome = round2(
      incomeSourceRows
        .filter((i) => i.isActive && i.sourceType === 'salary')
        .reduce((s, i) => s + convertCurrency(toNum(i.expectedAmount), i.currency, cur), 0)
    );

    const effectiveMonthlyIncome = monthlyIncomeThisMonth > 0 ? monthlyIncomeThisMonth : declaredMonthlyIncome;

    const monthlyExpensesThisMonth = round2(
      txRows
        .filter((t) => t.type === 'expense' && t.transactionDate.startsWith(thisMonth))
        .reduce((s, t) => s + convertCurrency(toNum(t.amount), t.currency, cur), 0)
    );

    const monthlyIncomeLastMonth = round2(
      txRows
        .filter((t) => t.type === 'income' && t.transactionDate.startsWith(lastMonth))
        .reduce((s, t) => s + convertCurrency(toNum(t.amount), t.currency, cur), 0)
    );

    const monthlyExpensesLastMonth = round2(
      txRows
        .filter((t) => t.type === 'expense' && t.transactionDate.startsWith(lastMonth))
        .reduce((s, t) => s + convertCurrency(toNum(t.amount), t.currency, cur), 0)
    );

    const totalAccountBalance = round2(
      accountRows.reduce((s, a) => s + convertCurrency(toNum(a.totalBalance), a.currency, cur), 0)
    );

    const totalSavingsBalance = round2(
      accountRows
        .filter((a) => a.accountType !== 'main')
        .reduce((s, a) => s + convertCurrency(toNum(a.totalBalance), a.currency, cur), 0)
    );

    const emergencyBalance = round2(
      accountRows
        .filter((a) => a.accountType === 'emergency')
        .reduce((s, a) => s + convertCurrency(toNum(a.totalBalance), a.currency, cur), 0)
    );

    const activeMode = preferences?.activeBudgetMode || 'ai';
    const activeBudget =
      budgetRows.find((b) => b.planType === activeMode) ??
      budgetRows.find((b) => b.isActive) ??
      budgetRows[0];

    const activeBudgetLimit = activeBudget ? toNum(activeBudget.totalLimit) : effectiveMonthlyIncome * 0.8;

    const safeToSpend = computeSafeToSpend({
      accounts: accountRows,
      bills: billRows,
      debts: debtRows,
      goals: goalRows,
      transactions: txRows,
      monthlyBudgetLimit: activeBudgetLimit,
      minBalanceBuffer: toNum(preferences?.minBalanceBuffer ?? '250.00'),
      targetCurrency: cur,
      referenceDate: now,
    });

    const monthlySubscriptionsCost = round2(
      subRows
        .filter((s) => s.isActive)
        .reduce(
          (sum, s) =>
            sum +
            convertCurrency(
              normalizeMonthlySubscriptionCost(toNum(s.amount), s.billingFrequency),
              s.currency,
              cur
            ),
          0
        )
    );

    const monthlyDebtInstallments = round2(
      debtRows.reduce(
        (sum, d) => sum + (d.remainingInstallments > 0 ? toNum(d.monthlyInstallment) : 0),
        0
      )
    );

    const healthScore = computeFinancialHealthScore({
      monthlyIncome: effectiveMonthlyIncome,
      monthlyExpenses: monthlyExpensesThisMonth,
      emergencyBalance,
      totalBudgetLimit: activeBudgetLimit,
      debtMonthly: monthlyDebtInstallments,
      goals: goalRows,
      transactions: txRows,
      lang,
    });

    // Category spending comparison
    const categoryTotalsThisMonth: Record<string, number> = {};
    const categoryTotalsLastMonth: Record<string, number> = {};
    for (const tx of txRows) {
      if (tx.type !== 'expense') continue;
      const amt = convertCurrency(toNum(tx.amount), tx.currency, cur);
      if (tx.transactionDate.startsWith(thisMonth)) {
        categoryTotalsThisMonth[tx.category] = round2((categoryTotalsThisMonth[tx.category] ?? 0) + amt);
      } else if (tx.transactionDate.startsWith(lastMonth)) {
        categoryTotalsLastMonth[tx.category] = round2((categoryTotalsLastMonth[tx.category] ?? 0) + amt);
      }
    }

    // Forecast data comparing current habits vs AI plan
    const aiBudget = budgetRows.find((b) => b.planType === 'ai');
    const aiTargetSavings = aiBudget
      ? toNum(aiBudget.savingsTarget)
      : round2(effectiveMonthlyIncome * 0.2);
    const currentMonthlySavings = round2(
      Math.max(0, effectiveMonthlyIncome - monthlyExpensesThisMonth)
    );
    const forecast = buildForecastSeries({
      startingSavings: totalSavingsBalance,
      currentMonthlySavings,
      aiMonthlySavings: Math.max(aiTargetSavings, currentMonthlySavings),
    });

    const plainLanguageConclusions = buildPlainLanguageConclusions({
      currency: cur,
      monthlyIncome: effectiveMonthlyIncome,
      monthlyExpensesThisMonth,
      monthlyExpensesLastMonth,
      categoryTotalsThisMonth,
      categoryTotalsLastMonth,
      safeToSpendMonthly: safeToSpend.remainingMonthlyDiscretionary,
      minBalanceBuffer: safeToSpend.minBalanceBuffer,
      emergencyBalance,
      monthlySubscriptionsCost,
      activeSubscriptionCount: subRows.filter((s) => s.isActive).length,
      lang,
    });

    const {
      passwordHash: _passwordHash,
      googleUid: _googleUid,
      ...safeProfile
    } = profile;

    return {
      profile: safeProfile,
      preferences,
      accounts: accountRows,
      cards: cardRows,
      transactions: txRows,
      incomeSources: incomeSourceRows,
      recurringIncome: recurringIncomeRows,
      budgets: budgetRows,
      budgetAllocations: allocationRows,
      savingsGoals: goalRows,
      subscriptions: subRows,
      bills: billRows,
      debts: debtRows,
      salaryAllocations: salaryAllocRows,
      alerts: alertRows,
      insights: insightRows,
      scenarios: scenarioRows,
      notifications: notificationRows,
      chatMessages: chatRows,
      analytics: {
        currency: cur,
        totalAccountBalance,
        totalSavingsBalance,
        emergencyBalance,
        monthlyIncomeThisMonth,
        declaredMonthlyIncome,
        effectiveMonthlyIncome,
        monthlyExpensesThisMonth,
        monthlyIncomeLastMonth,
        monthlyExpensesLastMonth,
        monthlySubscriptionsCost,
        annualSubscriptionsCost: round2(monthlySubscriptionsCost * 12),
        monthlyDebtInstallments,
        categoryTotalsThisMonth,
        categoryTotalsLastMonth,
        safeToSpend,
        healthScore,
        forecast,
        currentMonthlySavings,
        aiRecommendedMonthlySavings: Math.max(aiTargetSavings, currentMonthlySavings),
        plainLanguageConclusions,
      },
    };
  } catch (error) {
    console.error('Database error in getUserWorkspace:', error);
    throw new Error('Failed to load financial workspace.', { cause: error });
  }
}

export async function refreshSmartAlerts(profileId: number) {
  try {
    const ws = await getUserWorkspace(profileId);
    const cur = ws.profile.currency;
    const lang = normalizeLanguage(ws.profile.language);
    const isAr = lang === 'ar';
    const newAlerts: Array<{
      alertType: string;
      severity: 'info' | 'warning' | 'critical';
      title: string;
      message: string;
      category: string;
    }> = [];

    // 1. Budget limit warnings & overruns
    const activeBudget =
      ws.budgets.find((b) => b.planType === (ws.preferences?.activeBudgetMode || 'ai')) ??
      ws.budgets[0];
    if (activeBudget) {
      const allocs = ws.budgetAllocations.filter((a) => a.budgetId === activeBudget.id);
      for (const a of allocs) {
        if (a.categoryType === 'savings') continue;
        const limit = toNum(a.allocatedAmount);
        const spent = ws.analytics.categoryTotalsThisMonth[a.categoryName] ?? 0;
        const catDisplay = translateCategory(a.categoryName, lang);
        if (limit > 0 && spent >= limit) {
          newAlerts.push({
            alertType: 'budget_exceeded',
            severity: 'critical',
            title: isAr ? `تجاوز ميزانية ${catDisplay}` : `${a.categoryName} budget exceeded`,
            message: isAr
              ? `أنفقت ${spent} ${cur} مقابل حد ${limit} ${cur} لفئة ${catDisplay} هذا الشهر.`
              : `You have spent ${spent} ${cur} against your ${limit} ${cur} ${a.categoryName} limit this month.`,
            category: a.categoryName,
          });
        } else if (limit > 0 && spent >= limit * 0.8) {
          const pct = Math.round((spent / limit) * 100);
          newAlerts.push({
            alertType: 'budget_approaching',
            severity: 'warning',
            title: isAr
              ? `ميزانية ${catDisplay} تقترب من الحد`
              : `${a.categoryName} approaching budget limit`,
            message: isAr
              ? `استخدمت ${pct}% (${spent} / ${limit} ${cur}) من مخصص ${catDisplay}.`
              : `You have used ${pct}% (${spent} / ${limit} ${cur}) of your ${a.categoryName} allocation.`,
            category: a.categoryName,
          });
        }
      }
    }

    // 2. Category spike > 25% vs last month
    for (const [cat, currAmt] of Object.entries(ws.analytics.categoryTotalsThisMonth)) {
      const prevAmt = ws.analytics.categoryTotalsLastMonth[cat] ?? 0;
      if (prevAmt > 20 && currAmt > prevAmt * 1.25) {
        const pct = Math.round(((currAmt - prevAmt) / prevAmt) * 100);
        const catDisplay = translateCategory(cat, lang);
        newAlerts.push({
          alertType: 'spending_spike',
          severity: 'warning',
          title: isAr ? `ارتفاع إنفاق ${catDisplay} بنسبة ${pct}%` : `${cat} spending up ${pct}%`,
          message: isAr
            ? `بلغ إنفاق ${catDisplay} ${currAmt} ${cur} هذا الشهر مقارنة بـ ${prevAmt} ${cur} في الشهر الماضي.`
            : `${cat} is ${currAmt} ${cur} this month compared to ${prevAmt} ${cur} last month.`,
          category: cat,
        });
      }
    }

    // 3. Upcoming unpaid bills within 7 days & balance check
    const sevenDays = dateStr(7);
    const upcomingBills = ws.bills.filter((b) => !b.isPaid && b.dueDate <= sevenDays);
    for (const b of upcomingBills) {
      newAlerts.push({
        alertType: 'upcoming_bill',
        severity: 'info',
        title: isAr ? `فاتورة قادمة: ${b.title}` : `Upcoming bill: ${b.title}`,
        message: isAr
          ? `تستحق قيمة ${b.amount} ${b.currency} بتاريخ ${b.dueDate}.`
          : `${b.amount} ${b.currency} is due on ${b.dueDate}.`,
        category: b.category,
      });
    }

    const upcomingBillsTotal = upcomingBills.reduce(
      (s, b) => s + convertCurrency(toNum(b.amount), b.currency, cur),
      0
    );
    if (upcomingBillsTotal > ws.analytics.safeToSpend.mainAvailableBalance) {
      newAlerts.push({
        alertType: 'low_balance',
        severity: 'critical',
        title: isAr
          ? 'الرصيد الرئيسي منخفض مقارنة بالالتزامات القادمة'
          : 'Main balance low for upcoming obligations',
        message: isAr
          ? `الفواتير القادمة (${round2(upcomingBillsTotal)} ${cur}) تتجاوز رصيدك المتاح حالياً (${ws.analytics.safeToSpend.mainAvailableBalance} ${cur}).`
          : `Upcoming bills (${round2(upcomingBillsTotal)} ${cur}) exceed your main available balance (${ws.analytics.safeToSpend.mainAvailableBalance} ${cur}).`,
        category: 'Cashflow',
      });
    }

    // 4. Expensive subscriptions (> 4% of monthly income)
    const expSubs = ws.subscriptions.filter(
      (s) =>
        s.isActive &&
        normalizeMonthlySubscriptionCost(toNum(s.amount), s.billingFrequency) >
          Math.max(40, ws.analytics.effectiveMonthlyIncome * 0.03)
    );
    for (const sub of expSubs) {
      newAlerts.push({
        alertType: 'unusual_tx',
        severity: 'info',
        title: isAr ? `اشتراك متكرر مرتفع: ${sub.name}` : `High recurring subscription: ${sub.name}`,
        message: isAr
          ? `يكلف اشتراك ${sub.name} مبلغ ${sub.amount} ${sub.currency}. راجع مدى استفادتك منه.`
          : `${sub.name} costs ${sub.amount} ${sub.currency} (${sub.billingFrequency}). Review if it still delivers full value.`,
        category: 'Subscriptions',
      });
    }

    // Replace unread generated alerts cleanly while keeping read history
    await db.transaction(async (tx) => {
      await tx
        .delete(financialAlerts)
        .where(and(eq(financialAlerts.userId, profileId), eq(financialAlerts.isRead, false)));
      if (newAlerts.length > 0) {
        await tx.insert(financialAlerts).values(
          newAlerts.slice(0, 10).map((a) => ({
            userId: profileId,
            ...a,
            isRead: false,
          }))
        );
      }
    });
  } catch (error) {
    console.error('Error refreshing smart alerts:', error);
  }
}

export async function generateAndSaveBudgetsForUser(profileId: number, useGemini = true) {
  try {
    const ws = await getUserWorkspace(profileId);
    const cur = ws.profile.currency;
    const lang = normalizeLanguage(ws.profile.language);
    const isAr = lang === 'ar';
    const income = Math.max(ws.analytics.effectiveMonthlyIncome, 1500);

    const baseline = buildDeterministicBudgetRecommendations({
      monthlyIncome: income,
      transactions: ws.transactions,
      bills: ws.bills,
      debts: ws.debts,
      subscriptions: ws.subscriptions,
      goals: ws.savingsGoals,
      currency: cur,
      lang,
    });

    let finalItems = baseline.items;
    let overallInsight = baseline.dataBasisNote;
    let usedAi = false;

    if (useGemini && ws.preferences?.aiEnabled !== false) {
      const snapshot: FinancialSnapshotForAi = {
        fullName: ws.profile.fullName,
        country: ws.profile.country,
        currency: cur,
        language: lang,
        monthlyIncome: income,
        monthlyExpenses: ws.analytics.monthlyExpensesThisMonth,
        availableBalance: ws.analytics.safeToSpend.mainAvailableBalance,
        totalBalance: ws.analytics.totalAccountBalance,
        safeToSpendToday: ws.analytics.safeToSpend.safeToSpendToday,
        emergencyBalance: ws.analytics.emergencyBalance,
        monthlySubscriptionsCost: ws.analytics.monthlySubscriptionsCost,
        monthlyDebtInstallments: ws.analytics.monthlyDebtInstallments,
        unpaidBillsTotal: ws.analytics.safeToSpend.upcomingUnpaidBills,
        categoryTotalsThisMonth: ws.analytics.categoryTotalsThisMonth,
        categoryTotalsLastMonth: ws.analytics.categoryTotalsLastMonth,
        goals: ws.savingsGoals.map((g) => ({
          title: g.title,
          current: toNum(g.currentAmount),
          target: toNum(g.targetAmount),
          targetDate: g.targetDate,
        })),
        transactionCount: ws.transactions.length,
        hasSufficientHistory: baseline.hasSufficientHistory,
      };

      const enhanced = await enhanceBudgetWithGemini({
        snapshot,
        baselineItems: baseline.items,
      });
      finalItems = enhanced.items;
      overallInsight = enhanced.overallInsight;
      usedAi = enhanced.usedAi;
    }

    const totalSpendingLimit = round2(
      finalItems
        .filter((i) => i.categoryType !== 'savings')
        .reduce((s, i) => s + i.aiRecommendedAmount, 0)
    );
    const savingsTarget = round2(
      finalItems
        .filter((i) => i.categoryType === 'savings')
        .reduce((s, i) => s + i.aiRecommendedAmount, 0)
    );

    await db.transaction(async (tx) => {
      // Ensure AI budget exists
      const existingAi = await tx
        .select()
        .from(budgets)
        .where(and(eq(budgets.userId, profileId), eq(budgets.planType, 'ai')))
        .limit(1);

      let aiBudgetId: number;
      if (existingAi.length > 0) {
        aiBudgetId = existingAi[0].id;
        await tx
          .update(budgets)
          .set({
            totalLimit: totalSpendingLimit.toFixed(2),
            savingsTarget: savingsTarget.toFixed(2),
            currency: cur,
            updatedAt: new Date(),
          })
          .where(eq(budgets.id, aiBudgetId));
        await tx.delete(budgetAllocations).where(eq(budgetAllocations.budgetId, aiBudgetId));
      } else {
        const created = await tx
          .insert(budgets)
          .values({
            userId: profileId,
            name: 'AI Recommended Plan',
            planType: 'ai',
            period: ws.profile.budgetingFrequency || 'monthly',
            totalLimit: totalSpendingLimit.toFixed(2),
            savingsTarget: savingsTarget.toFixed(2),
            currency: cur,
            isActive: true,
          })
          .returning();
        aiBudgetId = created[0].id;
      }

      await tx.insert(budgetAllocations).values(
        finalItems.map((item, idx) => ({
          userId: profileId,
          budgetId: aiBudgetId,
          categoryName: item.categoryName,
          categoryType: item.categoryType,
          allocatedAmount: item.aiRecommendedAmount.toFixed(2),
          aiRecommendedAmount: item.aiRecommendedAmount.toFixed(2),
          percentage: item.percentage.toFixed(2),
          aiReasoning: item.reasoning,
          priority: idx + 1,
        }))
      );

      // Ensure Custom budget also exists (initialize from AI baseline if missing)
      const existingCustom = await tx
        .select()
        .from(budgets)
        .where(and(eq(budgets.userId, profileId), eq(budgets.planType, 'custom')))
        .limit(1);

      if (existingCustom.length === 0) {
        const customCreated = await tx
          .insert(budgets)
          .values({
            userId: profileId,
            name: 'My Custom Budget',
            planType: 'custom',
            period: ws.profile.budgetingFrequency || 'monthly',
            totalLimit: totalSpendingLimit.toFixed(2),
            savingsTarget: savingsTarget.toFixed(2),
            currency: cur,
            isActive: false,
          })
          .returning();

        await tx.insert(budgetAllocations).values(
          finalItems.map((item, idx) => ({
            userId: profileId,
            budgetId: customCreated[0].id,
            categoryName: item.categoryName,
            categoryType: item.categoryType,
            allocatedAmount: item.aiRecommendedAmount.toFixed(2),
            aiRecommendedAmount: item.aiRecommendedAmount.toFixed(2),
            percentage: item.percentage.toFixed(2),
            aiReasoning: 'User-editable allocation initialized from baseline.',
            priority: idx + 1,
          }))
        );
      }

      // Save budget insight
      await tx.insert(financialInsights).values({
        userId: profileId,
        insightType: 'budget_note',
        title: isAr
          ? usedAi
            ? 'تم تحديث خطة الميزانية الذكية'
            : 'تم احتساب خطة الميزانية'
          : usedAi
            ? 'AI Budget Plan Updated'
            : 'Budget Plan Calculated',
        summary: overallInsight,
        reasoning: baseline.dataBasisNote,
        impactAmount: savingsTarget.toFixed(2),
        isAiGenerated: usedAi,
      });
    });

    await refreshSmartAlerts(profileId);
    return { items: finalItems, overallInsight, usedAi };
  } catch (error) {
    console.error('Error generating budgets:', error);
    throw new Error('Failed to generate budget recommendations.', { cause: error });
  }
}

export async function recordIncomeAndPropose(
  profileId: number,
  input: {
    accountId?: number;
    amount: number;
    sourceType: 'salary' | 'bonus' | 'commission' | 'freelance' | 'other';
    sourceName: string;
    description?: string;
    transactionDate: string;
    idempotencyKey: string;
    isRecurring?: boolean;
  }
) {
  try {
    const existingAlloc = await db
      .select()
      .from(salaryAllocations)
      .where(
        and(
          eq(salaryAllocations.userId, profileId),
          eq(salaryAllocations.idempotencyKey, input.idempotencyKey)
        )
      )
      .limit(1);

    if (existingAlloc.length > 0) {
      return { duplicate: true, allocation: existingAlloc[0] };
    }

    const ws = await getUserWorkspace(profileId);
    const lang = normalizeLanguage(ws.profile.language);
    const isAr = lang === 'ar';
    const mainAccount =
      (input.accountId
        ? ws.accounts.find((a) => a.id === input.accountId && a.userId === profileId)
        : undefined) ??
      ws.accounts.find((a) => a.accountType === 'main') ??
      ws.accounts[0];

    if (!mainAccount) {
      throw new Error('No bank account found for user.');
    }

    const cur = mainAccount.currency;
    const amt = round2(input.amount);
    if (amt <= 0) {
      throw new Error('Income amount must be greater than zero.');
    }

    const allocationKind = input.sourceType === 'salary' ? 'salary' : 'bonus';
    const monthlyFixedFallback = round2(
      ws.bills.reduce((s, b) => s + convertCurrency(toNum(b.amount), b.currency, cur), 0)
    );

    const proposal = buildDeterministicAllocationProposal({
      amount: amt,
      kind: allocationKind,
      currency: cur,
      bills: ws.bills,
      debts: ws.debts,
      goals: ws.savingsGoals,
      accounts: ws.accounts,
      priorities: ws.preferences?.financialPriorities ?? ['emergency_fund', 'savings'],
      monthlyFixedFallback,
      lang,
    });

    const result = await db.transaction(async (tx) => {
      // Credit main account atomically
      const newAvail = round2(toNum(mainAccount.availableBalance) + amt);
      const newTotal = round2(toNum(mainAccount.totalBalance) + amt);

      await tx
        .update(bankAccounts)
        .set({
          availableBalance: newAvail.toFixed(2),
          totalBalance: newTotal.toFixed(2),
          updatedAt: new Date(),
        })
        .where(and(eq(bankAccounts.id, mainAccount.id), eq(bankAccounts.userId, profileId)));

      const [incomeTx] = await tx
        .insert(transactions)
        .values({
          userId: profileId,
          accountId: mainAccount.id,
          type: 'income',
          amount: amt.toFixed(2),
          currency: cur,
          category: 'Salary & Income',
          merchantOrSource: input.sourceName,
          description: input.description || `Simulated ${input.sourceType} deposit`,
          transactionDate: input.transactionDate,
          isSimulated: true,
          isCardTransaction: false,
          idempotencyKey: input.idempotencyKey,
          metadata: { sourceType: input.sourceType },
        })
        .returning();

      const [alloc] = await tx
        .insert(salaryAllocations)
        .values({
          userId: profileId,
          incomeTransactionId: incomeTx.id,
          accountId: mainAccount.id,
          allocationKind,
          totalAmount: amt.toFixed(2),
          currency: cur,
          status: 'pending',
          proposalItems: proposal.items,
          aiSummary: proposal.summary,
          idempotencyKey: input.idempotencyKey,
        })
        .returning();

      await tx.insert(notifications).values({
        userId: profileId,
        title: isAr
          ? `تم استلام ${input.sourceType === 'salary' ? 'راتب' : 'دخل'}: ${amt.toFixed(2)} ${cur}`
          : `${input.sourceType === 'salary' ? 'Salary' : 'Income'} received: ${amt.toFixed(2)} ${cur}`,
        body: isAr
          ? `وصل إيداع ${input.sourceName}. راجع اقتراح ذخيرة لتوزيع المبلغ.`
          : `Your ${input.sourceName} deposit arrived. Review your THAKHIRA allocation proposal to distribute it.`,
        category: 'allocation',
        actionUrl: '/ai-manager',
      });

      await tx.insert(auditLogs).values({
        userId: profileId,
        action: 'INCOME_RECORDED',
        entityType: 'salary_allocations',
        entityId: String(alloc.id),
        details: { amount: amt, currency: cur, sourceType: input.sourceType },
      });

      return { transaction: incomeTx, allocation: alloc };
    });

    await refreshSmartAlerts(profileId);
    return { duplicate: false, ...result };
  } catch (error) {
    console.error('Error in recordIncomeAndPropose:', error);
    throw new Error(error instanceof Error ? error.message : 'Failed to record income.', {
      cause: error,
    });
  }
}

export async function executeAllocationProposal(
  profileId: number,
  allocationId: number,
  action: 'approve' | 'reject',
  editedItems?: AllocationProposalItem[]
) {
  try {
    const result = await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(salaryAllocations)
        .where(and(eq(salaryAllocations.id, allocationId), eq(salaryAllocations.userId, profileId)))
        .for('update')
        .limit(1);

      if (rows.length === 0) {
        throw new Error('Allocation proposal not found.');
      }

      const alloc = rows[0];
      if (alloc.status !== 'pending') {
        throw new Error(`This allocation proposal has already been ${alloc.status}.`);
      }

      if (action === 'reject') {
        const [updated] = await tx
          .update(salaryAllocations)
          .set({ status: 'rejected' })
          .where(eq(salaryAllocations.id, alloc.id))
          .returning();

        await tx.insert(auditLogs).values({
          userId: profileId,
          action: 'ALLOCATION_REJECTED',
          entityType: 'salary_allocations',
          entityId: String(alloc.id),
          details: { totalAmount: alloc.totalAmount },
        });
        return updated;
      }

      // Approve & Execute inside atomic transaction
      const itemsToApply = editedItems && editedItems.length > 0 ? editedItems : alloc.proposalItems;
      const totalExpected = round2(toNum(alloc.totalAmount));
      const totalEdited = round2(
        itemsToApply.reduce((s, item) => s + Math.max(0, toNum(item.editedAmount)), 0)
      );

      if (Math.abs(totalEdited - totalExpected) > 0.05) {
        throw new Error(
          `Allocation amounts (${totalEdited.toFixed(2)}) must sum to the incoming deposit (${totalExpected.toFixed(2)}).`
        );
      }

      const userAccounts = await tx
        .select()
        .from(bankAccounts)
        .where(eq(bankAccounts.userId, profileId));

      const sourceAccount = userAccounts.find((a) => a.id === alloc.accountId) ?? userAccounts[0];
      if (!sourceAccount) {
        throw new Error('Source bank account not found.');
      }

      const savingsAcc = userAccounts.find((a) => a.accountType === 'savings') ?? sourceAccount;
      const emergencyAcc = userAccounts.find((a) => a.accountType === 'emergency') ?? savingsAcc;

      // Calculate how much moves OUT of the source main account into savings/emergency/goals
      let totalOutbound = 0;
      for (const item of itemsToApply) {
        const amt = round2(Math.max(0, toNum(item.editedAmount)));
        if (amt <= 0) continue;
        if (item.targetAccountType !== 'main') {
          totalOutbound = round2(totalOutbound + amt);
        }
      }

      if (toNum(sourceAccount.availableBalance) < totalOutbound) {
        throw new Error(
          `Insufficient available balance (${sourceAccount.availableBalance} ${sourceAccount.currency}) to transfer ${totalOutbound.toFixed(2)} into savings pots.`
        );
      }

      // Deduct outbound from main account
      if (totalOutbound > 0) {
        const newMainAvail = round2(toNum(sourceAccount.availableBalance) - totalOutbound);
        const newMainTotal = round2(toNum(sourceAccount.totalBalance) - totalOutbound);
        await tx
          .update(bankAccounts)
          .set({
            availableBalance: newMainAvail.toFixed(2),
            totalBalance: newMainTotal.toFixed(2),
            updatedAt: new Date(),
          })
          .where(eq(bankAccounts.id, sourceAccount.id));
      }

      const today = dateStr(0);

      for (const item of itemsToApply) {
        const amt = round2(Math.max(0, toNum(item.editedAmount)));
        if (amt <= 0 || item.targetAccountType === 'main') continue;

        const targetAcc =
          item.targetAccountType === 'emergency' ? emergencyAcc : savingsAcc;

        if (targetAcc.id !== sourceAccount.id) {
          await tx
            .update(bankAccounts)
            .set({
              availableBalance: sql`${bankAccounts.availableBalance} + ${amt.toFixed(2)}`,
              totalBalance: sql`${bankAccounts.totalBalance} + ${amt.toFixed(2)}`,
              updatedAt: new Date(),
            })
            .where(eq(bankAccounts.id, targetAcc.id));
        }

        const [allocTx] = await tx
          .insert(transactions)
          .values({
            userId: profileId,
            accountId: targetAcc.id,
            type: 'allocation',
            amount: amt.toFixed(2),
            currency: alloc.currency,
            category: 'Savings & Goals',
            merchantOrSource: item.label,
            description: `Approved salary allocation to ${targetAcc.accountName}`,
            transactionDate: today,
            isSimulated: true,
            isCardTransaction: false,
            idempotencyKey: `alloc-${alloc.id}-${item.key}`,
          })
          .returning();

        // If linked to a savings goal, credit the goal too
        if (item.goalId) {
          const goalRows = await tx
            .select()
            .from(savingsGoals)
            .where(and(eq(savingsGoals.id, item.goalId), eq(savingsGoals.userId, profileId)))
            .limit(1);
          if (goalRows.length > 0) {
            const g = goalRows[0];
            const updatedCurrent = round2(toNum(g.currentAmount) + amt);
            await tx
              .update(savingsGoals)
              .set({
                currentAmount: updatedCurrent.toFixed(2),
                status: updatedCurrent >= toNum(g.targetAmount) ? 'completed' : g.status,
                updatedAt: new Date(),
              })
              .where(eq(savingsGoals.id, g.id));

            await tx.insert(savingsContributions).values({
              userId: profileId,
              goalId: g.id,
              accountId: targetAcc.id,
              transactionId: allocTx.id,
              amount: amt.toFixed(2),
              contributionType: 'deposit',
              note: 'From approved salary allocation',
              contributedAt: today,
            });
          }
        }
      }

      const normalizedItems: AllocationProposalItem[] = itemsToApply.map((i) => ({
        ...i,
        editedAmount: round2(Math.max(0, toNum(i.editedAmount))),
        percentage:
          totalExpected > 0
            ? round2((Math.max(0, toNum(i.editedAmount)) / totalExpected) * 100)
            : 0,
      }));

      const [executed] = await tx
        .update(salaryAllocations)
        .set({
          status: 'executed',
          proposalItems: normalizedItems,
          approvedAt: new Date(),
          executedAt: new Date(),
        })
        .where(eq(salaryAllocations.id, alloc.id))
        .returning();

      await tx.insert(notifications).values({
        userId: profileId,
        title: 'Allocation executed successfully',
        body: `Distributed ${totalOutbound.toFixed(2)} ${alloc.currency} into your savings vaults and goals.`,
        category: 'allocation',
        actionUrl: '/banking',
      });

      await tx.insert(auditLogs).values({
        userId: profileId,
        action: 'ALLOCATION_EXECUTED',
        entityType: 'salary_allocations',
        entityId: String(alloc.id),
        details: { totalAmount: totalExpected, totalOutbound },
      });

      return executed;
    });

    await refreshSmartAlerts(profileId);
    return result;
  } catch (error) {
    console.error('Error executing allocation:', error);
    throw new Error(error instanceof Error ? error.message : 'Failed to execute allocation.', {
      cause: error,
    });
  }
}

type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function insertTransactionInTx(
  tx: DbTransaction,
  profileId: number,
  input: {
    accountId?: number;
    type: 'income' | 'expense';
    amount: number;
    currency?: string;
    category: string;
    merchantOrSource: string;
    description?: string;
    transactionDate: string;
    isCardTransaction?: boolean;
  }
) {
  const rawAmt = round2(input.amount);
  if (rawAmt <= 0) throw new Error('Amount must be greater than zero.');

  const userAccounts = await tx
    .select()
    .from(bankAccounts)
    .where(eq(bankAccounts.userId, profileId))
    .for('update');

  const acc =
    (input.accountId ? userAccounts.find((a) => a.id === input.accountId) : undefined) ??
    userAccounts.find((a) => a.accountType === 'main') ??
    userAccounts[0];

  if (!acc) throw new Error('Account not found.');

  const amt =
    input.currency && input.currency !== acc.currency
      ? convertCurrency(rawAmt, input.currency, acc.currency)
      : rawAmt;

  if (amt <= 0) throw new Error('Amount must be greater than zero.');

  if (input.type === 'expense') {
    if (input.isCardTransaction) {
      const cards = await tx
        .select()
        .from(debitCards)
        .where(and(eq(debitCards.accountId, acc.id), eq(debitCards.userId, profileId)));
      if (cards[0]?.isFrozen) {
        throw new Error('Your virtual debit card is frozen. Unfreeze it before recording card spend.');
      }
      if (cards[0] && amt > toNum(cards[0].dailyLimit)) {
        throw new Error(
          `Expense exceeds card daily limit (${cards[0].dailyLimit} ${acc.currency}).`
        );
      }
    }
    if (toNum(acc.availableBalance) < amt) {
      throw new Error(
        `Insufficient available balance (${acc.availableBalance} ${acc.currency}) for this expense.`
      );
    }
  }

  const delta = input.type === 'income' ? amt : -amt;
  const newAvail = round2(toNum(acc.availableBalance) + delta);
  const newTotal = round2(toNum(acc.totalBalance) + delta);

  await tx
    .update(bankAccounts)
    .set({
      availableBalance: newAvail.toFixed(2),
      totalBalance: newTotal.toFixed(2),
      updatedAt: new Date(),
    })
    .where(eq(bankAccounts.id, acc.id));

  const [txRow] = await tx
    .insert(transactions)
    .values({
      userId: profileId,
      accountId: acc.id,
      type: input.type,
      amount: amt.toFixed(2),
      currency: acc.currency,
      category: input.category,
      merchantOrSource: input.merchantOrSource,
      description: input.description || '',
      transactionDate: input.transactionDate,
      isSimulated: true,
      isCardTransaction: Boolean(input.isCardTransaction),
    })
    .returning();

  await tx.insert(auditLogs).values({
    userId: profileId,
    action: 'TRANSACTION_CREATED',
    entityType: 'transactions',
    entityId: String(txRow.id),
    details: { type: input.type, amount: amt, category: input.category },
  });

  return txRow;
}

export async function addTransactionAtomic(
  profileId: number,
  input: {
    accountId?: number;
    type: 'income' | 'expense';
    amount: number;
    currency?: string;
    category: string;
    merchantOrSource: string;
    description?: string;
    transactionDate: string;
    isCardTransaction?: boolean;
  }
) {
  try {
    const created = await db.transaction((tx) => insertTransactionInTx(tx, profileId, input));
    await refreshSmartAlerts(profileId);
    return created;
  } catch (error) {
    console.error('Error adding transaction:', error);
    throw new Error(error instanceof Error ? error.message : 'Failed to save transaction.', {
      cause: error,
    });
  }
}

export async function payBillAtomic(profileId: number, billId: number) {
  try {
    const paidBill = await db.transaction(async (tx) => {
      const claimed = await tx
        .update(bills)
        .set({ isPaid: true, updatedAt: new Date() })
        .where(and(eq(bills.id, billId), eq(bills.userId, profileId), eq(bills.isPaid, false)))
        .returning();

      if (claimed.length === 0) {
        const existing = await tx
          .select({ id: bills.id, isPaid: bills.isPaid })
          .from(bills)
          .where(and(eq(bills.id, billId), eq(bills.userId, profileId)))
          .limit(1);
        if (existing.length === 0) {
          throw new AccountLinkingError('Bill not found.', 404, 'BILL_NOT_FOUND');
        }
        throw new Error('Bill is already marked as paid.');
      }

      const bill = claimed[0];
      await insertTransactionInTx(tx, profileId, {
        type: 'expense',
        amount: toNum(bill.amount),
        currency: bill.currency,
        category: bill.category,
        merchantOrSource: bill.title,
        description: `Simulated bill payment (${bill.dueDate})`,
        transactionDate: dateStr(0),
      });

      return bill;
    });

    await refreshSmartAlerts(profileId);
    return paidBill;
  } catch (error) {
    if (error instanceof AccountLinkingError) throw error;
    console.error('Error paying bill:', error);
    throw new Error(error instanceof Error ? error.message : 'Failed to pay bill.', {
      cause: error,
    });
  }
}

function advanceMonthlyDateUtc(currentIso: string, preferredDay?: number | null): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(currentIso.trim());
  const now = new Date();
  const y = match ? Number.parseInt(match[1], 10) : now.getUTCFullYear();
  const m = match ? Number.parseInt(match[2], 10) : now.getUTCMonth() + 1;
  const fallbackDay = match ? Number.parseInt(match[3], 10) : now.getUTCDate();
  const targetDayBase = preferredDay && preferredDay >= 1 ? preferredDay : fallbackDay;

  const nextYear = m === 12 ? y + 1 : y;
  const nextMonth = m === 12 ? 1 : m + 1;
  const daysInTargetMonth = new Date(Date.UTC(nextYear, nextMonth, 0)).getUTCDate();
  const clampedDay = Math.min(targetDayBase, daysInTargetMonth);

  return `${String(nextYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}-${String(
    clampedDay
  ).padStart(2, '0')}`;
}

export async function payDebtInstallmentAtomic(profileId: number, debtId: number) {
  try {
    const updatedDebt = await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(debts)
        .where(and(eq(debts.id, debtId), eq(debts.userId, profileId)))
        .for('update')
        .limit(1);

      if (rows.length === 0) {
        throw new AccountLinkingError('Debt record not found.', 404, 'DEBT_NOT_FOUND');
      }

      const d = rows[0];
      if (toNum(d.outstandingBalance) <= 0 || d.remainingInstallments <= 0) {
        throw new Error('This debt is already fully repaid.');
      }

      const payAmount = round2(Math.min(toNum(d.monthlyInstallment), toNum(d.outstandingBalance)));
      await insertTransactionInTx(tx, profileId, {
        type: 'expense',
        amount: payAmount,
        category: 'Debt & Installments',
        merchantOrSource: `${d.name} (${d.lender || 'Installment'})`,
        description: `Installment payment (${d.interestRate}% yearly rate)`,
        transactionDate: dateStr(0),
      });

      const nextDueDate = advanceMonthlyDateUtc(d.nextDueDate, d.dueDay);
      const nextRemaining = Math.max(0, d.remainingInstallments - 1);
      const nextOutstanding = round2(Math.max(0, toNum(d.outstandingBalance) - payAmount));

      const [updated] = await tx
        .update(debts)
        .set({
          outstandingBalance: nextOutstanding.toFixed(2),
          remainingInstallments: nextRemaining,
          nextDueDate,
          updatedAt: new Date(),
        })
        .where(eq(debts.id, d.id))
        .returning();

      return updated;
    });

    await refreshSmartAlerts(profileId);
    return updatedDebt;
  } catch (error) {
    if (error instanceof AccountLinkingError) throw error;
    console.error('Error paying debt installment:', error);
    throw new Error(error instanceof Error ? error.message : 'Payment failed.', {
      cause: error,
    });
  }
}

export async function updateTransactionAtomic(
  profileId: number,
  txId: number,
  input: {
    amount?: number;
    category?: string;
    merchantOrSource?: string;
    description?: string;
    transactionDate?: string;
  }
) {
  try {
    const updated = await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(transactions)
        .where(and(eq(transactions.id, txId), eq(transactions.userId, profileId)))
        .limit(1);

      if (existing.length === 0) throw new Error('Transaction not found.');
      const oldTx = existing[0];
      if (!['income', 'expense'].includes(oldTx.type)) {
        throw new Error('Only direct income and expense transactions can be edited.');
      }

      const oldAmt = toNum(oldTx.amount);
      const newAmt = input.amount !== undefined ? round2(input.amount) : oldAmt;
      if (newAmt <= 0) throw new Error('Amount must be greater than zero.');

      if (newAmt !== oldAmt) {
        const diff = newAmt - oldAmt;
        const balanceDelta = oldTx.type === 'income' ? diff : -diff;
        const accRows = await tx
          .select()
          .from(bankAccounts)
          .where(eq(bankAccounts.id, oldTx.accountId))
          .limit(1);
        if (accRows.length > 0) {
          const newAvail = round2(toNum(accRows[0].availableBalance) + balanceDelta);
          const newTotal = round2(toNum(accRows[0].totalBalance) + balanceDelta);
          if (newAvail < 0) {
            throw new Error('Edit would cause negative account balance.');
          }
          await tx
            .update(bankAccounts)
            .set({
              availableBalance: newAvail.toFixed(2),
              totalBalance: newTotal.toFixed(2),
              updatedAt: new Date(),
            })
            .where(eq(bankAccounts.id, accRows[0].id));
        }
      }

      const [row] = await tx
        .update(transactions)
        .set({
          amount: newAmt.toFixed(2),
          category: input.category ?? oldTx.category,
          merchantOrSource: input.merchantOrSource ?? oldTx.merchantOrSource,
          description: input.description ?? oldTx.description,
          transactionDate: input.transactionDate ?? oldTx.transactionDate,
          updatedAt: new Date(),
        })
        .where(eq(transactions.id, txId))
        .returning();

      return row;
    });

    await refreshSmartAlerts(profileId);
    return updated;
  } catch (error) {
    console.error('Error updating transaction:', error);
    throw new Error(error instanceof Error ? error.message : 'Failed to update transaction.', {
      cause: error,
    });
  }
}

export async function deleteTransactionAtomic(profileId: number, txId: number) {
  try {
    await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(transactions)
        .where(and(eq(transactions.id, txId), eq(transactions.userId, profileId)))
        .limit(1);

      if (existing.length === 0) throw new Error('Transaction not found.');
      const oldTx = existing[0];
      if (!['income', 'expense'].includes(oldTx.type)) {
        throw new Error('System transfer and allocation ledger entries cannot be deleted directly.');
      }

      const amt = toNum(oldTx.amount);
      const reverseDelta = oldTx.type === 'income' ? -amt : amt;

      const accRows = await tx
        .select()
        .from(bankAccounts)
        .where(eq(bankAccounts.id, oldTx.accountId))
        .limit(1);
      if (accRows.length > 0) {
        const newAvail = round2(toNum(accRows[0].availableBalance) + reverseDelta);
        const newTotal = round2(toNum(accRows[0].totalBalance) + reverseDelta);
        if (newAvail < 0) {
          throw new Error('Cannot delete income transaction after funds have already been spent.');
        }
        await tx
          .update(bankAccounts)
          .set({
            availableBalance: newAvail.toFixed(2),
            totalBalance: newTotal.toFixed(2),
            updatedAt: new Date(),
          })
          .where(eq(bankAccounts.id, accRows[0].id));
      }

      await tx.delete(transactions).where(eq(transactions.id, txId));
    });

    await refreshSmartAlerts(profileId);
    return { deleted: true };
  } catch (error) {
    console.error('Error deleting transaction:', error);
    throw new Error(error instanceof Error ? error.message : 'Failed to delete transaction.', {
      cause: error,
    });
  }
}

export async function transferFundsAtomic(
  profileId: number,
  input: {
    fromAccountId: number;
    toAccountId?: number;
    externalBeneficiary?: string;
    amount: number;
    note?: string;
    idempotencyKey: string;
  }
) {
  try {
    const amt = round2(input.amount);
    if (amt <= 0) throw new Error('Transfer amount must be greater than zero.');

    const existing = await db
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, profileId),
          eq(transactions.idempotencyKey, `${input.idempotencyKey}-out`)
        )
      )
      .limit(1);
    if (existing.length > 0) {
      return { duplicate: true };
    }

    await db.transaction(async (tx) => {
      const fromRows = await tx
        .select()
        .from(bankAccounts)
        .where(and(eq(bankAccounts.id, input.fromAccountId), eq(bankAccounts.userId, profileId)))
        .limit(1);
      if (fromRows.length === 0) throw new Error('Source account not found.');
      const fromAcc = fromRows[0];

      if (toNum(fromAcc.availableBalance) < amt) {
        throw new Error(
          `Insufficient balance in ${fromAcc.accountName} (${fromAcc.availableBalance} ${fromAcc.currency}).`
        );
      }

      const today = dateStr(0);

      if (input.toAccountId) {
        if (input.toAccountId === input.fromAccountId) {
          throw new Error('Source and destination accounts must be different.');
        }
        const toRows = await tx
          .select()
          .from(bankAccounts)
          .where(and(eq(bankAccounts.id, input.toAccountId), eq(bankAccounts.userId, profileId)))
          .limit(1);
        if (toRows.length === 0) throw new Error('Destination account not found.');
        const toAcc = toRows[0];

        const creditedAmt = convertCurrency(amt, fromAcc.currency, toAcc.currency);

        await tx
          .update(bankAccounts)
          .set({
            availableBalance: round2(toNum(fromAcc.availableBalance) - amt).toFixed(2),
            totalBalance: round2(toNum(fromAcc.totalBalance) - amt).toFixed(2),
            updatedAt: new Date(),
          })
          .where(eq(bankAccounts.id, fromAcc.id));

        await tx
          .update(bankAccounts)
          .set({
            availableBalance: round2(toNum(toAcc.availableBalance) + creditedAmt).toFixed(2),
            totalBalance: round2(toNum(toAcc.totalBalance) + creditedAmt).toFixed(2),
            updatedAt: new Date(),
          })
          .where(eq(bankAccounts.id, toAcc.id));

        await tx.insert(transactions).values([
          {
            userId: profileId,
            accountId: fromAcc.id,
            type: 'transfer_out',
            amount: amt.toFixed(2),
            currency: fromAcc.currency,
            category: 'Savings & Goals',
            merchantOrSource: `Transfer to ${toAcc.accountName}`,
            description: input.note || 'Simulated internal transfer',
            transactionDate: today,
            isSimulated: true,
            idempotencyKey: `${input.idempotencyKey}-out`,
          },
          {
            userId: profileId,
            accountId: toAcc.id,
            type: 'transfer_in',
            amount: creditedAmt.toFixed(2),
            currency: toAcc.currency,
            category: 'Savings & Goals',
            merchantOrSource: `Transfer from ${fromAcc.accountName}`,
            description: input.note || 'Simulated internal transfer',
            transactionDate: today,
            isSimulated: true,
            idempotencyKey: `${input.idempotencyKey}-in`,
          },
        ]);
      } else {
        const beneficiary = input.externalBeneficiary?.trim();
        if (!beneficiary) throw new Error('External beneficiary name is required.');

        await tx
          .update(bankAccounts)
          .set({
            availableBalance: round2(toNum(fromAcc.availableBalance) - amt).toFixed(2),
            totalBalance: round2(toNum(fromAcc.totalBalance) - amt).toFixed(2),
            updatedAt: new Date(),
          })
          .where(eq(bankAccounts.id, fromAcc.id));

        await tx.insert(transactions).values({
          userId: profileId,
          accountId: fromAcc.id,
          type: 'transfer_out',
          amount: amt.toFixed(2),
          currency: fromAcc.currency,
          category: 'Other',
          merchantOrSource: `Simulated External: ${beneficiary}`,
          description: input.note || 'Simulated external beneficiary transfer',
          transactionDate: today,
          isSimulated: true,
          idempotencyKey: `${input.idempotencyKey}-out`,
        });
      }

      await tx.insert(auditLogs).values({
        userId: profileId,
        action: 'TRANSFER_EXECUTED',
        entityType: 'bank_accounts',
        entityId: String(fromAcc.id),
        details: {
          amount: amt,
          toAccountId: input.toAccountId ?? null,
          externalBeneficiary: input.externalBeneficiary ?? null,
        },
      });
    });

    await refreshSmartAlerts(profileId);
    return { duplicate: false };
  } catch (error) {
    console.error('Error transferring funds:', error);
    throw new Error(error instanceof Error ? error.message : 'Transfer failed.', { cause: error });
  }
}

export async function contributeToGoalAtomic(
  profileId: number,
  goalId: number,
  input: { amount: number; contributionType: 'deposit' | 'withdrawal'; note?: string }
) {
  try {
    const amt = round2(input.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      throw new Error('Amount must be greater than zero.');
    }

    const updatedGoal = await db.transaction(async (tx) => {
      const goalRows = await tx
        .select()
        .from(savingsGoals)
        .where(and(eq(savingsGoals.id, goalId), eq(savingsGoals.userId, profileId)))
        .for('update')
        .limit(1);
      if (goalRows.length === 0) throw new Error('Savings goal not found.');
      const goal = goalRows[0];

      // Lock all bank account rows for this user in deterministic id order to prevent deadlocks & races
      const userAccounts = await tx
        .select()
        .from(bankAccounts)
        .where(eq(bankAccounts.userId, profileId))
        .orderBy(asc(bankAccounts.id))
        .for('update');

      const mainAcc = userAccounts.find((a) => a.accountType === 'main') ?? userAccounts[0];
      if (!mainAcc) throw new Error('Accounts not found.');

      const isEmergencyGoal = goal.category.trim().toLowerCase().includes('emergency');
      const fallbackVault =
        (isEmergencyGoal
          ? userAccounts.find((a) => a.accountType === 'emergency')
          : undefined) ??
        userAccounts.find((a) => a.accountType === 'savings');

      const linkedAcc =
        (goal.accountId ? userAccounts.find((a) => a.id === goal.accountId) : undefined) ??
        fallbackVault;

      if (!linkedAcc || linkedAcc.id === mainAcc.id) {
        throw new Error('Linked goal savings account not found.');
      }

      const currentSaved = toNum(goal.currentAmount);

      if (input.contributionType === 'deposit') {
        if (toNum(mainAcc.availableBalance) < amt) {
          throw new Error(
            `Insufficient available balance in ${mainAcc.accountName} (${mainAcc.availableBalance} ${mainAcc.currency}).`
          );
        }

        const linkedCreditAmt =
          linkedAcc.currency === mainAcc.currency
            ? amt
            : convertCurrency(amt, mainAcc.currency, linkedAcc.currency);

        const debitedMain = await tx
          .update(bankAccounts)
          .set({
            availableBalance: round2(toNum(mainAcc.availableBalance) - amt).toFixed(2),
            totalBalance: round2(toNum(mainAcc.totalBalance) - amt).toFixed(2),
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(bankAccounts.id, mainAcc.id),
              eq(bankAccounts.userId, profileId),
              sql`${bankAccounts.availableBalance} >= ${amt.toFixed(2)}`
            )
          )
          .returning();

        if (debitedMain.length === 0) {
          throw new Error(
            `Insufficient available balance in ${mainAcc.accountName} (${mainAcc.availableBalance} ${mainAcc.currency}).`
          );
        }

        await tx
          .update(bankAccounts)
          .set({
            availableBalance: round2(toNum(linkedAcc.availableBalance) + linkedCreditAmt).toFixed(2),
            totalBalance: round2(toNum(linkedAcc.totalBalance) + linkedCreditAmt).toFixed(2),
            updatedAt: new Date(),
          })
          .where(and(eq(bankAccounts.id, linkedAcc.id), eq(bankAccounts.userId, profileId)));

        const newSaved = round2(currentSaved + amt);
        const [g] = await tx
          .update(savingsGoals)
          .set({
            currentAmount: newSaved.toFixed(2),
            status: newSaved >= toNum(goal.targetAmount) ? 'completed' : 'active',
            updatedAt: new Date(),
          })
          .where(eq(savingsGoals.id, goal.id))
          .returning();

        const [txRow] = await tx
          .insert(transactions)
          .values({
            userId: profileId,
            accountId: mainAcc.id,
            type: 'savings_contribution',
            amount: amt.toFixed(2),
            currency: mainAcc.currency,
            category: 'Savings & Goals',
            merchantOrSource: `Goal Deposit: ${goal.title}`,
            description: input.note || `Simulated savings goal contribution to ${linkedAcc.accountName}`,
            transactionDate: dateStr(0),
            isSimulated: true,
          })
          .returning();

        await tx.insert(savingsContributions).values({
          userId: profileId,
          goalId: goal.id,
          accountId: linkedAcc.id,
          transactionId: txRow.id,
          amount: amt.toFixed(2),
          contributionType: 'deposit',
          note: input.note || '',
          contributedAt: dateStr(0),
        });

        return g;
      } else {
        if (currentSaved < amt) {
          throw new Error(`Cannot withdraw more than current goal balance (${currentSaved.toFixed(2)}).`);
        }

        const linkedDebitAmt =
          linkedAcc.currency === mainAcc.currency
            ? amt
            : convertCurrency(amt, mainAcc.currency, linkedAcc.currency);

        if (toNum(linkedAcc.availableBalance) < linkedDebitAmt) {
          throw new Error(
            `Insufficient available balance in ${linkedAcc.accountName} (${linkedAcc.availableBalance} ${linkedAcc.currency}) to withdraw ${linkedDebitAmt.toFixed(2)} ${linkedAcc.currency}.`
          );
        }

        // Deduct from the goal's linked account FIRST; never credit Main unless this deduction succeeds
        const debitedLinked = await tx
          .update(bankAccounts)
          .set({
            availableBalance: round2(toNum(linkedAcc.availableBalance) - linkedDebitAmt).toFixed(2),
            totalBalance: round2(toNum(linkedAcc.totalBalance) - linkedDebitAmt).toFixed(2),
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(bankAccounts.id, linkedAcc.id),
              eq(bankAccounts.userId, profileId),
              sql`${bankAccounts.availableBalance} >= ${linkedDebitAmt.toFixed(2)}`
            )
          )
          .returning();

        if (debitedLinked.length === 0) {
          throw new Error(
            `Insufficient available balance in ${linkedAcc.accountName} (${linkedAcc.availableBalance} ${linkedAcc.currency}) to withdraw ${linkedDebitAmt.toFixed(2)} ${linkedAcc.currency}.`
          );
        }

        await tx
          .update(bankAccounts)
          .set({
            availableBalance: round2(toNum(mainAcc.availableBalance) + amt).toFixed(2),
            totalBalance: round2(toNum(mainAcc.totalBalance) + amt).toFixed(2),
            updatedAt: new Date(),
          })
          .where(and(eq(bankAccounts.id, mainAcc.id), eq(bankAccounts.userId, profileId)));

        const newSaved = round2(currentSaved - amt);
        const [g] = await tx
          .update(savingsGoals)
          .set({
            currentAmount: newSaved.toFixed(2),
            status: newSaved >= toNum(goal.targetAmount) ? 'completed' : 'active',
            updatedAt: new Date(),
          })
          .where(eq(savingsGoals.id, goal.id))
          .returning();

        const [txRow] = await tx
          .insert(transactions)
          .values({
            userId: profileId,
            accountId: mainAcc.id,
            type: 'transfer_in',
            amount: amt.toFixed(2),
            currency: mainAcc.currency,
            category: 'Savings & Goals',
            merchantOrSource: `Goal Withdrawal: ${goal.title}`,
            description:
              input.note || `Simulated savings goal withdrawal from ${linkedAcc.accountName} to main account`,
            transactionDate: dateStr(0),
            isSimulated: true,
          })
          .returning();

        await tx.insert(savingsContributions).values({
          userId: profileId,
          goalId: goal.id,
          accountId: linkedAcc.id,
          transactionId: txRow.id,
          amount: amt.toFixed(2),
          contributionType: 'withdrawal',
          note: input.note || '',
          contributedAt: dateStr(0),
        });

        return g;
      }
    });

    await refreshSmartAlerts(profileId);
    return updatedGoal;
  } catch (error) {
    console.error('Error in goal contribution:', error);
    throw new Error(error instanceof Error ? error.message : 'Failed to update goal.', {
      cause: error,
    });
  }
}

export async function completeOnboardingAtomic(
  profileId: number,
  payload: {
    fullName: string;
    country: string;
    currency: string;
    language: string;
    budgetingFrequency: string;
    monthlySalary: number;
    salaryFrequency: string;
    expectedSalaryDay: number;
    additionalIncome: number;
    bonusExpected: number;
    obligations: {
      rent: number;
      utilities: number;
      internetPhone: number;
      transportation: number;
      installments: number;
      otherRecurring: number;
    };
    goals: Array<{
      title: string;
      category: string;
      targetAmount: number;
      targetDate: string;
      monthlyContribution: number;
    }>;
    currentSavings: number;
    existingAccountBalance: number;
    existingDebtBalance: number;
    existingDebtInstallment: number;
  }
) {
  try {
    await db.transaction(async (tx) => {
      await tx
        .update(profiles)
        .set({
          fullName: payload.fullName.trim() || 'THAKHIRA User',
          country: payload.country,
          currency: payload.currency,
          language: normalizeLanguage(payload.language),
          budgetingFrequency: payload.budgetingFrequency,
          onboardingCompleted: true,
          onboardingStep: 5,
          isDemoProfile: false,
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, profileId));

      // Update account currencies and starting balances
      const accounts = await tx
        .select()
        .from(bankAccounts)
        .where(eq(bankAccounts.userId, profileId));

      const mainAcc = accounts.find((a) => a.accountType === 'main');
      const savAcc = accounts.find((a) => a.accountType === 'savings');
      const emgAcc = accounts.find((a) => a.accountType === 'emergency');

      const mainBal = round2(Math.max(0, payload.existingAccountBalance));
      const totalSav = round2(Math.max(0, payload.currentSavings));
      const emgShare = round2(totalSav * 0.4);
      const savShare = round2(totalSav - emgShare);

      if (mainAcc) {
        await tx
          .update(bankAccounts)
          .set({
            currency: payload.currency,
            availableBalance: mainBal.toFixed(2),
            totalBalance: mainBal.toFixed(2),
            updatedAt: new Date(),
          })
          .where(eq(bankAccounts.id, mainAcc.id));
      }
      if (savAcc) {
        await tx
          .update(bankAccounts)
          .set({
            currency: payload.currency,
            availableBalance: savShare.toFixed(2),
            totalBalance: savShare.toFixed(2),
            updatedAt: new Date(),
          })
          .where(eq(bankAccounts.id, savAcc.id));
      }
      if (emgAcc) {
        await tx
          .update(bankAccounts)
          .set({
            currency: payload.currency,
            availableBalance: emgShare.toFixed(2),
            totalBalance: emgShare.toFixed(2),
            updatedAt: new Date(),
          })
          .where(eq(bankAccounts.id, emgAcc.id));
      }

      // Income sources
      await tx.delete(incomeSources).where(eq(incomeSources.userId, profileId));
      await tx.delete(recurringIncome).where(eq(recurringIncome.userId, profileId));

      if (payload.monthlySalary > 0) {
        const [sal] = await tx
          .insert(incomeSources)
          .values({
            userId: profileId,
            name: 'Primary Monthly Salary',
            sourceType: 'salary',
            expectedAmount: round2(payload.monthlySalary).toFixed(2),
            currency: payload.currency,
            frequency: payload.salaryFrequency || 'monthly',
            expectedDay: payload.expectedSalaryDay || 25,
            isActive: true,
          })
          .returning();

        await tx.insert(recurringIncome).values({
          userId: profileId,
          incomeSourceId: sal.id,
          amount: round2(payload.monthlySalary).toFixed(2),
          currency: payload.currency,
          frequency: payload.salaryFrequency || 'monthly',
          nextDepositDate: dateStr(10),
          autoProposeAllocation: true,
        });
      }

      if (payload.additionalIncome > 0) {
        await tx.insert(incomeSources).values({
          userId: profileId,
          name: 'Freelance & Additional Income',
          sourceType: 'freelance',
          expectedAmount: round2(payload.additionalIncome).toFixed(2),
          currency: payload.currency,
          frequency: 'monthly',
          expectedDay: 15,
          isActive: true,
        });
      }

      // Obligations as bills
      await tx.delete(bills).where(eq(bills.userId, profileId));
      const obEntries = [
        { title: 'Rent / Housing', category: 'Housing', amount: payload.obligations.rent, offset: 5 },
        {
          title: 'Electricity & Water',
          category: 'Utilities',
          amount: payload.obligations.utilities,
          offset: 12,
        },
        {
          title: 'Internet & Mobile Plan',
          category: 'Utilities',
          amount: payload.obligations.internetPhone,
          offset: 16,
        },
        {
          title: 'Transportation Pass',
          category: 'Transportation',
          amount: payload.obligations.transportation,
          offset: 8,
        },
        {
          title: 'Other Recurring Obligations',
          category: 'Other',
          amount: payload.obligations.otherRecurring,
          offset: 20,
        },
      ].filter((e) => e.amount > 0);

      if (obEntries.length > 0) {
        await tx.insert(bills).values(
          obEntries.map((e) => ({
            userId: profileId,
            title: e.title,
            category: e.category,
            amount: round2(e.amount).toFixed(2),
            currency: payload.currency,
            dueDate: dateStr(e.offset),
            frequency: 'monthly',
            isPaid: false,
            isEssential: true,
          }))
        );
      }

      // Debt if declared
      await tx.delete(debts).where(eq(debts.userId, profileId));
      if (payload.existingDebtBalance > 0 || payload.obligations.installments > 0) {
        const bal = round2(Math.max(payload.existingDebtBalance, payload.obligations.installments * 6));
        const inst = round2(
          Math.max(payload.existingDebtInstallment, payload.obligations.installments, 50)
        );
        await tx.insert(debts).values({
          userId: profileId,
          name: 'Declared Installment / Loan',
          lender: 'Primary Lender',
          debtType: 'installment',
          totalPrincipal: bal.toFixed(2),
          outstandingBalance: bal.toFixed(2),
          monthlyInstallment: inst.toFixed(2),
          interestRate: '4.900',
          dueDay: 18,
          nextDueDate: dateStr(14),
          remainingInstallments: Math.max(1, Math.ceil(bal / inst)),
        });
      }

      // Savings goals
      await tx.delete(savingsGoals).where(eq(savingsGoals.userId, profileId));
      if (payload.goals.length > 0) {
        await tx.insert(savingsGoals).values(
          payload.goals
            .filter((g) => g.title.trim() && g.targetAmount > 0)
            .map((g, idx) => ({
              userId: profileId,
              accountId: savAcc?.id ?? null,
              title: g.title.trim(),
              category: g.category || 'Savings',
              targetAmount: round2(g.targetAmount).toFixed(2),
              currentAmount: idx === 0 ? Math.min(emgShare, g.targetAmount).toFixed(2) : '0.00',
              targetDate: g.targetDate || dateStr(180),
              monthlyContribution: round2(Math.max(25, g.monthlyContribution)).toFixed(2),
              priority: idx + 1,
              status: 'active',
            }))
        );
      }
    });

    await generateAndSaveBudgetsForUser(profileId, true);
    return { ok: true };
  } catch (error) {
    console.error('Error completing onboarding:', error);
    throw new Error('Failed to save onboarding setup.', { cause: error });
  }
}

export async function seedDemoProfileForUser(profileId: number) {
  try {
    const profileRows = await db.select().from(profiles).where(eq(profiles.id, profileId)).limit(1);
    if (profileRows.length === 0) throw new Error('Profile not found.');

    const cur = profileRows[0].currency || 'GBP';
    const lang = normalizeLanguage(profileRows[0].language);

    await db.transaction(async (tx) => {
      // Clear previous workspace records cleanly before seeding demo dataset
      await tx.delete(transactions).where(eq(transactions.userId, profileId));
      await tx.delete(incomeSources).where(eq(incomeSources.userId, profileId));
      await tx.delete(recurringIncome).where(eq(recurringIncome.userId, profileId));
      await tx.delete(budgets).where(eq(budgets.userId, profileId));
      await tx.delete(savingsGoals).where(eq(savingsGoals.userId, profileId));
      await tx.delete(subscriptions).where(eq(subscriptions.userId, profileId));
      await tx.delete(bills).where(eq(bills.userId, profileId));
      await tx.delete(debts).where(eq(debts.userId, profileId));
      await tx.delete(salaryAllocations).where(eq(salaryAllocations.userId, profileId));
      await tx.delete(financialAlerts).where(eq(financialAlerts.userId, profileId));
      await tx.delete(financialInsights).where(eq(financialInsights.userId, profileId));
      await tx.delete(financialScenarios).where(eq(financialScenarios.userId, profileId));
      await tx.delete(notifications).where(eq(notifications.userId, profileId));
      await tx.delete(chatMessages).where(eq(chatMessages.userId, profileId));

      await tx
        .update(profiles)
        .set({
          onboardingCompleted: true,
          onboardingStep: 5,
          isDemoProfile: true,
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, profileId));

      const accounts = await tx
        .select()
        .from(bankAccounts)
        .where(eq(bankAccounts.userId, profileId));
      const mainAcc = accounts.find((a) => a.accountType === 'main') ?? accounts[0];
      const savAcc = accounts.find((a) => a.accountType === 'savings') ?? mainAcc;
      const emgAcc = accounts.find((a) => a.accountType === 'emergency') ?? savAcc;

      await tx
        .update(bankAccounts)
        .set({ availableBalance: '2840.00', totalBalance: '2840.00', currency: cur })
        .where(eq(bankAccounts.id, mainAcc.id));
      if (savAcc.id !== mainAcc.id) {
        await tx
          .update(bankAccounts)
          .set({ availableBalance: '4200.00', totalBalance: '4200.00', currency: cur })
          .where(eq(bankAccounts.id, savAcc.id));
      }
      if (emgAcc.id !== mainAcc.id && emgAcc.id !== savAcc.id) {
        await tx
          .update(bankAccounts)
          .set({ availableBalance: '3150.00', totalBalance: '3150.00', currency: cur })
          .where(eq(bankAccounts.id, emgAcc.id));
      }

      const [salSrc] = await tx
        .insert(incomeSources)
        .values([
          {
            userId: profileId,
            name: 'TechCorp Monthly Salary',
            sourceType: 'salary',
            expectedAmount: '3200.00',
            currency: cur,
            frequency: 'monthly',
            expectedDay: 25,
            isActive: true,
          },
          {
            userId: profileId,
            name: 'Product Design Consulting',
            sourceType: 'freelance',
            expectedAmount: '450.00',
            currency: cur,
            frequency: 'monthly',
            expectedDay: 12,
            isActive: true,
          },
        ])
        .returning();

      await tx.insert(recurringIncome).values({
        userId: profileId,
        incomeSourceId: salSrc.id,
        amount: '3200.00',
        currency: cur,
        frequency: 'monthly',
        nextDepositDate: dateStr(12),
        autoProposeAllocation: true,
      });

      const lastMonth1 = getMonthPrefix(-1) + '-25';
      const lastMonth2 = getMonthPrefix(-1) + '-14';
      const lastMonth3 = getMonthPrefix(-1) + '-10';
      const lastMonth4 = getMonthPrefix(-1) + '-05';
      const twoMonthsAgo = getMonthPrefix(-2) + '-25';

      const [latestSalaryTx] = await tx
        .insert(transactions)
        .values([
          {
            userId: profileId,
            accountId: mainAcc.id,
            type: 'income',
            amount: '3200.00',
            currency: cur,
            category: 'Salary & Income',
            merchantOrSource: 'TechCorp Payroll (Simulated)',
            description: 'Monthly net salary deposit',
            transactionDate: dateStr(-3),
            isSimulated: true,
          },
          {
            userId: profileId,
            accountId: mainAcc.id,
            type: 'expense',
            amount: '1050.00',
            currency: cur,
            category: 'Housing',
            merchantOrSource: 'City Residences Ltd',
            description: 'Monthly apartment rent',
            transactionDate: dateStr(-2),
            isSimulated: true,
          },
          {
            userId: profileId,
            accountId: mainAcc.id,
            type: 'expense',
            amount: '142.50',
            currency: cur,
            category: 'Groceries',
            merchantOrSource: 'Waitrose & Partners',
            description: 'Weekly groceries',
            transactionDate: dateStr(-2),
            isSimulated: true,
            isCardTransaction: true,
          },
          {
            userId: profileId,
            accountId: mainAcc.id,
            type: 'expense',
            amount: '198.00',
            currency: cur,
            category: 'Dining & Restaurants',
            merchantOrSource: 'Bistro & Coffee Collective',
            description: 'Dining out this month',
            transactionDate: dateStr(-1),
            isSimulated: true,
            isCardTransaction: true,
          },
          {
            userId: profileId,
            accountId: mainAcc.id,
            type: 'expense',
            amount: '88.00',
            currency: cur,
            category: 'Transportation',
            merchantOrSource: 'Metro Transit Pass',
            description: 'Monthly commuter pass',
            transactionDate: dateStr(-1),
            isSimulated: true,
            isCardTransaction: true,
          },
          {
            userId: profileId,
            accountId: mainAcc.id,
            type: 'expense',
            amount: '115.00',
            currency: cur,
            category: 'Shopping',
            merchantOrSource: 'Nordic Home Goods',
            description: 'Desk & workspace accessories',
            transactionDate: dateStr(0),
            isSimulated: true,
            isCardTransaction: true,
          },
          // Last month history
          {
            userId: profileId,
            accountId: mainAcc.id,
            type: 'income',
            amount: '3200.00',
            currency: cur,
            category: 'Salary & Income',
            merchantOrSource: 'TechCorp Payroll (Simulated)',
            description: 'Previous month salary',
            transactionDate: lastMonth1,
            isSimulated: true,
          },
          {
            userId: profileId,
            accountId: mainAcc.id,
            type: 'expense',
            amount: '1050.00',
            currency: cur,
            category: 'Housing',
            merchantOrSource: 'City Residences Ltd',
            description: 'Monthly apartment rent',
            transactionDate: lastMonth4,
            isSimulated: true,
          },
          {
            userId: profileId,
            accountId: mainAcc.id,
            type: 'expense',
            amount: '245.00',
            currency: cur,
            category: 'Groceries',
            merchantOrSource: 'Waitrose & Partners',
            description: 'Monthly groceries',
            transactionDate: lastMonth3,
            isSimulated: true,
            isCardTransaction: true,
          },
          {
            userId: profileId,
            accountId: mainAcc.id,
            type: 'expense',
            amount: '132.00',
            currency: cur,
            category: 'Dining & Restaurants',
            merchantOrSource: 'Local Eateries',
            description: 'Dining out last month',
            transactionDate: lastMonth2,
            isSimulated: true,
            isCardTransaction: true,
          },
          {
            userId: profileId,
            accountId: mainAcc.id,
            type: 'expense',
            amount: '92.00',
            currency: cur,
            category: 'Utilities',
            merchantOrSource: 'GreenGrid Energy',
            description: 'Electricity & water',
            transactionDate: lastMonth2,
            isSimulated: true,
          },
          {
            userId: profileId,
            accountId: mainAcc.id,
            type: 'income',
            amount: '3100.00',
            currency: cur,
            category: 'Salary & Income',
            merchantOrSource: 'TechCorp Payroll (Simulated)',
            description: 'Prior month salary',
            transactionDate: twoMonthsAgo,
            isSimulated: true,
          },
        ])
        .returning();

      const insertedGoals = await tx
        .insert(savingsGoals)
        .values([
          {
            userId: profileId,
            accountId: emgAcc.id,
            title: '6-Month Emergency Cushion',
            category: 'Emergency Fund',
            targetAmount: '7500.00',
            currentAmount: '3150.00',
            targetDate: dateStr(240),
            monthlyContribution: '350.00',
            priority: 1,
            status: 'active',
          },
          {
            userId: profileId,
            accountId: savAcc.id,
            title: 'Autumn Kyoto & Tokyo Trip',
            category: 'Travel',
            targetAmount: '3600.00',
            currentAmount: '1450.00',
            targetDate: dateStr(180),
            monthlyContribution: '280.00',
            priority: 2,
            status: 'active',
          },
          {
            userId: profileId,
            accountId: savAcc.id,
            title: 'MacBook Pro Upgrade',
            category: 'Technology',
            targetAmount: '2200.00',
            currentAmount: '950.00',
            targetDate: dateStr(120),
            monthlyContribution: '220.00',
            priority: 3,
            status: 'active',
          },
        ])
        .returning();

      await tx.insert(subscriptions).values([
        {
          userId: profileId,
          name: 'Cloud Workspace Pro',
          amount: '18.00',
          currency: cur,
          billingFrequency: 'monthly',
          nextPaymentDate: dateStr(4),
          category: 'Subscriptions',
          isActive: true,
          isFlaggedExpensive: false,
        },
        {
          userId: profileId,
          name: 'Equinox Fitness Club',
          amount: '129.00',
          currency: cur,
          billingFrequency: 'monthly',
          nextPaymentDate: dateStr(6),
          category: 'Subscriptions',
          isActive: true,
          isFlaggedExpensive: true,
        },
        {
          userId: profileId,
          name: 'StreamMax 4K',
          amount: '16.99',
          currency: cur,
          billingFrequency: 'monthly',
          nextPaymentDate: dateStr(11),
          category: 'Entertainment',
          isActive: true,
          isFlaggedExpensive: false,
        },
        {
          userId: profileId,
          name: 'Annual Design Suite',
          amount: '240.00',
          currency: cur,
          billingFrequency: 'yearly',
          nextPaymentDate: dateStr(45),
          category: 'Subscriptions',
          isActive: true,
          isFlaggedExpensive: false,
        },
      ]);

      await tx.insert(bills).values([
        {
          userId: profileId,
          title: 'GreenGrid Electricity & Gas',
          category: 'Utilities',
          amount: '112.00',
          currency: cur,
          dueDate: dateStr(5),
          frequency: 'monthly',
          isPaid: false,
          isEssential: true,
        },
        {
          userId: profileId,
          title: 'Fiber Broadband & Mobile',
          category: 'Utilities',
          amount: '48.00',
          currency: cur,
          dueDate: dateStr(9),
          frequency: 'monthly',
          isPaid: false,
          isEssential: true,
        },
        {
          userId: profileId,
          title: 'Home Contents Insurance',
          category: 'Housing',
          amount: '26.00',
          currency: cur,
          dueDate: dateStr(19),
          frequency: 'monthly',
          isPaid: false,
          isEssential: true,
        },
      ]);

      await tx.insert(debts).values([
        {
          userId: profileId,
          name: '0% Tech Installment Plan',
          lender: 'Barclays Partner Finance',
          debtType: 'installment',
          totalPrincipal: '1800.00',
          outstandingBalance: '750.00',
          monthlyInstallment: '150.00',
          interestRate: '0.000',
          dueDay: 15,
          nextDueDate: dateStr(7),
          remainingInstallments: 5,
          repaymentTerms: '0% APR over 12 fixed monthly installments',
        },
        {
          userId: profileId,
          name: 'Auto Finance Loan',
          lender: 'Metro Auto Credit',
          debtType: 'loan',
          totalPrincipal: '9600.00',
          outstandingBalance: '5400.00',
          monthlyInstallment: '240.00',
          interestRate: '4.200',
          dueDay: 22,
          nextDueDate: dateStr(14),
          remainingInstallments: 23,
          repaymentTerms: 'Fixed 4.2% APR monthly amortization',
        },
      ]);

      // Create an active pending salary allocation proposal for the latest simulated salary so user can test approving/editing immediately!
      const proposal = buildDeterministicAllocationProposal({
        amount: 3200,
        kind: 'salary',
        currency: cur,
        bills: [
          { id: 1, title: 'GreenGrid', category: 'Utilities', amount: '112.00', currency: cur, dueDate: dateStr(5), isPaid: false, isEssential: true },
          { id: 2, title: 'Fiber', category: 'Utilities', amount: '48.00', currency: cur, dueDate: dateStr(9), isPaid: false, isEssential: true },
        ],
        debts: [
          { id: 1, name: 'Tech', outstandingBalance: '750', monthlyInstallment: '150', interestRate: '0', nextDueDate: dateStr(7), remainingInstallments: 5 },
          { id: 2, name: 'Auto', outstandingBalance: '5400', monthlyInstallment: '240', interestRate: '4.2', nextDueDate: dateStr(14), remainingInstallments: 23 },
        ],
        goals: insertedGoals.map((g) => ({
          id: g.id,
          title: g.title,
          category: g.category,
          targetAmount: g.targetAmount,
          currentAmount: g.currentAmount,
          targetDate: g.targetDate,
          monthlyContribution: g.monthlyContribution,
          priority: g.priority,
          status: g.status,
        })),
        accounts: [
          { id: mainAcc.id, accountName: mainAcc.accountName, accountType: 'main', currency: cur, availableBalance: '2840', totalBalance: '2840' },
          { id: emgAcc.id, accountName: emgAcc.accountName, accountType: 'emergency', currency: cur, availableBalance: '3150', totalBalance: '3150' },
        ],
        priorities: ['emergency_fund', 'savings', 'bills'],
        monthlyFixedFallback: 1210,
        lang,
      });

      await tx.insert(salaryAllocations).values({
        userId: profileId,
        incomeTransactionId: latestSalaryTx.id,
        accountId: mainAcc.id,
        allocationKind: 'salary',
        totalAmount: '3200.00',
        currency: cur,
        status: 'pending',
        proposalItems: proposal.items,
        aiSummary: proposal.summary,
        idempotencyKey: `demo-salary-${Date.now()}`,
      });
    });

    await generateAndSaveBudgetsForUser(profileId, false);
    return { seeded: true };
  } catch (error) {
    console.error('Error seeding demo profile:', error);
    throw new Error('Failed to load sample demo profile.', { cause: error });
  }
}

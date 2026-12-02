import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. profiles (linked to Firebase Auth uid)
export const profiles = pgTable(
  'profiles',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    googleUid: text('google_uid'),
    googleLinkedAt: timestamp('google_linked_at'),
    email: text('email').notNull(),
    passwordHash: text('password_hash'),
    emailVerified: boolean('email_verified').notNull().default(false),
    emailVerifiedAt: timestamp('email_verified_at'),
    fullName: text('full_name').notNull().default(''),
    country: text('country').notNull().default('United Kingdom'),
    currency: text('currency').notNull().default('GBP'),
    language: text('language').notNull().default('en'),
    budgetingFrequency: text('budgeting_frequency').notNull().default('monthly'),
    onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
    onboardingStep: integer('onboarding_step').notNull().default(1),
    isDemoProfile: boolean('is_demo_profile').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('profiles_uid_idx').on(t.uid),
    index('profiles_google_uid_idx').on(t.googleUid),
  ]
);

// 2. user_preferences
export const userPreferences = pgTable('user_preferences', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  financialPriorities: jsonb('financial_priorities').$type<string[]>().notNull().default(['emergency_fund', 'savings', 'bills']),
  aiRecommendationStyle: text('ai_recommendation_style').notNull().default('balanced'),
  aiEnabled: boolean('ai_enabled').notNull().default(true),
  notifyBudgetAlerts: boolean('notify_budget_alerts').notNull().default(true),
  notifyBillReminders: boolean('notify_bill_reminders').notNull().default(true),
  notifySalaryArrivals: boolean('notify_salary_arrivals').notNull().default(true),
  notifyGoalUpdates: boolean('notify_goal_updates').notNull().default(true),
  minBalanceBuffer: numeric('min_balance_buffer', { precision: 14, scale: 2 }).notNull().default('250.00'),
  activeBudgetMode: text('active_budget_mode').notNull().default('ai'), // 'ai' | 'custom' | 'hybrid'
  themePreference: text('theme_preference').notNull().default('system'), // 'light' | 'dark' | 'system'
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 3. bank_accounts
export const bankAccounts = pgTable(
  'bank_accounts',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    accountName: text('account_name').notNull(),
    accountType: text('account_type').notNull().default('main'), // 'main' | 'savings' | 'emergency' | 'goal_pot'
    accountIdentifier: text('account_identifier').notNull(),
    currency: text('currency').notNull().default('GBP'),
    availableBalance: numeric('available_balance', { precision: 14, scale: 2 }).notNull().default('0.00'),
    totalBalance: numeric('total_balance', { precision: 14, scale: 2 }).notNull().default('0.00'),
    isPrimary: boolean('is_primary').notNull().default(false),
    isSimulated: boolean('is_simulated').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('bank_accounts_user_idx').on(t.userId)]
);

// Simulated digital debit card (non-sensitive display attributes only; never real PAN/CVV/PIN)
export const debitCards = pgTable(
  'debit_cards',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    accountId: integer('account_id')
      .references(() => bankAccounts.id, { onDelete: 'cascade' })
      .notNull(),
    cardLabel: text('card_label').notNull().default('THAKHIRA Virtual Debit'),
    last4: text('last4').notNull().default('4829'),
    brand: text('brand').notNull().default('THAKHIRA Debit'),
    expiryDisplay: text('expiry_display').notNull().default('09/29'),
    isFrozen: boolean('is_frozen').notNull().default(false),
    dailyLimit: numeric('daily_limit', { precision: 14, scale: 2 }).notNull().default('500.00'),
    monthlyLimit: numeric('monthly_limit', { precision: 14, scale: 2 }).notNull().default('3000.00'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('debit_cards_user_idx').on(t.userId)]
);

// 4. transactions
export const transactions = pgTable(
  'transactions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    accountId: integer('account_id')
      .references(() => bankAccounts.id, { onDelete: 'cascade' })
      .notNull(),
    type: text('type').notNull(), // 'income' | 'expense' | 'transfer_in' | 'transfer_out' | 'allocation' | 'savings_contribution'
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    currency: text('currency').notNull().default('GBP'),
    category: text('category').notNull(),
    merchantOrSource: text('merchant_or_source').notNull(),
    description: text('description').notNull().default(''),
    transactionDate: text('transaction_date').notNull(), // YYYY-MM-DD
    isSimulated: boolean('is_simulated').notNull().default(true),
    isCardTransaction: boolean('is_card_transaction').notNull().default(false),
    idempotencyKey: text('idempotency_key'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('transactions_user_date_idx').on(t.userId, t.transactionDate),
    index('transactions_user_cat_idx').on(t.userId, t.category),
    uniqueIndex('transactions_user_idempotency_idx').on(t.userId, t.idempotencyKey),
  ]
);

// 5. income_sources
export const incomeSources = pgTable(
  'income_sources',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    sourceType: text('source_type').notNull().default('salary'), // 'salary' | 'bonus' | 'commission' | 'freelance' | 'other'
    expectedAmount: numeric('expected_amount', { precision: 14, scale: 2 }).notNull(),
    currency: text('currency').notNull().default('GBP'),
    frequency: text('frequency').notNull().default('monthly'), // 'weekly' | 'biweekly' | 'monthly' | 'one_time'
    expectedDay: integer('expected_day').notNull().default(25),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('income_sources_user_idx').on(t.userId)]
);

// 6. recurring_income
export const recurringIncome = pgTable(
  'recurring_income',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    incomeSourceId: integer('income_source_id')
      .references(() => incomeSources.id, { onDelete: 'cascade' })
      .notNull(),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    currency: text('currency').notNull().default('GBP'),
    frequency: text('frequency').notNull().default('monthly'),
    nextDepositDate: text('next_deposit_date').notNull(), // YYYY-MM-DD
    autoProposeAllocation: boolean('auto_propose_allocation').notNull().default(true),
    lastDepositedAt: timestamp('last_deposited_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('recurring_income_user_idx').on(t.userId)]
);

// 7. budgets
export const budgets = pgTable(
  'budgets',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    planType: text('plan_type').notNull().default('ai'), // 'ai' | 'custom' | 'hybrid'
    period: text('period').notNull().default('monthly'), // 'monthly' | 'weekly'
    totalLimit: numeric('total_limit', { precision: 14, scale: 2 }).notNull().default('0.00'),
    savingsTarget: numeric('savings_target', { precision: 14, scale: 2 }).notNull().default('0.00'),
    currency: text('currency').notNull().default('GBP'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('budgets_user_idx').on(t.userId)]
);

// 8. budget_categories
export const budgetCategories = pgTable(
  'budget_categories',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    categoryType: text('category_type').notNull().default('discretionary'), // 'essential' | 'discretionary' | 'savings' | 'debt'
    priority: integer('priority').notNull().default(5),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('budget_categories_user_idx').on(t.userId)]
);

// 9. budget_allocations
export const budgetAllocations = pgTable(
  'budget_allocations',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    budgetId: integer('budget_id')
      .references(() => budgets.id, { onDelete: 'cascade' })
      .notNull(),
    categoryId: integer('category_id')
      .references(() => budgetCategories.id, { onDelete: 'set null' }),
    categoryName: text('category_name').notNull(),
    categoryType: text('category_type').notNull().default('discretionary'),
    allocatedAmount: numeric('allocated_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    aiRecommendedAmount: numeric('ai_recommended_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    percentage: numeric('percentage', { precision: 6, scale: 2 }).notNull().default('0.00'),
    aiReasoning: text('ai_reasoning').notNull().default(''),
    priority: integer('priority').notNull().default(5),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('budget_allocations_budget_idx').on(t.budgetId)]
);

// 10. savings_goals
export const savingsGoals = pgTable(
  'savings_goals',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    accountId: integer('account_id')
      .references(() => bankAccounts.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    category: text('category').notNull().default('Savings'), // 'Emergency Fund' | 'Travel' | 'Car' | 'Education' | 'Technology' | 'Debt Repayment' | 'Custom'
    targetAmount: numeric('target_amount', { precision: 14, scale: 2 }).notNull(),
    currentAmount: numeric('current_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    targetDate: text('target_date').notNull(), // YYYY-MM-DD
    monthlyContribution: numeric('monthly_contribution', { precision: 14, scale: 2 }).notNull().default('0.00'),
    priority: integer('priority').notNull().default(3),
    status: text('status').notNull().default('active'), // 'active' | 'completed' | 'paused'
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('savings_goals_user_idx').on(t.userId)]
);

// 11. savings_contributions
export const savingsContributions = pgTable(
  'savings_contributions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    goalId: integer('goal_id')
      .references(() => savingsGoals.id, { onDelete: 'cascade' })
      .notNull(),
    accountId: integer('account_id')
      .references(() => bankAccounts.id, { onDelete: 'set null' }),
    transactionId: integer('transaction_id')
      .references(() => transactions.id, { onDelete: 'set null' }),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    contributionType: text('contribution_type').notNull().default('deposit'), // 'deposit' | 'withdrawal'
    note: text('note').notNull().default(''),
    contributedAt: text('contributed_at').notNull(), // YYYY-MM-DD
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('savings_contributions_goal_idx').on(t.goalId)]
);

// 12. subscriptions
export const subscriptions = pgTable(
  'subscriptions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    currency: text('currency').notNull().default('GBP'),
    billingFrequency: text('billing_frequency').notNull().default('monthly'), // 'weekly' | 'monthly' | 'quarterly' | 'yearly'
    nextPaymentDate: text('next_payment_date').notNull(), // YYYY-MM-DD
    category: text('category').notNull().default('Subscriptions'),
    isActive: boolean('is_active').notNull().default(true),
    isFlaggedExpensive: boolean('is_flagged_expensive').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('subscriptions_user_idx').on(t.userId)]
);

// 13. bills
export const bills = pgTable(
  'bills',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    category: text('category').notNull().default('Utilities'),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    currency: text('currency').notNull().default('GBP'),
    dueDate: text('due_date').notNull(), // YYYY-MM-DD
    frequency: text('frequency').notNull().default('monthly'),
    isPaid: boolean('is_paid').notNull().default(false),
    isEssential: boolean('is_essential').notNull().default(true),
    autoPayReminder: boolean('auto_pay_reminder').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('bills_user_idx').on(t.userId)]
);

// 14. debts
export const debts = pgTable(
  'debts',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    lender: text('lender').notNull().default(''),
    debtType: text('debt_type').notNull().default('installment'), // 'installment' | 'loan' | 'credit_card' | 'mortgage'
    totalPrincipal: numeric('total_principal', { precision: 14, scale: 2 }).notNull(),
    outstandingBalance: numeric('outstanding_balance', { precision: 14, scale: 2 }).notNull(),
    monthlyInstallment: numeric('monthly_installment', { precision: 14, scale: 2 }).notNull(),
    interestRate: numeric('interest_rate', { precision: 6, scale: 3 }).notNull().default('0.000'),
    dueDay: integer('due_day').notNull().default(15),
    nextDueDate: text('next_due_date').notNull(), // YYYY-MM-DD
    remainingInstallments: integer('remaining_installments').notNull().default(12),
    repaymentTerms: text('repayment_terms').notNull().default('Standard fixed monthly installment'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('debts_user_idx').on(t.userId)]
);

export interface AllocationProposalItem {
  key: string;
  label: string;
  targetAccountType: 'main' | 'savings' | 'emergency' | 'goal_pot';
  suggestedAmount: number;
  editedAmount: number;
  percentage: number;
  reasoning: string;
  goalId?: number;
}

// 15. salary_allocations
export const salaryAllocations = pgTable(
  'salary_allocations',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    incomeTransactionId: integer('income_transaction_id')
      .references(() => transactions.id, { onDelete: 'set null' }),
    accountId: integer('account_id')
      .references(() => bankAccounts.id, { onDelete: 'cascade' })
      .notNull(),
    allocationKind: text('allocation_kind').notNull().default('salary'), // 'salary' | 'bonus'
    totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).notNull(),
    currency: text('currency').notNull().default('GBP'),
    status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected' | 'executed'
    proposalItems: jsonb('proposal_items').$type<AllocationProposalItem[]>().notNull(),
    aiSummary: text('ai_summary').notNull().default(''),
    idempotencyKey: text('idempotency_key').notNull(),
    approvedAt: timestamp('approved_at'),
    executedAt: timestamp('executed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    index('salary_allocations_user_idx').on(t.userId),
    uniqueIndex('salary_allocations_idempotency_idx').on(t.userId, t.idempotencyKey),
  ]
);

// 16. financial_alerts
export const financialAlerts = pgTable(
  'financial_alerts',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    alertType: text('alert_type').notNull(), // 'budget_approaching' | 'budget_exceeded' | 'spending_spike' | 'unusual_tx' | 'upcoming_bill' | 'goal_behind' | 'low_balance'
    severity: text('severity').notNull().default('warning'), // 'info' | 'warning' | 'critical'
    title: text('title').notNull(),
    message: text('message').notNull(),
    category: text('category').notNull().default('General'),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('financial_alerts_user_idx').on(t.userId)]
);

// 17. financial_insights
export const financialInsights = pgTable(
  'financial_insights',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    insightType: text('insight_type').notNull(), // 'spending_pattern' | 'savings_opportunity' | 'budget_note' | 'health_score'
    title: text('title').notNull(),
    summary: text('summary').notNull(),
    reasoning: text('reasoning').notNull(),
    impactAmount: numeric('impact_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    isAiGenerated: boolean('is_ai_generated').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('financial_insights_user_idx').on(t.userId)]
);

// 18. financial_scenarios
export const financialScenarios = pgTable(
  'financial_scenarios',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    scenarioType: text('scenario_type').notNull().default('what_if'), // 'forecast' | 'what_if'
    assumptions: jsonb('assumptions').$type<Record<string, unknown>>().notNull(),
    projected3m: numeric('projected_3m', { precision: 14, scale: 2 }).notNull().default('0.00'),
    projected6m: numeric('projected_6m', { precision: 14, scale: 2 }).notNull().default('0.00'),
    projected1y: numeric('projected_1y', { precision: 14, scale: 2 }).notNull().default('0.00'),
    projected3y: numeric('projected_3y', { precision: 14, scale: 2 }).notNull().default('0.00'),
    projected5y: numeric('projected_5y', { precision: 14, scale: 2 }).notNull().default('0.00'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('financial_scenarios_user_idx').on(t.userId)]
);

// 19. notifications
export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    category: text('category').notNull().default('system'),
    actionUrl: text('action_url').notNull().default('/dashboard'),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('notifications_user_idx').on(t.userId)]
);

// Audit log for financial operations
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull().default(''),
    details: jsonb('details').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('audit_logs_user_idx').on(t.userId)]
);

// Ask THAKHIRA Chat History
export const chatMessages = pgTable(
  'chat_messages',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull(), // 'user' | 'assistant'
    content: text('content').notNull(),
    referencedMetrics: jsonb('referenced_metrics').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('chat_messages_user_idx').on(t.userId)]
);

// Expiring single-use tokens/codes for email verification and password recovery
export const authEmailTokens = pgTable(
  'auth_email_tokens',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    purpose: text('purpose').notNull(), // 'email_verification' | 'password_reset'
    email: text('email').notNull(),
    tokenHash: text('token_hash').notNull(),
    codeHash: text('code_hash').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    usedAt: timestamp('used_at'),
    attempts: integer('attempts').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    index('auth_email_tokens_user_idx').on(t.userId),
    index('auth_email_tokens_hash_idx').on(t.tokenHash),
  ]
);

// Relations
export const profilesRelations = relations(profiles, ({ one, many }) => ({
  preferences: one(userPreferences, {
    fields: [profiles.id],
    references: [userPreferences.userId],
  }),
  bankAccounts: many(bankAccounts),
  transactions: many(transactions),
  incomeSources: many(incomeSources),
  budgets: many(budgets),
  savingsGoals: many(savingsGoals),
  subscriptions: many(subscriptions),
  bills: many(bills),
  debts: many(debts),
  salaryAllocations: many(salaryAllocations),
  financialAlerts: many(financialAlerts),
  financialInsights: many(financialInsights),
  financialScenarios: many(financialScenarios),
  notifications: many(notifications),
}));

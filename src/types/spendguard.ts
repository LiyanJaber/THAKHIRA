export type PageId =
  | 'dashboard'
  | 'banking'
  | 'transactions'
  | 'budgets'
  | 'ai-manager'
  | 'goals'
  | 'simulator'
  | 'bills-subs'
  | 'ask-spendguard'
  | 'settings';

export interface Profile {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  country: string;
  currency: string;
  language: string;
  budgetingFrequency: 'monthly' | 'weekly';
  onboardingCompleted: boolean;
  onboardingStep: number;
  isDemoProfile: boolean;
  createdAt: string;
}

export type ThemePreference = 'light' | 'dark' | 'system';

export interface UserPreferences {
  id: number;
  userId: number;
  financialPriorities: string[];
  aiRecommendationStyle: 'conservative' | 'balanced' | 'growth';
  aiEnabled: boolean;
  notifyBudgetAlerts: boolean;
  notifyBillReminders: boolean;
  notifySalaryArrivals: boolean;
  notifyGoalUpdates: boolean;
  minBalanceBuffer: string;
  activeBudgetMode: 'ai' | 'custom' | 'hybrid';
  themePreference: ThemePreference;
}

export interface BankAccount {
  id: number;
  accountName: string;
  accountType: 'main' | 'savings' | 'emergency' | 'goal_pot';
  accountIdentifier: string;
  currency: string;
  availableBalance: string;
  totalBalance: string;
  isPrimary: boolean;
  isSimulated: boolean;
}

export interface DebitCard {
  id: number;
  accountId: number;
  cardLabel: string;
  last4: string;
  brand: string;
  expiryDisplay: string;
  isFrozen: boolean;
  dailyLimit: string;
  monthlyLimit: string;
}

export interface Transaction {
  id: number;
  accountId: number;
  type: 'income' | 'expense' | 'transfer_in' | 'transfer_out' | 'allocation' | 'savings_contribution';
  amount: string;
  currency: string;
  category: string;
  merchantOrSource: string;
  description: string;
  transactionDate: string;
  isSimulated: boolean;
  isCardTransaction: boolean;
  createdAt: string;
}

export interface IncomeSource {
  id: number;
  name: string;
  sourceType: 'salary' | 'bonus' | 'commission' | 'freelance' | 'other';
  expectedAmount: string;
  currency: string;
  frequency: string;
  expectedDay: number;
  isActive: boolean;
}

export interface RecurringIncomeItem {
  id: number;
  incomeSourceId: number;
  amount: string;
  currency: string;
  frequency: string;
  nextDepositDate: string;
  autoProposeAllocation: boolean;
}

export interface Budget {
  id: number;
  name: string;
  planType: 'ai' | 'custom' | 'hybrid';
  period: 'monthly' | 'weekly';
  totalLimit: string;
  savingsTarget: string;
  currency: string;
  isActive: boolean;
}

export interface BudgetAllocation {
  id: number;
  budgetId: number;
  categoryName: string;
  categoryType: 'essential' | 'discretionary' | 'savings' | 'debt';
  allocatedAmount: string;
  aiRecommendedAmount: string;
  percentage: string;
  aiReasoning: string;
  priority: number;
}

export interface SavingsGoal {
  id: number;
  accountId: number | null;
  title: string;
  category: string;
  targetAmount: string;
  currentAmount: string;
  targetDate: string;
  monthlyContribution: string;
  priority: number;
  status: 'active' | 'completed' | 'paused';
}

export interface SubscriptionItem {
  id: number;
  name: string;
  amount: string;
  currency: string;
  billingFrequency: 'weekly' | 'monthly' | 'quarterly' | 'yearly';
  nextPaymentDate: string;
  category: string;
  isActive: boolean;
  isFlaggedExpensive: boolean;
}

export interface BillItem {
  id: number;
  title: string;
  category: string;
  amount: string;
  currency: string;
  dueDate: string;
  frequency: string;
  isPaid: boolean;
  isEssential: boolean;
}

export interface DebtItem {
  id: number;
  name: string;
  lender: string;
  debtType: string;
  totalPrincipal: string;
  outstandingBalance: string;
  monthlyInstallment: string;
  interestRate: string;
  dueDay: number;
  nextDueDate: string;
  remainingInstallments: number;
  repaymentTerms: string;
}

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

export interface SalaryAllocation {
  id: number;
  incomeTransactionId: number | null;
  accountId: number;
  allocationKind: 'salary' | 'bonus';
  totalAmount: string;
  currency: string;
  status: 'pending' | 'approved' | 'rejected' | 'executed';
  proposalItems: AllocationProposalItem[];
  aiSummary: string;
  createdAt: string;
  executedAt: string | null;
}

export interface FinancialAlert {
  id: number;
  alertType: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  message: string;
  category: string;
  isRead: boolean;
  createdAt: string;
}

export interface FinancialInsight {
  id: number;
  insightType: string;
  title: string;
  summary: string;
  reasoning: string;
  impactAmount: string;
  isAiGenerated: boolean;
  createdAt: string;
}

export interface FinancialScenario {
  id: number;
  name: string;
  scenarioType: string;
  assumptions: Record<string, number>;
  projected3m: string;
  projected6m: string;
  projected1y: string;
  projected3y: string;
  projected5y: string;
  createdAt: string;
}

export interface NotificationItem {
  id: number;
  title: string;
  body: string;
  category: string;
  actionUrl: string;
  isRead: boolean;
  createdAt: string;
}

export interface ChatMessageItem {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export interface WorkspaceData {
  profile: Profile;
  preferences: UserPreferences;
  accounts: BankAccount[];
  cards: DebitCard[];
  transactions: Transaction[];
  incomeSources: IncomeSource[];
  recurringIncome: RecurringIncomeItem[];
  budgets: Budget[];
  budgetAllocations: BudgetAllocation[];
  savingsGoals: SavingsGoal[];
  subscriptions: SubscriptionItem[];
  bills: BillItem[];
  debts: DebtItem[];
  salaryAllocations: SalaryAllocation[];
  alerts: FinancialAlert[];
  insights: FinancialInsight[];
  scenarios: FinancialScenario[];
  notifications: NotificationItem[];
  chatMessages: ChatMessageItem[];
  analytics: {
    currency: string;
    totalAccountBalance: number;
    totalSavingsBalance: number;
    emergencyBalance: number;
    monthlyIncomeThisMonth: number;
    declaredMonthlyIncome: number;
    effectiveMonthlyIncome: number;
    monthlyExpensesThisMonth: number;
    monthlyIncomeLastMonth: number;
    monthlyExpensesLastMonth: number;
    monthlySubscriptionsCost: number;
    annualSubscriptionsCost: number;
    monthlyDebtInstallments: number;
    categoryTotalsThisMonth: Record<string, number>;
    categoryTotalsLastMonth: Record<string, number>;
    safeToSpend: {
      mainAvailableBalance: number;
      upcomingUnpaidBills: number;
      monthlyDebtInstallments: number;
      monthlyGoalCommitments: number;
      minBalanceBuffer: number;
      remainingMonthlyDiscretionary: number;
      suggestedWeeklyAllowance: number;
      safeToSpendToday: number;
      remainingDaysInMonth: number;
    };
    healthScore: {
      score: number;
      disclaimer: string;
      factors: Array<{ name: string; score: number; max: number; detail: string }>;
    };
    forecast: Array<{
      label: string;
      months: number;
      currentHabits: number;
      aiPlan: number;
    }>;
    currentMonthlySavings: number;
    aiRecommendedMonthlySavings: number;
    plainLanguageConclusions: PlainLanguageConclusion[];
  };
}

export interface PlainLanguageConclusion {
  title: string;
  detail: string;
  tone: 'info' | 'success' | 'warning';
}

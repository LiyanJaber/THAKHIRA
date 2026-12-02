import React, { useEffect, useState } from 'react';
import { Send, Sparkles, Trash2 } from 'lucide-react';
import { Card, SectionHeader } from '../components/ui/Primitives';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { translateApiError } from '../i18n';
import { formatMoney } from '../shared/currencies';
import type { ChatMessageItem, WorkspaceData } from '../types/spendguard';

export const AskSpendGuardPage: React.FC<{
  workspace: WorkspaceData;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}> = ({ workspace, onNotify }) => {
  const { apiFetch, setWorkspace } = useAuth();
  const { language, dict } = useLanguage();
  const isAr = language === 'ar';
  const cur = workspace.profile.currency;

  const [messages, setMessages] = useState<ChatMessageItem[]>(workspace.chatMessages);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    setMessages(workspace.chatMessages);
  }, [workspace.chatMessages]);

  const sendQuestion = async (textToAsk: string) => {
    const q = textToAsk.trim();
    if (!q || asking) return;
    setAsking(true);
    setQuestion('');

    const optimisticUser: ChatMessageItem = {
      id: Date.now(),
      role: 'user',
      content: q,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);

    try {
      const res = await apiFetch<{
        answer: string;
        usedAi: boolean;
        messages: ChatMessageItem[];
      }>('/api/ai/ask', {
        method: 'POST',
        body: JSON.stringify({ question: q, language }),
      });
      setMessages(res.messages);
      setWorkspace((prev) => (prev ? { ...prev, chatMessages: res.messages } : prev));
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUser.id));
      setQuestion((curQ) => (curQ.trim() ? curQ : q));
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, language)
          : isAr
            ? 'تعذّر الوصول إلى مساعد ذخيرة.'
            : 'Unable to reach Ask THAKHIRA.'
      );
    } finally {
      setAsking(false);
    }
  };

  const clearHistory = async () => {
    try {
      await apiFetch('/api/ai/chat', { method: 'DELETE' });
      setMessages([]);
      setWorkspace((prev) => (prev ? { ...prev, chatMessages: [] } : prev));
      onNotify('info', dict.ask.toastCleared);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? translateApiError(err.message, language)
          : isAr
            ? 'تعذّر مسح المحادثة.'
            : 'Unable to clear chat.'
      );
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Grounded Metrics Sidebar */}
      <Card className="p-5 lg:col-span-4 space-y-4 h-fit">
        <SectionHeader
          title={isAr ? 'أرقامك الحقيقية المباشرة' : 'Your Live Numbers'}
          subtitle={
            isAr
              ? 'تعتمد الإجابات مباشرة على سجلات حسابك المحفوظة'
              : 'Answers are based directly on your saved account records'
          }
        />
        <div className="space-y-2.5 text-xs">
          <div className="flex justify-between py-2 border-b border-[var(--sg-border)]">
            <span className="text-[var(--sg-muted)]">
              {isAr ? 'رصيد الحساب الرئيسي' : 'Main account balance'}
            </span>
            <span className="ltr-num font-mono font-semibold text-[var(--sg-ink)] tabular-nums">
              {formatMoney(workspace.analytics.safeToSpend.mainAvailableBalance, cur, language)}
            </span>
          </div>
          <div className="flex justify-between py-2 border-b border-[var(--sg-border)]">
            <span className="text-[var(--sg-muted)]">
              {isAr ? 'الحد اليومي الآمن للإنفاق' : 'Safe to spend today'}
            </span>
            <span className="ltr-num font-mono font-semibold text-[#2563EB] dark:text-blue-400 tabular-nums">
              {formatMoney(workspace.analytics.safeToSpend.safeToSpendToday, cur, language)}
            </span>
          </div>
          <div className="flex justify-between py-2 border-b border-[var(--sg-border)]">
            <span className="text-[var(--sg-muted)]">
              {isAr ? 'هذا الشهر: الوارد / الصادر' : 'This month: In / Out'}
            </span>
            <span className="ltr-num font-mono text-[var(--sg-ink)] tabular-nums">
              {formatMoney(workspace.analytics.effectiveMonthlyIncome, cur, language)} /{' '}
              {formatMoney(workspace.analytics.monthlyExpensesThisMonth, cur, language)}
            </span>
          </div>
          <div className="flex justify-between py-2 border-b border-[var(--sg-border)]">
            <span className="text-[var(--sg-muted)]">
              {isAr ? 'الاشتراكات شهرياً' : 'Subscriptions per month'}
            </span>
            <span className="ltr-num font-mono text-[var(--sg-ink)] tabular-nums">
              {formatMoney(workspace.analytics.monthlySubscriptionsCost, cur, language)}
            </span>
          </div>
        </div>

        <div className="pt-2">
          <div className="text-xs font-semibold text-[var(--sg-ink)] mb-2">
            {dict.ask.starterTitle}
          </div>
          <div className="space-y-1.5">
            {dict.ask.starterPrompts.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => sendQuestion(p)}
                className="w-full text-start px-3 py-2 text-xs text-[var(--sg-ink-secondary)] hover:text-[var(--sg-accent-ink)] bg-[var(--sg-subtle)] hover:bg-[var(--sg-accent-soft)] rounded-lg border border-[var(--sg-border)] transition-colors"
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        <p className="text-[11px] text-[var(--sg-muted)] leading-relaxed">
          {isAr
            ? 'يقدّم ذخيرة إرشادات مالية يومية مستندة إلى أرقامك الشخصية ولا يُغني عن الاستشارة الضريبية أو الاستثمارية المتخصصة.'
            : 'THAKHIRA gives everyday guidance from your own numbers and is not a substitute for regulated tax or investment advice.'}
        </p>
      </Card>

      {/* Chat Thread */}
      <Card className="p-5 lg:col-span-8 flex flex-col min-h-[540px] max-h-[75vh]">
        <div className="flex items-center justify-between pb-4 border-b border-[var(--sg-border)]">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-[var(--sg-accent-soft)] text-[var(--sg-accent-ink)] flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[var(--sg-ink)]">{dict.ask.title}</h2>
              <p className="text-xs text-[var(--sg-muted)]">
                {isAr
                  ? `إجابات واضحة مخصصة لوضعك المالي بعملة ${cur}`
                  : `Clear answers tailored to your ${cur} finances`}
              </p>
            </div>
          </div>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={clearHistory}
              className="inline-flex items-center gap-1 text-xs text-[var(--sg-muted)] hover:text-[#DC4C4C] dark:hover:text-red-400"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {dict.ask.clearChatBtn}
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto py-4 space-y-4">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6 py-12">
              <Sparkles className="w-8 h-8 text-[#2563EB] dark:text-blue-400 mb-3" />
              <h3 className="text-sm font-semibold text-[var(--sg-ink)]">
                {dict.ask.emptyChatTitle}
              </h3>
              <p className="text-xs text-[var(--sg-muted)] max-w-md mt-1">
                {dict.ask.emptyChatDesc}
              </p>
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-4 py-3 text-sm whitespace-pre-wrap leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-[#2563EB] text-white'
                      : 'bg-[var(--sg-subtle)] border border-[var(--sg-border)] text-[var(--sg-ink)]'
                  }`}
                >
                  {m.content}
                </div>
              </div>
            ))
          )}
          {asking && (
            <div className="flex justify-start">
              <div className="bg-[var(--sg-subtle)] border border-[var(--sg-border)] rounded-xl px-4 py-3 text-xs text-[var(--sg-muted)]">
                {isAr ? 'جاري مراجعة أرقامك...' : 'Checking your numbers...'}
              </div>
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendQuestion(question);
          }}
          className="pt-3 border-t border-[var(--sg-border)] flex items-center gap-2"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={dict.ask.placeholder}
            className="flex-1 px-3.5 py-2.5 text-sm border border-[var(--sg-border-strong)] rounded-lg bg-[var(--sg-input)] text-[var(--sg-ink)] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
          />
          <button
            type="submit"
            disabled={asking || !question.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg disabled:opacity-50"
          >
            <Send className="w-4 h-4 rtl:-scale-x-100" />
            {dict.ask.sendBtn}
          </button>
        </form>
      </Card>
    </div>
  );
};

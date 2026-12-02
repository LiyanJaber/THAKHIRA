import React, { useEffect } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

export const CHART_TOOLTIP_STYLE: React.CSSProperties = {
  backgroundColor: 'var(--sg-tooltip-bg)',
  borderColor: 'var(--sg-tooltip-border)',
  borderRadius: '10px',
  color: 'var(--sg-ink)',
  fontSize: '12px',
  boxShadow: '0 8px 24px rgba(15, 23, 42, 0.16)',
};

export const CHART_TOOLTIP_LABEL_STYLE: React.CSSProperties = {
  color: 'var(--sg-ink)',
  fontWeight: 600,
  marginBottom: '2px',
};

export const Card: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => (
  <div
    className={`bg-[var(--sg-card)] border border-[var(--sg-border)] rounded-xl ${className}`}
  >
    {children}
  </div>
);

export const SectionHeader: React.FC<{
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}> = ({ title, subtitle, action }) => (
  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
    <div>
      <h2 className="text-base font-semibold text-[var(--sg-ink)] tracking-tight">{title}</h2>
      {subtitle && <p className="text-sm text-[var(--sg-muted)] mt-0.5">{subtitle}</p>}
    </div>
    {action && <div className="shrink-0">{action}</div>}
  </div>
);

export const StatusLabel: React.FC<{
  tone: 'success' | 'warning' | 'error' | 'info' | 'neutral';
  label: string;
}> = ({ tone, label }) => {
  const styles: Record<string, string> = {
    success: 'text-[#16A36A] dark:text-emerald-400',
    warning: 'text-[#B45309] dark:text-amber-400',
    error: 'text-[#DC4C4C] dark:text-red-400',
    info: 'text-[#2563EB] dark:text-blue-400',
    neutral: 'text-[var(--sg-muted)]',
  };
  return <span className={`text-xs font-semibold ${styles[tone]}`}>{label}</span>;
};

export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ icon, title, description, actionLabel, onAction }) => (
  <div className="flex flex-col items-center justify-center text-center py-12 px-6 border border-dashed border-[var(--sg-border-strong)] rounded-xl bg-[var(--sg-subtle)]/55">
    <div className="w-11 h-11 rounded-lg bg-[var(--sg-accent-soft)] text-[var(--sg-accent-ink)] flex items-center justify-center mb-3">
      {icon}
    </div>
    <h3 className="text-sm font-semibold text-[var(--sg-ink)]">{title}</h3>
    <p className="text-sm text-[var(--sg-muted)] max-w-md mt-1">{description}</p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="mt-4 px-4 py-2 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors whitespace-nowrap"
      >
        {actionLabel}
      </button>
    )}
  </div>
);

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}> = ({ open, onClose, title, subtitle, children, maxWidthClass = 'max-w-lg' }) => {
  const { dict } = useLanguage();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full ${maxWidthClass} bg-[var(--sg-card)] text-[var(--sg-ink)] border border-[var(--sg-border)] rounded-xl shadow-xl max-h-[90vh] flex flex-col`}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[var(--sg-border)]">
          <div>
            <h3 className="text-base font-semibold text-[var(--sg-ink)]">{title}</h3>
            {subtitle && <p className="text-xs text-[var(--sg-muted)] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[var(--sg-muted)] hover:text-[var(--sg-ink)] rounded-lg hover:bg-[var(--sg-hover)] transition-colors"
            aria-label={dict.common.closeDialog}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
};

export const ConfirmDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  confirmTone?: 'primary' | 'danger';
  loading?: boolean;
}> = ({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel,
  confirmTone = 'primary',
  loading = false,
}) => {
  const { dict } = useLanguage();
  return (
    <Modal open={open} onClose={onClose} title={title} maxWidthClass="max-w-md">
      <p className="text-sm text-[var(--sg-ink-secondary)] leading-relaxed">{message}</p>
      <div className="flex items-center justify-end gap-3 mt-6">
        <button
          type="button"
          onClick={onClose}
          disabled={loading}
          className="px-4 py-2 text-sm font-medium text-[var(--sg-ink)] bg-[var(--sg-input)] border border-[var(--sg-border)] hover:bg-[var(--sg-hover)] rounded-lg transition-colors"
        >
          {dict.common.cancel}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={loading}
          className={`px-4 py-2 text-sm font-medium text-white rounded-lg transition-colors disabled:opacity-50 ${
            confirmTone === 'danger'
              ? 'bg-[#DC4C4C] hover:bg-[#B91C1C]'
              : 'bg-[#2563EB] hover:bg-[#1D4ED8]'
          }`}
        >
          {loading ? dict.common.processing : (confirmLabel ?? dict.common.confirm)}
        </button>
      </div>
    </Modal>
  );
};

export const ToastBanner: React.FC<{
  toast: { type: 'success' | 'error' | 'info'; message: string } | null;
  onDismiss: () => void;
}> = ({ toast, onDismiss }) => {
  const { dict } = useLanguage();
  if (!toast) return null;
  const styles = {
    success:
      'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-950/95 dark:border-emerald-800/80 dark:text-emerald-200',
    error:
      'bg-red-50 border-red-200 text-red-900 dark:bg-red-950/95 dark:border-red-800/80 dark:text-red-200',
    info: 'bg-[#E9F2FF] border-blue-200 text-[#172B4D] dark:bg-[#162747] dark:border-blue-800/80 dark:text-blue-100',
  };
  const Icon =
    toast.type === 'success' ? CheckCircle2 : toast.type === 'error' ? AlertCircle : Info;

  return (
    <div className="fixed bottom-5 end-5 z-50 max-w-sm">
      <div
        className={`flex items-start gap-3 px-4 py-3 border rounded-xl shadow-md ${styles[toast.type]}`}
      >
        <Icon className="w-4 h-4 mt-0.5 shrink-0" />
        <p className="text-sm font-medium leading-snug flex-1">{toast.message}</p>
        <button
          type="button"
          onClick={onDismiss}
          className="text-current opacity-60 hover:opacity-100"
          aria-label={dict.common.dismissMessage}
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

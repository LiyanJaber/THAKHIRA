import { en, type TranslationDict } from './en.ts';
import { ar } from './ar.ts';
import { SUPPORTED_COUNTRIES, SUPPORTED_CURRENCIES } from '../shared/currencies.ts';

export type AppLanguage = 'en' | 'ar';

export const LANG_STORAGE_KEY = 'thakhira_lang';

const DICTIONARIES: Record<AppLanguage, TranslationDict> = { en, ar };

export function normalizeLanguage(val: unknown): AppLanguage {
  return val === 'ar' ? 'ar' : 'en';
}

export function getDictionary(lang: AppLanguage): TranslationDict {
  return DICTIONARIES[lang] ?? en;
}

export function t(
  lang: AppLanguage,
  path: string,
  vars?: Record<string, string | number>
): string {
  const dict = getDictionary(lang);
  const parts = path.split('.');
  let current: unknown = dict;
  for (const part of parts) {
    if (current && typeof current === 'object' && part in (current as Record<string, unknown>)) {
      current = (current as Record<string, unknown>)[part];
    } else {
      current = undefined;
      break;
    }
  }
  if (typeof current !== 'string') {
    // Fallback to English
    let fb: unknown = en;
    for (const part of parts) {
      if (fb && typeof fb === 'object' && part in (fb as Record<string, unknown>)) {
        fb = (fb as Record<string, unknown>)[part];
      } else {
        fb = path;
        break;
      }
    }
    current = typeof fb === 'string' ? fb : path;
  }

  let text = current as string;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replaceAll(`{${k}}`, String(v));
    }
  }
  return text;
}

export function translateCategory(category: string, lang: AppLanguage): string {
  const dict = getDictionary(lang);
  const map = dict.categories as Record<string, string>;
  return map[category] ?? category;
}

export function translateAccountType(accountType: string, lang: AppLanguage): string {
  const dict = getDictionary(lang);
  const map = dict.accountTypes as Record<string, string>;
  return map[accountType] ?? accountType;
}

export function translateAccountName(name: string, lang: AppLanguage): string {
  const dict = getDictionary(lang);
  const map = dict.accountDefaultNames as Record<string, string>;
  if (map[name]) return map[name];
  if (name === 'SpendGuard Main') return lang === 'ar' ? 'حساب ذخيرة الرئيسي' : 'THAKHIRA Main';
  return name;
}

export function translateCardBrand(brand: string, lang: AppLanguage): string {
  const lower = brand.toLowerCase();
  if (lower.includes('virtual')) {
    return lang === 'ar' ? 'بطاقة ذخيرة الافتراضية' : 'THAKHIRA Virtual Debit';
  }
  if (lower.includes('spendguard') || lower.includes('thakhira')) {
    return lang === 'ar' ? 'بطاقة خصم ذخيرة' : 'THAKHIRA Debit';
  }
  return brand;
}

export function translateCardLabel(label: string, lang: AppLanguage): string {
  const lower = label.toLowerCase();
  if (lower.includes('spendguard') || lower.includes('thakhira') || lower === 'primary debit card') {
    return lang === 'ar' ? 'بطاقة ذخيرة الافتراضية' : 'THAKHIRA Virtual Debit';
  }
  return label;
}

export function translateFrequency(freq: string, lang: AppLanguage): string {
  const dict = getDictionary(lang);
  const map = dict.frequencies as Record<string, string>;
  return map[freq] ?? freq;
}

export function translateSourceType(sourceType: string, lang: AppLanguage): string {
  const dict = getDictionary(lang);
  const map = dict.sourceTypes as Record<string, string>;
  return map[sourceType] ?? sourceType;
}

export function translateTxType(txType: string, lang: AppLanguage): string {
  const dict = getDictionary(lang);
  const map = dict.txTypes as Record<string, string>;
  return map[txType] ?? txType;
}

export function translateCategoryType(categoryType: string, lang: AppLanguage): string {
  const dict = getDictionary(lang);
  const map = dict.categoryTypes as Record<string, string>;
  return map[categoryType] ?? categoryType;
}

export function translateGoalStatus(status: string, lang: AppLanguage): string {
  const dict = getDictionary(lang);
  const map = dict.goalStatuses as Record<string, string>;
  return map[status] ?? status;
}

export function translateDebtType(debtType: string, lang: AppLanguage): string {
  const dict = getDictionary(lang);
  const map = dict.obligations.debtTypes as Record<string, string>;
  return map[debtType] ?? debtType;
}

export function translateCountry(country: string, lang: AppLanguage): string {
  if (lang !== 'ar') return country;
  const found = SUPPORTED_COUNTRIES.find((c) => c.name === country);
  return found ? found.nameAr : country;
}

export function translateCurrencyName(code: string, lang: AppLanguage): string {
  const found = SUPPORTED_CURRENCIES.find((c) => c.code === code);
  if (!found) return code;
  return lang === 'ar' ? found.nameAr : found.name;
}

export function translatePriorityKey(key: string, lang: AppLanguage): string {
  const dict = getDictionary(lang);
  const map = dict.onboarding.priorities as Record<string, { label: string; desc: string }>;
  return map[key]?.label ?? key;
}

export function translateHorizonLabel(label: string, lang: AppLanguage): string {
  if (lang !== 'ar') return label;
  const map: Record<string, string> = {
    '3 Months': '3 أشهر',
    '6 Months': '6 أشهر',
    '1 Year': 'سنة واحدة',
    '3 Years': '3 سنوات',
    '5 Years': '5 سنوات',
  };
  return map[label] ?? label;
}

export function translateAllocationLabel(key: string, fallback: string, lang: AppLanguage): string {
  if (lang !== 'ar') {
    return fallback.replace(/SpendGuard/gi, 'THAKHIRA');
  }
  const map: Record<string, string> = {
    emergency: 'تعزيز احتياطي الطوارئ',
    savings: 'محفظة الادخار المستقبلية',
    goals: 'تمويل أهداف الادخار النشطة',
    debt: 'احتياطي سداد الأقساط',
    main: 'حساب الإنفاق اليومي والفواتير',
  };
  return map[key] ?? fallback;
}

export function translateApiError(message: string, lang: AppLanguage): string {
  if (lang !== 'ar') return message.replace(/SpendGuard/gi, 'THAKHIRA');
  const trimmed = message.trim();
  const exactMap: Record<string, string> = {
    'Incorrect email or password.': 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
    'Unable to create account.': 'تعذّر إنشاء الحساب. يرجى المحاولة مرة أخرى.',
    'Authentication required. Please sign in again.': 'يلزم تسجيل الدخول للمتابعة.',
    'Unable to load workspace.': 'تعذّر تحميل بيانات مساحتك المالية.',
    'An account with this email already exists.': 'يوجد حساب مسجل بهذا البريد الإلكتروني بالفعل.',
    'Insufficient available balance in the source account.': 'الرصيد المتاح في الحساب المصدر غير كافٍ.',
    'Please choose two different accounts.': 'يرجى اختيار حسابين مختلفين.',
    'Not signed in.': 'أنت غير مسجّل الدخول.',
    'Password must be at least 8 characters long.': 'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.',
    'Password must be at most 128 characters long.': 'يجب ألا تتجاوز كلمة المرور 128 حرفاً.',
    'Password must include at least one uppercase English letter (A–Z).':
      'يجب أن تتضمن كلمة المرور حرفاً إنجليزياً كبيراً واحداً على الأقل (A–Z).',
    'Password must include at least one lowercase English letter (a–z).':
      'يجب أن تتضمن كلمة المرور حرفاً إنجليزياً صغيراً واحداً على الأقل (a–z).',
    'Password must include at least one number (0–9).':
      'يجب أن تتضمن كلمة المرور رقماً واحداً على الأقل (0–9).',
    'Password must be at least 8 characters and include an uppercase English letter (A–Z), a lowercase English letter (a–z), and a number (0–9).':
      'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل، وأن تحتوي على حرف إنجليزي كبير (A–Z) وحرف إنجليزي صغير (a–z) ورقم (0–9).',
    'Google Sign-In is unavailable until Firebase is configured.':
      'تسجيل الدخول عبر Google غير متاح حالياً حتى يتم إعداد Firebase. يمكنك استخدام البريد الإلكتروني وكلمة المرور.',
    'Please verify your email address before signing in.':
      'يرجى تأكيد بريدك الإلكتروني قبل تسجيل الدخول.',
    'This verification code or link is invalid or has expired.':
      'رمز أو رابط التحقق غير صالح أو منتهي الصلاحية.',
    'This verification code or link has already been used.':
      'تم استخدام رمز أو رابط التحقق هذا بالفعل.',
    'Too many incorrect codes. Please request a new verification email.':
      'عدد المحاولات الخاطئة كبير جداً. يرجى طلب رسالة تحقق جديدة.',
    'This password reset code or link is invalid or has expired.':
      'رمز أو رابط استعادة كلمة المرور غير صالح أو منتهي الصلاحية.',
    'Too many incorrect recovery codes. Please request a new password reset email.':
      'عدد المحاولات الخاطئة كبير جداً. يرجى طلب رسالة استعادة جديدة.',
    'This password reset code or link has already been used.':
      'تم استخدام رمز أو رابط استعادة كلمة المرور هذا بالفعل.',
    'This password reset link is invalid or has expired.':
      'رابط استعادة كلمة المرور غير صالح أو منتهي الصلاحية.',
    'No account found for this email address.':
      'لا يوجد حساب مسجّل بهذا البريد الإلكتروني.',
    'This email address is already verified. You can sign in.':
      'هذا البريد الإلكتروني مؤكَّد بالفعل. يمكنك تسجيل الدخول.',
    'Please verify your Google email address before linking it to an existing account.':
      'يرجى تأكيد عنوان بريد Google الإلكتروني قبل ربطه بحساب قائم.',
    'This email address is already linked to another Google account.':
      'هذا البريد الإلكتروني مرتبط بالفعل بحساب Google آخر.',
    'A verified Google email address is required to sign in.':
      'يلزم وجود بريد إلكتروني مؤكَّد في Google لتسجيل الدخول.',
  };
  if (exactMap[trimmed]) return exactMap[trimmed];
  return message.replace(/SpendGuard/gi, 'ذخيرة');
}

export { en, ar };

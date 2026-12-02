export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

export type PasswordRuleKey = 'uppercase' | 'lowercase' | 'number' | 'minLength';

export interface PasswordRuleStatus {
  key: PasswordRuleKey;
  satisfied: boolean;
}

export function evaluatePasswordRules(password: string): PasswordRuleStatus[] {
  return [
    { key: 'uppercase', satisfied: /[A-Z]/.test(password) },
    { key: 'lowercase', satisfied: /[a-z]/.test(password) },
    { key: 'number', satisfied: /[0-9]/.test(password) },
    { key: 'minLength', satisfied: password.length >= PASSWORD_MIN_LENGTH },
  ];
}

export function isPasswordStrong(password: string): boolean {
  if (password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) {
    return false;
  }
  return /[A-Z]/.test(password) && /[a-z]/.test(password) && /[0-9]/.test(password);
}

export function validatePasswordServer(password: string): { valid: boolean; error?: string } {
  if (password.length > PASSWORD_MAX_LENGTH) {
    return {
      valid: false,
      error: 'Password must be at most 128 characters long.',
    };
  }
  if (password.length < PASSWORD_MIN_LENGTH) {
    return {
      valid: false,
      error: 'Password must be at least 8 characters long.',
    };
  }
  if (!/[A-Z]/.test(password)) {
    return {
      valid: false,
      error: 'Password must include at least one uppercase English letter (A–Z).',
    };
  }
  if (!/[a-z]/.test(password)) {
    return {
      valid: false,
      error: 'Password must include at least one lowercase English letter (a–z).',
    };
  }
  if (!/[0-9]/.test(password)) {
    return {
      valid: false,
      error: 'Password must include at least one number (0–9).',
    };
  }
  return { valid: true };
}

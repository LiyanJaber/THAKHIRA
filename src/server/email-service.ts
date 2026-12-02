export type EmailLanguage = 'en' | 'ar';

export interface EmailSendResult {
  ok: boolean;
  messageId?: string;
  error?: string;
  errorCode?: 'NOT_CONFIGURED' | 'DELIVERY_FAILED';
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getResendConfigStatus(): {
  configured: boolean;
  missing: string[];
} {
  const missing: string[] = [];
  if (!process.env.RESEND_API_KEY || !process.env.RESEND_API_KEY.trim()) {
    missing.push('RESEND_API_KEY');
  }
  if (!process.env.EMAIL_FROM || !process.env.EMAIL_FROM.trim()) {
    missing.push('EMAIL_FROM');
  }
  return {
    configured: missing.length === 0,
    missing,
  };
}

function formatFromHeader(rawFrom: string): string {
  const trimmed = rawFrom.trim();
  if (trimmed.includes('<') && trimmed.includes('>')) {
    return trimmed;
  }
  return `THAKHIRA <${trimmed}>`;
}

async function sendViaResend(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<EmailSendResult> {
  const status = getResendConfigStatus();
  if (!status.configured) {
    return {
      ok: false,
      errorCode: 'NOT_CONFIGURED',
      error: `Email delivery is not configured on the server (missing: ${status.missing.join(', ')}).`,
    };
  }

  const apiKey = process.env.RESEND_API_KEY!.trim();
  const fromHeader = formatFromHeader(process.env.EMAIL_FROM!);

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromHeader,
        to: [params.to],
        subject: params.subject,
        html: params.html,
        text: params.text,
      }),
    });

    const data = (await response.json().catch(() => ({}))) as {
      id?: string;
      message?: string;
      name?: string;
    };

    if (!response.ok || !data.id) {
      return {
        ok: false,
        errorCode: 'DELIVERY_FAILED',
        error:
          data.message ||
          `Email delivery failed with status ${response.status}. Please verify your Resend domain and EMAIL_FROM configuration.`,
      };
    }

    return {
      ok: true,
      messageId: data.id,
    };
  } catch (err) {
    console.error('Resend API network error:', err);
    return {
      ok: false,
      errorCode: 'DELIVERY_FAILED',
      error: 'Could not reach the email delivery service. Please try again shortly.',
    };
  }
}

function wrapEmailLayout(params: {
  lang: EmailLanguage;
  title: string;
  greeting: string;
  bodyHtml: string;
  footerNote: string;
}): string {
  const isAr = params.lang === 'ar';
  const dir = isAr ? 'rtl' : 'ltr';
  const align = isAr ? 'right' : 'left';

  return `<!doctype html>
<html lang="${isAr ? 'ar' : 'en'}" dir="${dir}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(params.title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F4F6FA;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#172033;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#FFFFFF;border:1px solid #DFE4EC;border-radius:14px;overflow:hidden;">
          <tr>
            <td style="background-color:#172B4D;padding:22px 28px;text-align:${align};">
              <span style="font-size:18px;font-weight:700;letter-spacing:0.12em;color:#FFFFFF;">THAKHIRA</span>
              <span style="font-size:15px;font-weight:600;color:#67E8F9;margin-${isAr ? 'right' : 'left'}:10px;">ذخيرة</span>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;text-align:${align};direction:${dir};">
              <h1 style="margin:0 0 12px 0;font-size:20px;line-height:1.35;color:#0F1B33;">${escapeHtml(params.title)}</h1>
              <p style="margin:0 0 16px 0;font-size:14px;line-height:1.6;color:#334155;">${escapeHtml(params.greeting)}</p>
              ${params.bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:16px 28px;background-color:#F8FAFC;border-top:1px solid #E2E8F0;text-align:${align};direction:${dir};">
              <p style="margin:0;font-size:12px;line-height:1.5;color:#64748B;">${escapeHtml(params.footerNote)}</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function sendVerificationEmail(params: {
  to: string;
  fullName: string;
  verifyUrl: string;
  code: string;
  language: EmailLanguage;
}): Promise<EmailSendResult> {
  const isAr = params.language === 'ar';
  const safeName = params.fullName.trim() || (isAr ? 'بك' : 'there');
  const safeUrl = escapeHtml(params.verifyUrl);
  const safeCode = escapeHtml(params.code);

  const subject = isAr
    ? 'تأكيد بريدك الإلكتروني في ذخيرة (THAKHIRA)'
    : 'Verify your THAKHIRA (ذخيرة) email address';

  const title = isAr ? 'تأكيد البريد الإلكتروني' : 'Verify your email address';
  const greeting = isAr
    ? `مرحباً ${safeName}، شكراً لتسجيلك في ذخيرة (THAKHIRA). لتفعيل حسابك والوصول إلى مساحتك المالية، يرجى تأكيد بريدك الإلكتروني.`
    : `Hello ${safeName}, thank you for creating a THAKHIRA (ذخيرة) account. Please verify your email address to activate access to your workspace.`;

  const bodyHtml = isAr
    ? `
      <div style="margin:20px 0;">
        <a href="${safeUrl}" style="display:inline-block;padding:12px 22px;background-color:#2563EB;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:600;border-radius:8px;">تأكيد البريد الإلكتروني</a>
      </div>
      <p style="margin:16px 0 8px 0;font-size:13px;color:#475569;">أو أدخل رمز التحقق التالي داخل صفحة التسجيل:</p>
      <div style="display:inline-block;padding:10px 18px;background-color:#F1F5F9;border:1px solid #CBD5E1;border-radius:8px;font-family:monospace;font-size:22px;font-weight:700;letter-spacing:0.2em;color:#0F1B33;direction:ltr;">${safeCode}</div>
      <p style="margin:16px 0 0 0;font-size:12px;color:#64748B;">ينتهي صلاحية هذا الرابط والرمز خلال 30 دقيقة. إذا لم تقم بإنشاء هذا الحساب، يمكنك تجاهل هذه الرسالة بأمان.</p>
    `
    : `
      <div style="margin:20px 0;">
        <a href="${safeUrl}" style="display:inline-block;padding:12px 22px;background-color:#2563EB;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:600;border-radius:8px;">Verify Email Address</a>
      </div>
      <p style="margin:16px 0 8px 0;font-size:13px;color:#475569;">Or enter this 6-digit verification code in THAKHIRA:</p>
      <div style="display:inline-block;padding:10px 18px;background-color:#F1F5F9;border:1px solid #CBD5E1;border-radius:8px;font-family:monospace;font-size:22px;font-weight:700;letter-spacing:0.2em;color:#0F1B33;">${safeCode}</div>
      <p style="margin:16px 0 0 0;font-size:12px;color:#64748B;">This link and code expire in 30 minutes. If you did not create a THAKHIRA account, you can safely ignore this message.</p>
    `;

  const footerNote = isAr
    ? 'ذخيرة (THAKHIRA) — التخطيط المالي الذكي وإدارة الأموال الشخصية.'
    : 'THAKHIRA (ذخيرة) — Personal digital banking & smart money management.';

  const html = wrapEmailLayout({
    lang: params.language,
    title,
    greeting,
    bodyHtml,
    footerNote,
  });

  const text = isAr
    ? `${title}\n\n${greeting}\n\nرمز التحقق: ${params.code}\nرابط التحقق (صالح لمدة 30 دقيقة): ${params.verifyUrl}`
    : `${title}\n\n${greeting}\n\nVerification code: ${params.code}\nVerification link (expires in 30 minutes): ${params.verifyUrl}`;

  return sendViaResend({ to: params.to, subject, html, text });
}

export async function sendPasswordResetEmail(params: {
  to: string;
  fullName: string;
  resetUrl: string;
  code: string;
  language: EmailLanguage;
}): Promise<EmailSendResult> {
  const isAr = params.language === 'ar';
  const safeName = params.fullName.trim() || (isAr ? 'بك' : 'there');
  const safeUrl = escapeHtml(params.resetUrl);
  const safeCode = escapeHtml(params.code);

  const subject = isAr
    ? 'إعادة تعيين كلمة المرور في ذخيرة (THAKHIRA)'
    : 'Reset your THAKHIRA (ذخيرة) password';

  const title = isAr ? 'طلب استعادة كلمة المرور' : 'Reset your password';
  const greeting = isAr
    ? `مرحباً ${safeName}، تلقينا طلباً لإعادة تعيين كلمة المرور لحسابك في ذخيرة (THAKHIRA).`
    : `Hello ${safeName}, we received a request to reset the password for your THAKHIRA (ذخيرة) account.`;

  const bodyHtml = isAr
    ? `
      <div style="margin:20px 0;">
        <a href="${safeUrl}" style="display:inline-block;padding:12px 22px;background-color:#2563EB;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:600;border-radius:8px;">إعادة تعيين كلمة المرور</a>
      </div>
      <p style="margin:16px 0 8px 0;font-size:13px;color:#475569;">أو أدخل رمز الاستعادة التالي في شاشة استعادة كلمة المرور:</p>
      <div style="display:inline-block;padding:10px 18px;background-color:#F1F5F9;border:1px solid #CBD5E1;border-radius:8px;font-family:monospace;font-size:22px;font-weight:700;letter-spacing:0.2em;color:#0F1B33;direction:ltr;">${safeCode}</div>
      <p style="margin:16px 0 0 0;font-size:12px;color:#64748B;">ينتهي صلاحية هذا الرابط والرمز خلال 20 دقيقة. إذا لم تطلب تغيير كلمة المرور، تجاهل هذه الرسالة ولن يتغير حسابك.</p>
    `
    : `
      <div style="margin:20px 0;">
        <a href="${safeUrl}" style="display:inline-block;padding:12px 22px;background-color:#2563EB;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:600;border-radius:8px;">Reset Password</a>
      </div>
      <p style="margin:16px 0 8px 0;font-size:13px;color:#475569;">Or enter this 6-digit recovery code on the password reset screen:</p>
      <div style="display:inline-block;padding:10px 18px;background-color:#F1F5F9;border:1px solid #CBD5E1;border-radius:8px;font-family:monospace;font-size:22px;font-weight:700;letter-spacing:0.2em;color:#0F1B33;">${safeCode}</div>
      <p style="margin:16px 0 0 0;font-size:12px;color:#64748B;">This link and code expire in 20 minutes. If you did not request a password reset, you can safely ignore this email and your password will stay unchanged.</p>
    `;

  const footerNote = isAr
    ? 'ذخيرة (THAKHIRA) — تنبيه أمني للحساب.'
    : 'THAKHIRA (ذخيرة) — Account security notification.';

  const html = wrapEmailLayout({
    lang: params.language,
    title,
    greeting,
    bodyHtml,
    footerNote,
  });

  const text = isAr
    ? `${title}\n\n${greeting}\n\nرمز الاستعادة: ${params.code}\nرابط إعادة التعيين (صالح لمدة 20 دقيقة): ${params.resetUrl}`
    : `${title}\n\n${greeting}\n\nRecovery code: ${params.code}\nReset link (expires in 20 minutes): ${params.resetUrl}`;

  return sendViaResend({ to: params.to, subject, html, text });
}

export async function sendPasswordResetConfirmationEmail(params: {
  to: string;
  fullName: string;
  language: EmailLanguage;
}): Promise<EmailSendResult> {
  const isAr = params.language === 'ar';
  const safeName = params.fullName.trim() || (isAr ? 'بك' : 'there');
  const timestamp = new Date().toUTCString();

  const subject = isAr
    ? 'تم تغيير كلمة المرور لحسابك في ذخيرة (THAKHIRA)'
    : 'Your THAKHIRA (ذخيرة) password was reset';

  const title = isAr ? 'تأكيد إعادة تعيين كلمة المرور' : 'Password reset confirmation';
  const greeting = isAr
    ? `مرحباً ${safeName}، تم تحديث كلمة المرور الخاصة بحسابك في ذخيرة (THAKHIRA) بنجاح.`
    : `Hello ${safeName}, the password for your THAKHIRA (ذخيرة) account has been successfully reset.`;

  const bodyHtml = isAr
    ? `
      <div style="margin:16px 0;padding:14px 16px;background-color:#ECFDF5;border:1px solid #A7F3D0;border-radius:8px;font-size:13px;color:#065F46;">
        تم إتمام التغيير بتاريخ: <span style="direction:ltr;display:inline-block;">${escapeHtml(timestamp)}</span>
      </div>
      <p style="margin:12px 0 0 0;font-size:13px;line-height:1.6;color:#475569;">إذا كنت أنت من قام بهذا التغيير، فلا يلزمك اتخاذ أي إجراء إضافي. أما إذا لم تقم بذلك، فيرجى تأمين حسابك وتحديث كلمة المرور فوراً.</p>
    `
    : `
      <div style="margin:16px 0;padding:14px 16px;background-color:#ECFDF5;border:1px solid #A7F3D0;border-radius:8px;font-size:13px;color:#065F46;">
        Completed at: ${escapeHtml(timestamp)}
      </div>
      <p style="margin:12px 0 0 0;font-size:13px;line-height:1.6;color:#475569;">If you made this change, no further action is needed. If you did not reset your password, please secure your account immediately.</p>
    `;

  const footerNote = isAr
    ? 'ذخيرة (THAKHIRA) — إشعار أمان الحساب.'
    : 'THAKHIRA (ذخيرة) — Account security notification.';

  const html = wrapEmailLayout({
    lang: params.language,
    title,
    greeting,
    bodyHtml,
    footerNote,
  });

  const text = isAr
    ? `${title}\n\n${greeting}\n\nوقت التغيير: ${timestamp}\nإذا لم تقم بهذا التغيير، يرجى تأمين حسابك فوراً.`
    : `${title}\n\n${greeting}\n\nCompleted at: ${timestamp}\nIf you did not make this change, please secure your account immediately.`;

  return sendViaResend({ to: params.to, subject, html, text });
}

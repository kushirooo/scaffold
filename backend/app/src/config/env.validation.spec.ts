import { validateEnvironment } from './env.validation.js';

const PRODUCTION_SECRET = 'a-production-jwt-secret-that-is-long-enough';
const PRODUCTION_DATABASE_URL =
  'postgresql://postgres:postgres@db.internal:5432/raf_pms';

function productionEnv(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    NODE_ENV: 'production',
    CORS_ORIGIN: 'https://mars.rafconsult.example',
    DATABASE_URL: PRODUCTION_DATABASE_URL,
    JWT_SECRET: PRODUCTION_SECRET,
    COOKIE_SECURE: 'true',
    COOKIE_SAMESITE: 'none',
    FRONTEND_URL: 'https://mars.rafconsult.example',
    EMAIL_TRANSPORT: 'resend',
    RESEND_API_KEY: 're_test_key',
    MAIL_FROM: 'RAF CONSULT MARS <no-reply@rafconsult.example>',
    ADMIN_ALERT_EMAIL: 'admin@rafconsult.example',
    ...overrides,
  };
}

/** `productionEnv` tuned for the Gmail API transport (ADR 0005). */
function gmailProductionEnv(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return productionEnv({
    EMAIL_TRANSPORT: 'gmail-api',
    RESEND_API_KEY: undefined,
    MAIL_FROM: 'RAF Consult PMS <rafconsultpms@gmail.com>',
    GMAIL_CLIENT_ID: 'client-id.apps.googleusercontent.com',
    GMAIL_CLIENT_SECRET: 'client-secret',
    GMAIL_REFRESH_TOKEN: 'refresh-token',
    GMAIL_SENDER: 'rafconsultpms@gmail.com',
    ...overrides,
  });
}

describe('validateEnvironment', () => {
  it('applies development defaults including lax, non-secure cookies', () => {
    const env = validateEnvironment({});

    expect(env.CORS_ORIGINS).toEqual(['http://localhost:3000']);
    expect(env.COOKIE_SECURE).toBe(false);
    expect(env.COOKIE_SAMESITE).toBe('lax');
    expect(env.FRONTEND_URL).toBe('http://localhost:3000');
    expect(env.JWT_TTL_SECONDS).toBe(43_200);
    expect(env.SESSION_IDLE_MINUTES).toBe(30);
    expect(env.REMEMBER_ME_DAYS).toBe(7);
  });

  it('validates the configurable idle timeout and Remember Me lifetime', () => {
    const env = validateEnvironment({ SESSION_IDLE_MINUTES: '10', REMEMBER_ME_DAYS: '30' });
    expect(env.SESSION_IDLE_MINUTES).toBe(10);
    expect(env.REMEMBER_ME_DAYS).toBe(30);
    expect(() => validateEnvironment({ SESSION_IDLE_MINUTES: '9' })).toThrow('SESSION_IDLE_MINUTES');
    expect(() => validateEnvironment({ SESSION_IDLE_MINUTES: '1441' })).toThrow('SESSION_IDLE_MINUTES');
    expect(() => validateEnvironment({ REMEMBER_ME_DAYS: '0' })).toThrow('REMEMBER_ME_DAYS');
    expect(() => validateEnvironment({ REMEMBER_ME_DAYS: '30.5' })).toThrow('REMEMBER_ME_DAYS');
  });

  it('accepts a valid production environment', () => {
    const env = validateEnvironment(productionEnv());

    expect(env.COOKIE_SECURE).toBe(true);
    expect(env.COOKIE_SAMESITE).toBe('none');
    expect(env.CORS_ORIGINS).toEqual(['https://mars.rafconsult.example']);
  });

  it('accepts an explicit comma-separated origin list', () => {
    const env = validateEnvironment({
      CORS_ORIGIN: 'http://localhost:3000, https://mars.rafconsult.example',
    });

    expect(env.CORS_ORIGINS).toEqual([
      'http://localhost:3000',
      'https://mars.rafconsult.example',
    ]);
  });

  it('rejects a wildcard CORS origin', () => {
    expect(() => validateEnvironment({ CORS_ORIGIN: '*' })).toThrow(
      'must not contain a wildcard',
    );
  });

  it('rejects a non-HTTPS, non-localhost CORS origin', () => {
    expect(() =>
      validateEnvironment({ CORS_ORIGIN: 'http://mars.example.com' }),
    ).toThrow('must use HTTPS unless it is localhost');
  });

  it('rejects a CORS origin with a path instead of a bare origin', () => {
    expect(() =>
      validateEnvironment({
        CORS_ORIGIN: 'https://mars.example.com/dashboard',
      }),
    ).toThrow('must be an origin');
  });

  it('rejects SameSite=None without a secure cookie', () => {
    expect(() =>
      validateEnvironment({
        COOKIE_SECURE: 'false',
        COOKIE_SAMESITE: 'none',
      }),
    ).toThrow('COOKIE_SAMESITE=none requires COOKIE_SECURE=true');
  });

  it('rejects an insecure cookie in production', () => {
    expect(() =>
      validateEnvironment(productionEnv({ COOKIE_SECURE: 'false' })),
    ).toThrow('COOKIE_SECURE must be true in production');
  });

  it('rejects an unknown SameSite value', () => {
    expect(() => validateEnvironment({ COOKIE_SAMESITE: 'sometimes' })).toThrow(
      'COOKIE_SAMESITE must be one of',
    );
  });

  it('requires a JWT secret of at least 32 characters', () => {
    expect(() => validateEnvironment({ JWT_SECRET: 'too-short' })).toThrow(
      'JWT_SECRET must be at least 32 characters long',
    );
  });

  it('requires production-only values', () => {
    expect(() => validateEnvironment({ NODE_ENV: 'production' })).toThrow(
      'CORS_ORIGIN is required in production',
    );

    expect(() =>
      validateEnvironment(productionEnv({ FRONTEND_URL: '' })),
    ).toThrow('FRONTEND_URL is required in production');
  });

  it('rejects a non-HTTPS production frontend URL', () => {
    expect(() =>
      validateEnvironment(
        productionEnv({ FRONTEND_URL: 'http://mars.rafconsult.example' }),
      ),
    ).toThrow('FRONTEND_URL must use HTTPS outside development');
  });

  it('defaults email delivery to the memory transport outside production', () => {
    const env = validateEnvironment({});

    expect(env.EMAIL_TRANSPORT).toBe('memory');
    expect(env.MAIL_FROM).toContain('no-reply@rafconsult.test');
    expect(env.ADMIN_ALERT_EMAILS).toEqual(['admin@rafconsult.test']);
    expect(env.INVITE_TTL_SECONDS).toBe(86_400);
    expect(env.RESET_TTL_SECONDS).toBe(900);
    expect(env.SMTP_HOST).toBeUndefined();
    expect(env.SMTP_PORT).toBeUndefined();
    expect(env.RESEND_API_KEY).toBeUndefined();
    expect(env.GMAIL_SENDER).toBeUndefined();
    expect(env.GMAIL_FROM_NAME).toBeUndefined();
  });

  it('requires an explicit email transport in production', () => {
    expect(() =>
      validateEnvironment(productionEnv({ EMAIL_TRANSPORT: undefined })),
    ).toThrow('EMAIL_TRANSPORT is required in production');
  });

  it('rejects the memory transport in production', () => {
    expect(() =>
      validateEnvironment(productionEnv({ EMAIL_TRANSPORT: 'memory' })),
    ).toThrow('EMAIL_TRANSPORT=memory is not allowed in production');
  });

  it('requires resend credentials when resend is selected', () => {
    expect(() =>
      validateEnvironment(productionEnv({ RESEND_API_KEY: '' })),
    ).toThrow('RESEND_API_KEY is required when EMAIL_TRANSPORT=resend');
  });

  it('accepts gmail-api with OAuth credentials in production', () => {
    const env = validateEnvironment(
      gmailProductionEnv({
        GMAIL_CLIENT_ID: 'client-id.apps.googleusercontent.com',
        GMAIL_CLIENT_SECRET: 'client-secret',
        GMAIL_REFRESH_TOKEN: 'refresh-token',
        GMAIL_SENDER: 'rafconsultpms@gmail.com',
        GMAIL_FROM_NAME: 'RAF Consult PMS',
      }),
    );

    expect(env.EMAIL_TRANSPORT).toBe('gmail-api');
    expect(env.GMAIL_CLIENT_ID).toBe('client-id.apps.googleusercontent.com');
    expect(env.GMAIL_CLIENT_SECRET).toBe('client-secret');
    expect(env.GMAIL_REFRESH_TOKEN).toBe('refresh-token');
    expect(env.GMAIL_SENDER).toBe('rafconsultpms@gmail.com');
    expect(env.GMAIL_FROM_NAME).toBe('RAF Consult PMS');
  });

  it('derives the Gmail display name from MAIL_FROM when GMAIL_FROM_NAME is absent', () => {
    const env = validateEnvironment(
      gmailProductionEnv({ GMAIL_FROM_NAME: undefined }),
    );

    expect(env.GMAIL_FROM_NAME).toBe('RAF Consult PMS');
  });

  it('requires every gmail-api credential', () => {
    const configured = gmailProductionEnv({});
    for (const key of [
      'GMAIL_CLIENT_ID',
      'GMAIL_CLIENT_SECRET',
      'GMAIL_REFRESH_TOKEN',
      'GMAIL_SENDER',
    ] as const) {
      expect(() =>
        validateEnvironment({ ...configured, [key]: '' }),
      ).toThrow(`${key} is required when EMAIL_TRANSPORT=gmail-api`);
    }
  });

  it('requires MAIL_FROM to use the authorised Gmail sender address', () => {
    expect(() =>
      validateEnvironment(
        gmailProductionEnv({ MAIL_FROM: 'RAF CONSULT MARS <no-reply@rafconsult.test>' }),
      ),
    ).toThrow(
      'MAIL_FROM address must match GMAIL_SENDER when EMAIL_TRANSPORT=gmail-api',
    );
  });

  it('rejects a GMAIL_SENDER containing line breaks', () => {
    expect(() =>
      validateEnvironment(
        gmailProductionEnv({ GMAIL_SENDER: 'rafconsultpms@gmail.com\r\nBcc: evil@example.com' }),
      ),
    ).toThrow('GMAIL_SENDER must not contain line breaks');
  });

  it('rejects a GMAIL_SENDER that is not an email address', () => {
    expect(() =>
      validateEnvironment(gmailProductionEnv({ GMAIL_SENDER: 'not-an-address' })),
    ).toThrow('GMAIL_SENDER must be an email address');
  });

  it('requires smtp credentials when smtp is selected', () => {
    expect(() => validateEnvironment({ EMAIL_TRANSPORT: 'smtp' })).toThrow(
      'SMTP_HOST is required when EMAIL_TRANSPORT=smtp',
    );

    expect(() =>
      validateEnvironment({
        EMAIL_TRANSPORT: 'smtp',
        SMTP_HOST: 'sandbox.smtp.mailtrap.io',
        SMTP_USER: 'mailtrap-user',
      }),
    ).toThrow('SMTP_PASS is required when EMAIL_TRANSPORT=smtp');
  });

  it('accepts smtp with credentials and defaults the port to 587', () => {
    const env = validateEnvironment({
      EMAIL_TRANSPORT: 'smtp',
      SMTP_HOST: 'sandbox.smtp.mailtrap.io',
      SMTP_USER: 'mailtrap-user',
      SMTP_PASS: 'mailtrap-pass',
    });

    expect(env.EMAIL_TRANSPORT).toBe('smtp');
    expect(env.SMTP_PORT).toBe(587);
  });

  it('rejects an unknown email transport', () => {
    expect(() =>
      validateEnvironment({ EMAIL_TRANSPORT: 'carrier-pigeon' }),
    ).toThrow('EMAIL_TRANSPORT must be one of');
  });

  it('rejects a non-positive invite TTL', () => {
    expect(() => validateEnvironment({ INVITE_TTL_SECONDS: '0' })).toThrow(
      'INVITE_TTL_SECONDS must be a positive integer',
    );
  });

  it('parses a configured reset TTL and defaults it to 900 seconds', () => {
    expect(validateEnvironment({ RESET_TTL_SECONDS: '60' }).RESET_TTL_SECONDS).toBe(
      60,
    );
    expect(validateEnvironment({}).RESET_TTL_SECONDS).toBe(900);
  });

  it('rejects a non-positive or non-integer reset TTL', () => {
    for (const value of ['0', '-900', '900.5', 'not-a-number']) {
      expect(() => validateEnvironment({ RESET_TTL_SECONDS: value })).toThrow(
        'RESET_TTL_SECONDS must be a positive integer',
      );
    }
  });

  it('defaults APP_TIMEZONE to Asia/Kuala_Lumpur and accepts another IANA zone', () => {
    expect(validateEnvironment({}).APP_TIMEZONE).toBe('Asia/Kuala_Lumpur');
    expect(
      validateEnvironment({ APP_TIMEZONE: 'Europe/London' }).APP_TIMEZONE,
    ).toBe('Europe/London');
  });

  it('rejects an unknown APP_TIMEZONE', () => {
    expect(() => validateEnvironment({ APP_TIMEZONE: 'Mars/Olympus_Mons' })).toThrow(
      'APP_TIMEZONE',
    );
  });

  it('parses a comma-separated admin alert list', () => {
    const env = validateEnvironment({
      ADMIN_ALERT_EMAIL: 'ops@rafconsult.test, admin@rafconsult.test',
    });

    expect(env.ADMIN_ALERT_EMAILS).toEqual([
      'ops@rafconsult.test',
      'admin@rafconsult.test',
    ]);
    expect(env.ADMIN_ALERT_EMAIL).toBe(
      'ops@rafconsult.test,admin@rafconsult.test',
    );
  });

  describe('DeepSeek and AI settings (Sprint 3 §5.1)', () => {
    it('defaults every AI setting, with the key blank (AI off)', () => {
      const env = validateEnvironment({});

      expect(env.DEEPSEEK_API_KEY).toBe('');
      expect(env.DEEPSEEK_BASE_URL).toBe('https://api.deepseek.com');
      expect(env.DEEPSEEK_MODEL).toBe('deepseek-flash');
      expect(env.DEEPSEEK_ANALYSIS_MODEL).toBe('deepseek-flash');
      expect(env.DEEPSEEK_SAFETY_CHECK).toBe('low');
      expect(env.AI_DAILY_TOKEN_LIMIT).toBe(1_000_000);
      expect(env.AI_JOBS_ENABLED).toBe(true);
    });

    it('accepts a blank or missing key in production', () => {
      expect(validateEnvironment(productionEnv()).DEEPSEEK_API_KEY).toBe('');
      expect(
        validateEnvironment(productionEnv({ DEEPSEEK_API_KEY: '' }))
          .DEEPSEEK_API_KEY,
      ).toBe('');
      expect(
        validateEnvironment(productionEnv({ DEEPSEEK_API_KEY: '   ' }))
          .DEEPSEEK_API_KEY,
      ).toBe('');
    });

    it('trims the key', () => {
      expect(
        validateEnvironment({ DEEPSEEK_API_KEY: '  sk-test-value \n' })
          .DEEPSEEK_API_KEY,
      ).toBe('sk-test-value');
    });

    it('accepts an https origin and rejects http, paths and junk', () => {
      expect(
        validateEnvironment({ DEEPSEEK_BASE_URL: 'https://proxy.example:8443' })
          .DEEPSEEK_BASE_URL,
      ).toBe('https://proxy.example:8443');

      for (const value of [
        'http://api.deepseek.com',
        'https://api.deepseek.com/v1',
        'https://api.deepseek.com/',
        'api.deepseek.com',
      ]) {
        expect(() => validateEnvironment({ DEEPSEEK_BASE_URL: value })).toThrow(
          'DEEPSEEK_BASE_URL',
        );
      }
    });

    it('accepts only the two known models for each model setting', () => {
      const env = validateEnvironment({
        DEEPSEEK_MODEL: 'deepseek-v4-pro',
        DEEPSEEK_ANALYSIS_MODEL: 'deepseek-v4-pro',
      });
      expect(env.DEEPSEEK_MODEL).toBe('deepseek-v4-pro');
      expect(env.DEEPSEEK_ANALYSIS_MODEL).toBe('deepseek-v4-pro');

      expect(() => validateEnvironment({ DEEPSEEK_MODEL: 'gpt-5' })).toThrow(
        'DEEPSEEK_MODEL',
      );
      expect(() =>
        validateEnvironment({ DEEPSEEK_ANALYSIS_MODEL: 'deepseek-chat' }),
      ).toThrow('DEEPSEEK_ANALYSIS_MODEL');
    });

    it('accepts safety level low or high only', () => {
      expect(
        validateEnvironment({ DEEPSEEK_SAFETY_CHECK: 'high' })
          .DEEPSEEK_SAFETY_CHECK,
      ).toBe('high');
      expect(() =>
        validateEnvironment({ DEEPSEEK_SAFETY_CHECK: 'medium' }),
      ).toThrow('DEEPSEEK_SAFETY_CHECK');
    });

    it('requires a positive integer daily token limit', () => {
      expect(
        validateEnvironment({ AI_DAILY_TOKEN_LIMIT: '250000' })
          .AI_DAILY_TOKEN_LIMIT,
      ).toBe(250_000);

      for (const value of ['0', '-5', '1.5', 'many']) {
        expect(() =>
          validateEnvironment({ AI_DAILY_TOKEN_LIMIT: value }),
        ).toThrow('AI_DAILY_TOKEN_LIMIT');
      }
    });

    it('parses AI_JOBS_ENABLED as a boolean', () => {
      expect(
        validateEnvironment({ AI_JOBS_ENABLED: 'false' }).AI_JOBS_ENABLED,
      ).toBe(false);
      expect(
        validateEnvironment({ AI_JOBS_ENABLED: 'true' }).AI_JOBS_ENABLED,
      ).toBe(true);
      expect(() => validateEnvironment({ AI_JOBS_ENABLED: 'maybe' })).toThrow(
        'AI_JOBS_ENABLED',
      );
    });
  });
});

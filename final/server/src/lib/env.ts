import { existsSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

// Load ../.env (repo root) or ./.env when present. Node 22 has process.loadEnvFile, so no dotenv dependency.
for (const candidate of [path.resolve(process.cwd(), '../.env'), path.resolve(process.cwd(), '.env')]) {
  if (existsSync(candidate)) {
    process.loadEnvFile(candidate);
    break;
  }
}

const emptyToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const optionalString = z.preprocess(emptyToUndefined, z.string().optional());

const envSchema = z.object({
  NODE_ENV: z.string().default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  // Secret used to sign staff and dining JWTs. Must be set outside tests (see .env.example).
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  JWT_EXPIRATION_MS: z.coerce.number().int().positive().default(86_400_000),
  // Public URL of the client, used to build table QR links.
  APP_FRONTEND_URL: z.string().default('http://localhost:5173'),
  UPLOAD_DIR: z.string().default('uploads/menu'),
  // Master key a manager can use instead of an OTP to reset their PIN. Optional: disabled when empty.
  MASTER_RECOVERY_KEY: optionalString,
  // Google Gemini (AI chat). When empty the chatbot answers with the built-in rule-based fallback.
  GEMINI_API_KEY: optionalString,
  GEMINI_API_MODEL: z.string().default('gemini-flash-lite-latest'),
  // PayOS (VietQR). When the keys are empty the server generates a local VietQR payload (demo mode).
  PAYOS_CLIENT_ID: optionalString,
  PAYOS_API_KEY: optionalString,
  PAYOS_CHECKSUM_KEY: optionalString,
  PAYOS_API_URL: z.string().default('https://api-merchant.payos.vn/v2/payment-requests'),
  PAYOS_ACCOUNT_NUMBER: z.string().default('0000000000'),
  PAYOS_ACCOUNT_NAME: z.string().default('ROMS DEMO'),
  PAYOS_BANK_NAME: z.string().default('MBBank'),
  PAYOS_BANK_BIN: z.string().default('970422'),
  // SMTP for the manager PIN-reset OTP. When empty, the OTP is written to the server log instead.
  MAIL_HOST: optionalString,
  MAIL_PORT: z.coerce.number().int().positive().default(587),
  MAIL_USERNAME: optionalString,
  MAIL_PASSWORD: optionalString,
  MAIL_FROM: optionalString,
});

function loadEnv() {
  const result = envSchema.safeParse(process.env);
  if (result.success) return result.data;
  // Fail loudly with a short, readable message instead of a long zod stack (never print the values).
  const problems = result.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
  console.error(
    `\n[ROMS] Cấu hình .env chưa đúng, server không khởi động được:\n${problems}\n` +
      `  -> Trong thư mục final/: copy .env.example .env (Windows) hoặc cp .env.example .env, rồi điền JWT_SECRET (ít nhất 16 ký tự).\n`,
  );
  process.exit(1);
}

export const env = loadEnv();
export type Env = typeof env;

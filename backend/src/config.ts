import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  PORT: z.coerce.number().int().positive().default(3000),
  ORDER_PAYMENT_TTL_SECONDS: z.coerce.number().int().positive().default(600),
  EMAIL_FAILURE_RATE: z.coerce.number().min(0).max(1).default(0),
  REFUND_FAILURE_RATE: z.coerce.number().min(0).max(1).default(0),
  /** Base delay of the exponential back-off used for e-mail retries. */
  EMAIL_RETRY_DELAY_SECONDS: z.coerce.number().int().positive().default(5),
  EMAIL_RETRY_LIMIT: z.coerce.number().int().min(0).default(4),
  /** How often the worker reconciles state (expired orders, lost jobs). */
  SWEEP_CRON: z.string().default('* * * * *'),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return schema.parse(env);
}

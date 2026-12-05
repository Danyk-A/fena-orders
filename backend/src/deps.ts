import type { PrismaClient } from '@prisma/client';
import type { Config } from './config.js';
import type { EmailProvider, RefundProvider } from './notifications/providers.js';
import type { JobQueue } from './queue/queue.js';

export interface Logger {
  info(obj: object, msg?: string): void;
  warn(obj: object, msg?: string): void;
  error(obj: object, msg?: string): void;
}

/** Explicit dependencies instead of module singletons: makes the code testable and the wiring obvious. */
export interface Deps {
  prisma: PrismaClient;
  queue: JobQueue;
  config: Config;
  logger: Logger;
  /** Injectable clock so expiry logic can be tested without waiting 10 minutes. */
  now: () => Date;
}

export interface WorkerDeps extends Deps {
  emailProvider: EmailProvider;
  refundProvider: RefundProvider;
}

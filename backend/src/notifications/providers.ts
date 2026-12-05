/**
 * Simulated third-party providers. In production these would be e.g. AWS SES / Postmark and a
 * payment service provider (Stripe, Adyen). The simulations fail randomly at a configurable rate
 * so the retry and dead-letter paths can be demonstrated.
 */
import type { Logger } from '../deps.js';

export interface EmailMessage {
  /** Passed to the provider as an idempotency key, so a retried send is not delivered twice. */
  idempotencyKey: string;
  to: string;
  subject: string;
  body: string;
}

export interface EmailProvider {
  send(message: EmailMessage): Promise<void>;
}

export interface RefundProvider {
  refund(input: { orderId: string; amountMinor: number; currency: string }): Promise<void>;
}

const EMAIL_LATENCY_MS = 50;
const REFUND_LATENCY_MS = 300;

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class SimulatedEmailProvider implements EmailProvider {
  constructor(
    private readonly failureRate: number,
    private readonly logger: Logger,
    private readonly random: () => number = Math.random,
  ) {}

  async send(message: EmailMessage): Promise<void> {
    await delay(EMAIL_LATENCY_MS);
    if (this.random() < this.failureRate) {
      throw new Error('421 Service temporarily unavailable (simulated e-mail provider failure)');
    }
    this.logger.info({ to: message.to, subject: message.subject }, 'e-mail delivered (simulated)');
  }
}

export class SimulatedRefundProvider implements RefundProvider {
  constructor(
    private readonly failureRate: number,
    private readonly random: () => number = Math.random,
  ) {}

  async refund(): Promise<void> {
    await delay(REFUND_LATENCY_MS);
    if (this.random() < this.failureRate) {
      throw new Error('Payment provider timeout (simulated refund failure)');
    }
  }
}

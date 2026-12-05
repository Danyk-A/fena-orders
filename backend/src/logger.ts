import { pino } from 'pino';

/** Structured JSON logs (one line per event), ready for a log aggregator in production. */
export function createLogger(service: 'api' | 'worker') {
  return pino({ base: { service }, level: process.env.LOG_LEVEL ?? 'info' });
}

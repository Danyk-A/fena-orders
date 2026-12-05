import type { Logger } from './deps.js';

/** Graceful shutdown on SIGINT/SIGTERM (Ctrl+C locally, container stop in production). */
export function onShutdown(logger: Logger, cleanup: () => Promise<void>) {
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, async () => {
      logger.info({ signal }, 'shutting down');
      try {
        await cleanup();
        process.exit(0);
      } catch (err) {
        logger.error({ err }, 'error during shutdown');
        process.exit(1);
      }
    });
  }
}

import cors from '@fastify/cors';
import Fastify, { type FastifyBaseLogger } from 'fastify';
import type { Deps } from '../deps.js';
import { errorHandler } from './error-handler.js';
import { catalogRoutes } from './routes/catalog.js';
import { notificationRoutes } from './routes/notifications.js';
import { orderRoutes } from './routes/orders.js';

export function buildApp(deps: Deps, opts: { logger?: FastifyBaseLogger } = {}) {
  const app = Fastify({
    ...(opts.logger ? { loggerInstance: opts.logger } : { logger: false }),
    // Request ids let one request be followed across API and worker logs.
    genReqId: (req) => (req.headers['x-request-id'] as string | undefined) ?? crypto.randomUUID(),
  });

  void app.register(cors, { origin: true });
  app.setErrorHandler(errorHandler);

  // Liveness + DB readiness, used by docker-compose / a load balancer.
  app.get('/api/health', async () => {
    await deps.prisma.$queryRaw`SELECT 1`;
    return { status: 'ok' };
  });

  catalogRoutes(app, deps);
  orderRoutes(app, deps);
  notificationRoutes(app, deps);

  return app;
}

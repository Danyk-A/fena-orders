/** Simulated mailbox: stands in for the e-mail provider's dashboard. */
import type { FastifyInstance } from 'fastify';
import type { Deps } from '../../deps.js';
import { listNotifications, resendNotification } from '../../notifications/delivery.js';
import { idParamSchema, limitQuerySchema } from '../schemas.js';

export function notificationRoutes(app: FastifyInstance, deps: Deps) {
  app.get('/api/notifications', async (req) => listNotifications(deps, limitQuerySchema.parse(req.query).limit));

  app.post('/api/notifications/:id/resend', async (req) => resendNotification(deps, idParamSchema.parse(req.params).id));
}

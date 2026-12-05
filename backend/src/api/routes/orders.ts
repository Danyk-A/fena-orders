import type { FastifyInstance } from 'fastify';
import type { Deps } from '../../deps.js';
import { cancelOrder } from '../../orders/commands/cancel-order.js';
import { createOrder } from '../../orders/commands/create-order.js';
import { payOrder } from '../../orders/commands/pay-order.js';
import { requestRefund } from '../../orders/commands/request-refund.js';
import { getOrder, listOrders, quoteOrder } from '../../orders/queries.js';
import { idempotencyKey, idParamSchema, listOrdersQuerySchema, orderInputSchema, paymentBodySchema } from '../schemas.js';

export function orderRoutes(app: FastifyInstance, deps: Deps) {
  /** Price preview for the checkout page; nothing is stored. */
  app.post('/api/orders/quote', async (req) => quoteOrder(deps, orderInputSchema.parse(req.body)));

  app.post('/api/orders', async (req, reply) => {
    const order = await createOrder(deps, orderInputSchema.parse(req.body), idempotencyKey(req.headers));
    return reply.status(201).send(order);
  });

  app.get('/api/orders', async (req) => listOrders(deps, listOrdersQuerySchema.parse(req.query)));

  app.get('/api/orders/:id', async (req) => getOrder(deps, idParamSchema.parse(req.params).id));

  /** Simulated payment attempt; `outcome` lets the user choose success or a declined card. */
  app.post('/api/orders/:id/payments', async (req) => {
    const { id } = idParamSchema.parse(req.params);
    const { outcome } = paymentBodySchema.parse(req.body);
    return payOrder(deps, id, outcome, idempotencyKey(req.headers));
  });

  /** Cancel an unpaid order: stock and coupon are released. */
  app.post('/api/orders/:id/cancel', async (req) => cancelOrder(deps, idParamSchema.parse(req.params).id));

  /** 202: the refund is accepted and processed asynchronously by the worker. */
  app.post('/api/orders/:id/refund', async (req, reply) => {
    const order = await requestRefund(deps, idParamSchema.parse(req.params).id);
    return reply.status(202).send(order);
  });
}

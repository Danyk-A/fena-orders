/** Read-only views of data owned by the Customers and Products modules. */
import type { FastifyInstance } from 'fastify';
import { customerNotFound, findCustomerByEmail, toCustomerDto } from '../../catalog/customers.js';
import { listProducts, toProductDto } from '../../catalog/products.js';
import type { Deps } from '../../deps.js';
import { customerLookupQuerySchema, productsQuerySchema } from '../schemas.js';

export function catalogRoutes(app: FastifyInstance, deps: Deps) {
  app.get('/api/customers/lookup', async (req) => {
    const { email } = customerLookupQuerySchema.parse(req.query);
    const customer = await findCustomerByEmail(deps, email);
    if (!customer) throw customerNotFound();
    return toCustomerDto(customer);
  });

  app.get('/api/products', async (req) => {
    const { currency } = productsQuerySchema.parse(req.query);
    const products = await listProducts(deps);
    return products.map((p) => toProductDto(p, currency));
  });
}

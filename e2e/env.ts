/** Settings shared by the Playwright config, global setup and specs. */
export const E2E_DATABASE_URL = process.env.E2E_DATABASE_URL ?? 'postgresql://fena:fena@localhost:5432/fena_e2e';
export const E2E_API_PORT = 3100;
export const E2E_WEB_PORT = 5174;
/** Payment window shortened from 10 minutes so expiry can be tested end to end. */
export const E2E_TTL_SECONDS = 15;
/** Time the worker may take to deliver an e-mail or process a refund. */
export const BACKGROUND_TIMEOUT_MS = 15_000;

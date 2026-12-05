import { expect, test, type Page } from '@playwright/test';
import { BACKGROUND_TIMEOUT_MS, E2E_TTL_SECONDS } from './env';

async function signIn(page: Page, email: string) {
  await page.goto('/');
  await page.getByLabel('E-mail address').fill(email);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Hello');
}

async function addToBasket(page: Page, productId: string, quantity = 1) {
  const row = page.getByTestId(`product-${productId}`);
  await row.getByRole('button', { name: 'Add' }).click();
  for (let i = 1; i < quantity; i++) await row.getByRole('button', { name: 'Add one' }).click();
}

test('customer orders with a coupon, a declined card, then pays, gets an e-mail and a refund', async ({ page }) => {
  page.on('dialog', (d) => d.accept()); // refund confirmation
  await signIn(page, 'liam@example.ie');
  await expect(page.getByText('Delivering to Ireland. Prices in EUR')).toBeVisible();

  // GBP-only product is not purchasable for a EUR customer
  await expect(page.getByTestId('product-prd_smart_speaker')).toContainText('Not sold in EUR');
  await expect(page.getByTestId('product-prd_smart_speaker').getByRole('button', { name: 'Add' })).toBeDisabled();

  await addToBasket(page, 'prd_headphones', 2);
  await addToBasket(page, 'prd_desk_lamp');

  // Coupons: use the first one still available (each project run consumes one).
  const coupon = page.locator('#coupon option:not([disabled]):not([value=""])').first();
  if (await coupon.count()) await page.getByLabel('Discount coupon').selectOption((await coupon.getAttribute('value'))!);

  const quote = page.getByTestId('quote');
  await expect(quote).toContainText('VAT 23%');
  const quotedTotal = (await page.getByTestId('quote-total').textContent())!;

  await page.getByRole('button', { name: 'Place order' }).click();

  // Order page: the total matches what the basket quoted
  await expect(page.getByTestId('order-total')).toHaveText(quotedTotal);
  await expect(page.getByTestId('order-status')).toHaveText('Awaiting payment');
  await expect(page.getByRole('timer')).toBeVisible();

  await page.getByRole('button', { name: 'Simulate declined card' }).click();
  await expect(page.getByTestId('payment-status')).toHaveText('Last attempt failed');

  await page.getByRole('button', { name: /^Pay / }).click();
  await expect(page.getByTestId('order-status')).toHaveText('Confirmed');
  await expect(page.getByTestId('payment-status')).toHaveText('Paid');
  await expect(page.getByRole('timer')).toBeHidden();

  // Confirmation e-mail is delivered by the worker in the background
  await expect(page.getByTestId('email-order_confirmation')).toContainText('Sent', { timeout: BACKGROUND_TIMEOUT_MS });

  await page.getByRole('button', { name: 'Request full refund' }).click();
  await expect(page.getByTestId('payment-status')).toHaveText(/Refund in progress|Refunded/);
  await expect(page.getByTestId('order-status')).toHaveText('Refunded', { timeout: BACKGROUND_TIMEOUT_MS });
  await expect(page.getByTestId('email-refund_confirmation')).toContainText('Sent', { timeout: BACKGROUND_TIMEOUT_MS });
  await expect(page.getByRole('button', { name: 'Request full refund' })).toBeHidden();

  // The order appears in the customer's order list
  await page.getByRole('link', { name: 'Orders', exact: true }).click();
  await expect(page.getByRole('table')).toContainText('Refunded');
});

test('an unknown e-mail cannot start an order', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('E-mail address').fill('nobody@example.com');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('alert')).toHaveText('No customer is registered with this e-mail address.');
});

test('an unpaid order expires on its own, even with the browser closed', async ({ page, browser }) => {
  await signIn(page, 'emma@example.com');
  await addToBasket(page, 'prd_usb_hub');
  await page.getByRole('button', { name: 'Place order' }).click();
  await expect(page.getByTestId('order-status')).toHaveText('Awaiting payment');
  const orderUrl = page.url();

  // Close the tab: expiry must not depend on the customer's browser.
  await page.close();
  await new Promise((r) => setTimeout(r, (E2E_TTL_SECONDS + 3) * 1000));

  const fresh = await browser.newPage();
  await fresh.goto(orderUrl);
  await expect(fresh.getByTestId('order-status')).toHaveText('Cancelled', { timeout: BACKGROUND_TIMEOUT_MS });
  await expect(fresh.getByTestId('payment-status')).toHaveText('Expired');
  await expect(fresh.getByRole('button', { name: /^Pay / })).toBeHidden();
  await expect(fresh.getByText('not paid in time')).toBeVisible();
});

test('a customer can cancel an unpaid order and the stock comes back', async ({ page }) => {
  page.on('dialog', (d) => d.accept()); // cancel confirmation
  await signIn(page, 'oliver@example.ie');
  const stock = page.getByTestId('product-prd_usb_hub');
  const before = await stock.textContent();

  await addToBasket(page, 'prd_usb_hub');
  await page.getByRole('button', { name: 'Place order' }).click();
  await expect(page.getByTestId('order-status')).toHaveText('Awaiting payment');

  await page.getByRole('button', { name: 'Cancel order' }).click();
  await expect(page.getByTestId('order-status')).toHaveText('Cancelled');
  await expect(page.getByTestId('payment-status')).toHaveText('Cancelled');
  await expect(page.getByText('You cancelled this order')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Pay / })).toBeHidden();

  await page.getByRole('link', { name: 'Shop', exact: true }).click();
  await expect(stock).toHaveText(before!);
});

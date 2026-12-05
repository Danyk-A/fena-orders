import type { Country, Currency } from '../api/types';

const LOCALE_BY_CURRENCY: Record<Currency, string> = { GBP: 'en-GB', EUR: 'en-IE' };

export function money(minor: number, currency: Currency): string {
  return new Intl.NumberFormat(LOCALE_BY_CURRENCY[currency], { style: 'currency', currency }).format(minor / 100);
}

const dateTimeFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
const timeFormat = new Intl.DateTimeFormat('en-GB', { timeStyle: 'medium' });

export const dateTime = (iso: string) => dateTimeFormat.format(new Date(iso));
export const time = (iso: string) => timeFormat.format(new Date(iso));

/** Short, readable order reference (first 8 characters of the UUID). */
export const shortId = (id: string) => id.slice(0, 8).toUpperCase();

export const COUNTRY_NAME: Record<Country, string> = { GB: 'United Kingdom', IE: 'Ireland' };

export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** m:ss */
export function minutesSeconds(ms: number): string {
  const min = Math.floor(ms / 60_000);
  const sec = Math.floor((ms % 60_000) / 1000);
  return `${min}:${String(sec).padStart(2, '0')}`;
}

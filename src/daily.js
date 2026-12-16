// Daily challenge helpers. Pure functions: the same UTC date gives the same seed everywhere.
import { STORAGE_KEY } from './config.js';

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

// The UTC date as a number, YYYYMMDD (e.g. 20261216).
export function dailySeed(date = new Date()) {
  return date.getUTCFullYear() * 10000 + (date.getUTCMonth() + 1) * 100 + date.getUTCDate();
}

// The UTC date for the title screen, e.g. "16 DEC".
export function dailyLabel(date = new Date()) {
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
}

// Each day keeps its own board, so daily scores never mix with the normal board.
export function dailyStorageKey(seed) {
  return `${STORAGE_KEY}.daily.${seed}`;
}

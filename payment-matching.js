// Pure helpers for reading GoBiz transaction rows (Analytics + Journal).
// Kept dependency-free so they can be unit tested without installing packages.

// Merchant timezone. GoBiz timestamps without an explicit offset are treated as WIB.
const DEFAULT_OFFSET_MINUTES = 7 * 60; // Asia/Jakarta (UTC+07:00)

export function nestedTransaction(raw) {
  const nested = raw?.metadata?.transaction;
  return nested && typeof nested === 'object' ? nested : {};
}

/**
 * Amount in Rupiah.
 * - gross_amount as a decimal string/number with a dot ("10000.00") is already Rupiah.
 * - gross_amount as an integer number is treated as minor units (x100), as before.
 */
export function getTransactionAmount(raw, entry = null) {
  const tx = nestedTransaction(raw);
  const gross = raw?.gross_amount ?? tx?.gross_amount;
  if (gross != null) {
    const text = String(gross).trim();
    const n = Number(text);
    if (Number.isFinite(n) && n > 0) return /\./.test(text) ? n : n / 100;
  }

  const direct = raw?.amount ?? tx?.amount;
  if (direct != null) {
    const n = Number(direct);
    if (Number.isFinite(n) && n > 0) return n;
  }

  const text = String(entry?.amount?.displayed_text || '').replace(/[^0-9]/g, '');
  const fallback = Number(text || 0);
  return Number.isFinite(fallback) && fallback > 0 ? fallback : NaN;
}

/**
 * Parse a GoBiz time value into epoch milliseconds.
 * Handles epoch seconds/ms, ISO strings with or without offset, and
 * "YYYY-MM-DD HH:mm:ss" (no offset -> WIB). Returns null when unparseable.
 */
export function parseTimeValue(value) {
  if (value == null || value === '') return null;

  if (typeof value === 'number' || /^\d+(?:\.\d+)?$/.test(String(value).trim())) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return null;
    return numeric < 10_000_000_000 ? numeric * 1000 : numeric;
  }

  const text = String(value).trim();
  const m = text.match(
    /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,9}))?)?\s*(Z|[+-]\d{2}(?::?\d{2})?)?$/i
  );
  if (m) {
    const [, y, mo, d, h, mi, sec = '0', frac = '0', zone] = m;
    const millis = Math.floor(Number(`0.${frac}`) * 1000);
    const wallClockUtc = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(sec), millis);

    let offsetMinutes = DEFAULT_OFFSET_MINUTES;
    if (zone) {
      if (zone.toUpperCase() === 'Z') {
        offsetMinutes = 0;
      } else {
        const z = zone.match(/^([+-])(\d{2}):?(\d{2})?$/);
        offsetMinutes = (z[1] === '-' ? -1 : 1) * (Number(z[2]) * 60 + Number(z[3] || 0));
      }
    }
    return wallClockUtc - offsetMinutes * 60_000;
  }

  // Other formats: rely on the JS parser (only reliable when the text carries a zone).
  const parsed = Date.parse(text);
  return Number.isFinite(parsed) ? parsed : null;
}

export function getTransactionTimestamp(raw) {
  const tx = nestedTransaction(raw);
  const candidate = raw?.transaction_time
    ?? tx?.transaction_time
    ?? raw?.created_at
    ?? tx?.created_at
    ?? raw?.updated_at
    ?? tx?.updated_at;
  return parseTimeValue(candidate);
}

export function getTransactionId(raw) {
  const tx = nestedTransaction(raw);
  const candidate = raw?.transaction_id
    ?? raw?.transactionId
    ?? raw?.id
    ?? raw?.order_id
    ?? tx?.transaction_id
    ?? tx?.transactionId
    ?? tx?.id
    ?? tx?.order_id;
  return candidate == null ? null : String(candidate);
}

const STATUS_KEYS = ['status', 'transaction_status', 'payment_status', 'paymentStatus', 'state'];

/**
 * Status labels, lowercased. The nested transaction status (metadata.transaction)
 * wins over top-level fields, because a Journal row's outer status can describe
 * the journal entry rather than the payment itself.
 */
export function getStatusValues(raw) {
  const tx = nestedTransaction(raw);
  const pick = (obj) => STATUS_KEYS.map((key) => obj?.[key]);
  const nested = pick(tx).filter((v) => v != null && String(v).trim() !== '');
  const source = nested.length ? pick(tx) : pick(raw);
  return source
    .filter((value) => value != null && String(value).trim() !== '')
    .map((value) => String(value).trim().toLowerCase());
}

const FAILED_STATUSES = new Set([
  'failed', 'fail', 'error', 'rejected', 'reject', 'declined',
  'cancelled', 'canceled', 'void', 'voided', 'expired', 'pending',
  'created', 'initiated', 'refunded', 'refund', 'reversed'
]);
const SUCCESS_STATUSES = new Set([
  'settlement', 'settled', 'capture', 'captured', 'success',
  'successful', 'paid', 'completed', 'complete', 'done', 'succeeded'
]);

export function isSuccessfulPayment(raw) {
  const statuses = getStatusValues(raw);
  if (!statuses.length) return true;
  if (statuses.some((s) => FAILED_STATUSES.has(s))) return false;
  if (statuses.some((s) => SUCCESS_STATUSES.has(s))) return true;
  return true;
}

/** Small, non-sensitive snapshot of how a row looks, for /status-debug. */
export function describeRow(raw, entry = null) {
  const tx = nestedTransaction(raw);
  const t = getTransactionTimestamp(raw) ?? parseTimeValue(entry?.time);
  return {
    grossAmountRaw: raw?.gross_amount ?? tx?.gross_amount ?? null,
    amountRaw: raw?.amount ?? tx?.amount ?? null,
    timeRaw: raw?.transaction_time ?? tx?.transaction_time ?? null,
    timeParsed: Number.isFinite(t) ? new Date(t).toISOString() : null,
    statuses: getStatusValues(raw),
    amountParsed: getTransactionAmount(raw, entry)
  };
}

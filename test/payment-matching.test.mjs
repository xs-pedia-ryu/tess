import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getTransactionAmount,
  getTransactionTimestamp,
  parseTimeValue,
  isSuccessfulPayment
} from '../payment-matching.js';

const WIB_1200 = Date.parse('2026-12-14T05:00:00Z'); // 12:00 WIB

test('timestamp without offset is read as WIB, not server-local time', () => {
  assert.equal(parseTimeValue('2026-12-14 12:00:00'), WIB_1200);
  assert.equal(parseTimeValue('2026-12-14T12:00:00'), WIB_1200);
});

test('timestamp with offset in any common shape is parsed', () => {
  assert.equal(parseTimeValue('2026-12-14T12:00:00+07:00'), WIB_1200);
  assert.equal(parseTimeValue('2026-12-14T12:00:00+0700'), WIB_1200);
  assert.equal(parseTimeValue('2026-12-14T05:00:00Z'), WIB_1200);
  assert.equal(parseTimeValue('2026-12-14T12:00:00.123+07:00'), WIB_1200 + 123);
});

test('epoch seconds and milliseconds are both accepted', () => {
  assert.equal(parseTimeValue(WIB_1200 / 1000), WIB_1200);
  assert.equal(parseTimeValue(String(WIB_1200)), WIB_1200);
});

test('unparseable timestamp returns null', () => {
  assert.equal(parseTimeValue('bukan tanggal'), null);
  assert.equal(parseTimeValue(''), null);
  assert.equal(parseTimeValue(null), null);
});

test('transaction timestamp is read from nested journal metadata', () => {
  const raw = { metadata: { transaction: { transaction_time: '2026-12-14 12:00:00' } } };
  assert.equal(getTransactionTimestamp(raw), WIB_1200);
});

test('decimal gross_amount string is Rupiah, not minor units', () => {
  assert.equal(getTransactionAmount({ gross_amount: '10000.00' }), 10000);
  assert.equal(getTransactionAmount({ metadata: { transaction: { gross_amount: '10000.00' } } }), 10000);
});

test('integer gross_amount keeps minor-unit (x100) behaviour', () => {
  assert.equal(getTransactionAmount({ gross_amount: 1000000 }), 10000);
  assert.equal(getTransactionAmount({ metadata: { transaction: { gross_amount: 1000000 } } }), 10000);
});

test('nested transaction status wins over outer journal status', () => {
  const raw = {
    status: 'pending',
    metadata: { transaction: { status: 'settlement' } }
  };
  assert.equal(isSuccessfulPayment(raw), true);
});

test('failed nested status is still rejected', () => {
  const raw = { status: 'settlement', metadata: { transaction: { status: 'failed' } } };
  assert.equal(isSuccessfulPayment(raw), false);
});

test('flat analytics row with uppercase status is accepted', () => {
  assert.equal(isSuccessfulPayment({ status: 'SETTLEMENT' }), true);
  assert.equal(isSuccessfulPayment({ status: 'CAPTURE' }), true);
});

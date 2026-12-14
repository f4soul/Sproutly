import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeDecimalInput, parseNumericInput } from './numberInput';

describe('sanitizeDecimalInput', () => {
  it('parses Russian space-separated numbers with comma decimal (FNS / banks)', () => {
    assert.deepEqual(sanitizeDecimalInput('15 956,56'), {
      display: '15956.56',
      value: 15956.56,
    });
    assert.deepEqual(sanitizeDecimalInput('15\u00A0956,56 ₽'), {
      display: '15956.56',
      value: 15956.56,
    });
    assert.deepEqual(sanitizeDecimalInput('+1\u202F234\u202F567,89 ₽'), {
      display: '1234567.89',
      value: 1234567.89,
    });
    assert.deepEqual(sanitizeDecimalInput('381 788,92 руб.'), {
      display: '381788.92',
      value: 381788.92,
    });
  });

  it('parses international mixed thousands & decimal separators', () => {
    assert.deepEqual(sanitizeDecimalInput('15,956.56'), {
      display: '15956.56',
      value: 15956.56,
    });
    assert.deepEqual(sanitizeDecimalInput('$1,234,567.89'), {
      display: '1234567.89',
      value: 1234567.89,
    });
    assert.deepEqual(sanitizeDecimalInput('15.956,56 €'), {
      display: '15956.56',
      value: 15956.56,
    });
    assert.deepEqual(sanitizeDecimalInput('1.234.567'), {
      display: '1234567',
      value: 1234567,
    });
    assert.deepEqual(sanitizeDecimalInput('1,234,567'), {
      display: '1234567',
      value: 1234567,
    });
    assert.deepEqual(sanitizeDecimalInput("15'956.56"), {
      display: '15956.56',
      value: 15956.56,
    });
  });

  it('preserves Russian decimal comma and small crypto quantities', () => {
    assert.deepEqual(sanitizeDecimalInput('0,005'), {
      display: '0.005',
      value: 0.005,
    });
    assert.deepEqual(sanitizeDecimalInput('1.250'), {
      display: '1.250',
      value: 1.25,
    });
    assert.deepEqual(sanitizeDecimalInput('23,6%'), {
      display: '23.6',
      value: 23.6,
    });
    assert.deepEqual(sanitizeDecimalInput('78 634,6 USDT'), {
      display: '78634.6',
      value: 78634.6,
    });
  });

  it('supports live typing intermediate states', () => {
    assert.deepEqual(sanitizeDecimalInput(''), { display: '', value: null });
    assert.deepEqual(sanitizeDecimalInput('   '), { display: '', value: null });
    assert.deepEqual(sanitizeDecimalInput('.'), { display: '.', value: null });
    assert.deepEqual(sanitizeDecimalInput(','), { display: '.', value: null });
    assert.deepEqual(sanitizeDecimalInput('15.'), { display: '15.', value: 15 });
    assert.deepEqual(sanitizeDecimalInput('15,'), { display: '15.', value: 15 });
  });

  it('rejects invalid input and respects allowNegative', () => {
    assert.equal(sanitizeDecimalInput('abc'), null);
    assert.equal(sanitizeDecimalInput('12a'), null);
    assert.equal(sanitizeDecimalInput('12.3.'), null);
    assert.equal(sanitizeDecimalInput('12,3,'), null);
    assert.equal(sanitizeDecimalInput('-15 956,56'), null);
    assert.deepEqual(sanitizeDecimalInput('-15 956,56', { allowNegative: true }), {
      display: '-15956.56',
      value: -15956.56,
    });
    assert.deepEqual(sanitizeDecimalInput('−500', { allowNegative: true }), {
      display: '-500',
      value: -500,
    });
  });

  it('parseNumericInput returns parsed number or null', () => {
    assert.equal(parseNumericInput('15 956,56 ₽'), 15956.56);
    assert.equal(parseNumericInput('15,956.56'), 15956.56);
    assert.equal(parseNumericInput(''), null);
    assert.equal(parseNumericInput('abc'), null);
  });
});

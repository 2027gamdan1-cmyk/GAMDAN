import { describe, expect, it } from 'vitest';
import { classifySyncError } from './syncErrorClassifier';

describe('classifySyncError', () => {
  it('classifies network timeouts', () => {
    expect(classifySyncError('Failed to fetch: network timeout').category).toBe('network');
  });

  it('classifies PostgreSQL duplicate 23505', () => {
    expect(classifySyncError('ERROR 23505 duplicate key value').category).toBe('duplicate');
  });

  it('classifies stock insufficiency', () => {
    expect(classifySyncError('Insufficient stock quantity').category).toBe('stock');
  });

  it('classifies FX/currency errors', () => {
    expect(classifySyncError('Invalid exchange rate for currency SAR').category).toBe('currency');
  });

  it('classifies permission errors', () => {
    expect(classifySyncError('access_denied 42501').category).toBe('permission');
  });

  it('classifies permission errors even when containing "insufficient"', () => {
    expect(classifySyncError('42501: insufficient_privilege').category).toBe('permission');
    expect(classifySyncError('Insufficient permissions to perform action').category).toBe('permission');
  });

  it('does not misclassify Arabic disbursement voucher errors as currency', () => {
    expect(classifySyncError('خطأ في ترحيل سند صرف المورد').category).not.toBe('currency');
  });

  it('handles null or empty error reasons safely', () => {
    expect(classifySyncError(null).category).toBe('unknown');
    expect(classifySyncError(undefined).category).toBe('unknown');
  });

  it('falls back to unknown for generic errors', () => {
    expect(classifySyncError('weird unexpected issue').category).toBe('unknown');
  });
});

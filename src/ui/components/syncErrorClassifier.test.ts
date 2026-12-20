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

  it('falls back to unknown for generic errors', () => {
    expect(classifySyncError('weird unexpected issue').category).toBe('unknown');
  });
});

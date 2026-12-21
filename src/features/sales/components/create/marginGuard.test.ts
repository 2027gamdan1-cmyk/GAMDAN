import { describe, expect, it } from 'vitest';
import { assessRowMargin } from './marginGuard';

describe('assessRowMargin', () => {
  it('detects missing zero WAC cost', () => {
    const res = assessRowMargin({
      productId: 'p1',
      quantity: 1,
      price: 100,
      discount: 0,
      costPrice: 0,
      currency: 'SAR',
      exchangeRate: 1,
      exchangeOperator: 'multiply',
      showDiscount: false,
    });
    expect(res.status).toBe('zero_cost');
  });

  it('flags loss when selling below cost after discount', () => {
    const res = assessRowMargin({
      productId: 'p1',
      quantity: 2,
      price: 55,
      discount: 20, // effective unit = 45 < 50 cost
      costPrice: 50,
      currency: 'SAR',
      exchangeRate: 1,
      exchangeOperator: 'multiply',
      showDiscount: true,
    });
    expect(res.status).toBe('loss');
    expect(res.unitProfitBase).toBeCloseTo(-5, 2);
  });

  it('flags thin margin below 5%', () => {
    const res = assessRowMargin({
      productId: 'p1',
      quantity: 1,
      price: 103,
      discount: 0,
      costPrice: 100,
      currency: 'SAR',
      exchangeRate: 1,
      exchangeOperator: 'multiply',
      showDiscount: false,
    });
    expect(res.status).toBe('thin');
  });

  it('flags loss when selling a stocked item for 0.00', () => {
    const res = assessRowMargin({
      productId: 'p1',
      quantity: 1,
      price: 0,
      discount: 0,
      costPrice: 50,
      currency: 'SAR',
      exchangeRate: 1,
      exchangeOperator: 'multiply',
      showDiscount: false,
    });
    expect(res.status).toBe('loss');
  });

  it('converts YER price back to base SAR before comparing with WAC', () => {
    const res = assessRowMargin({
      productId: 'p1',
      quantity: 1,
      price: 43000, // 43000 / 430 = 100 SAR
      discount: 0,
      costPrice: 80,
      currency: 'YER',
      exchangeRate: 430,
      exchangeOperator: 'divide',
      showDiscount: false,
    });
    expect(res.status).toBe('healthy');
    expect(res.unitProfitBase).toBeCloseTo(20, 2);
  });
});

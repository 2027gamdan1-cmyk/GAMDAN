import { describe, expect, it } from 'vitest';
import { buildUnifiedWhatsAppMessage } from './whatsappMessageBuilder';

describe('buildUnifiedWhatsAppMessage', () => {
  it('formats invoice message cleanly with Arabic greeting and currency', () => {
    const msg = buildUnifiedWhatsAppMessage({
      kind: 'invoice',
      recipientName: 'محمد منصور',
      companyName: 'النظاري لقطع الغيار',
      documentNumber: 'INV-GN-0018',
      amount: 60,
      currencyCode: 'SAR',
      branchName: 'فرع غمدان',
    });
    expect(msg).toContain('محمد منصور');
    expect(msg).toContain('فاتورة مبيعات');
    expect(msg).toContain('INV-GN-0018');
    expect(msg).toContain('60.00 SAR');
    expect(msg).toContain('فرع غمدان');
  });

  it('falls back to generic greeting when recipient name is omitted', () => {
    const msg = buildUnifiedWhatsAppMessage({ kind: 'fulfillment_pickup' });
    expect(msg).toContain('عميلنا العزيز');
    expect(msg).toContain('إذن استلام بضاعة بين الفروع');
  });
});

import { describe, expect, it } from 'vitest';
import { buildPresetPrintCss, getPrintPaperPreset } from './printPaperPresets';

describe('printPaperPresets', () => {
  it('returns thermal 80mm profile without signatures', () => {
    const preset = getPrintPaperPreset('thermal_80mm');
    expect(preset.pageSizeCss).toBe('80mm auto');
    expect(preset.showSignatures).toBe(false);
  });

  it('builds RTL vector-ready @media print CSS with repeating table headers', () => {
    const css = buildPresetPrintCss('a4_official');
    expect(css).toContain('size: A4 portrait');
    expect(css).toContain('direction: rtl');
    expect(css).toContain('display: table-header-group');
    expect(css).toContain('break-inside: avoid');
  });

  it('provides A5 landscape handover slip preset', () => {
    const preset = getPrintPaperPreset('handover_slip');
    expect(preset.pageSizeCss).toBe('A5 landscape');
    expect(preset.showBarcodeSlot).toBe(true);
  });
});

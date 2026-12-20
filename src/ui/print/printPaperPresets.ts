export type PrintPaperPresetId = 'thermal_80mm' | 'a4_official' | 'handover_slip';

export interface PrintPaperPreset {
  id: PrintPaperPresetId;
  labelAr: string;
  pageSizeCss: string;
  marginCss: string;
  maxWidthMm: number;
  baseFontPt: number;
  showSignatures: boolean;
  showBarcodeSlot: boolean;
}

export const PRINT_PAPER_PRESETS: Record<PrintPaperPresetId, PrintPaperPreset> = {
  thermal_80mm: {
    id: 'thermal_80mm',
    labelAr: 'إيصال حراري 80mm',
    pageSizeCss: '80mm auto',
    marginCss: '2mm',
    maxWidthMm: 76,
    baseFontPt: 9,
    showSignatures: false,
    showBarcodeSlot: true,
  },
  a4_official: {
    id: 'a4_official',
    labelAr: 'مستند رسمي A4',
    pageSizeCss: 'A4 portrait',
    marginCss: '10mm',
    maxWidthMm: 190,
    baseFontPt: 10,
    showSignatures: true,
    showBarcodeSlot: true,
  },
  handover_slip: {
    id: 'handover_slip',
    labelAr: 'بوليصة تسليم / مناقلة (A5)',
    pageSizeCss: 'A5 landscape',
    marginCss: '6mm',
    maxWidthMm: 198,
    baseFontPt: 9.5,
    showSignatures: true,
    showBarcodeSlot: true,
  },
};

const PRESET_MAP = new Map<PrintPaperPresetId, PrintPaperPreset>([
  ['thermal_80mm', PRINT_PAPER_PRESETS.thermal_80mm],
  ['a4_official', PRINT_PAPER_PRESETS.a4_official],
  ['handover_slip', PRINT_PAPER_PRESETS.handover_slip],
]);

export const getPrintPaperPreset = (id: PrintPaperPresetId): PrintPaperPreset =>
  PRESET_MAP.get(id) ?? PRINT_PAPER_PRESETS.a4_official;

/**
 * Generates clean vector-ready @page CSS for the selected paper preset.
 * Always keeps RTL direction, crisp tables, and zero dark-mode ink waste.
 */
export const buildPresetPrintCss = (id: PrintPaperPresetId): string => {
  const preset = getPrintPaperPreset(id);
  return [
    `@page { size: ${preset.pageSizeCss}; margin: ${preset.marginCss}; }`,
    '@media print {',
    '  html, body { direction: rtl; background: #fff !important; color: #000 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }',
    `  .print-preset-root { max-width: ${String(preset.maxWidthMm)}mm; margin: 0 auto; font-size: ${String(preset.baseFontPt)}pt; line-height: 1.45; }`,
    '  .print-preset-root thead { display: table-header-group; }',
    '  .print-preset-root tr, .print-preset-root .print-keep-together { break-inside: avoid; page-break-inside: avoid; }',
    '  .no-print { display: none !important; }',
    '}',
  ].join('\n');
};

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  shareSpreadsheet,
  shareExcelFile,
  sharePdfViaWhatsApp,
  shareExcelViaWhatsApp,
  sanitizePdfFileName,
  sanitizeExcelFileName,
  normalizeWhatsAppPhone,
} from './shareUtils';
import {
  normalizePhoneForWhatsApp,
  resolveWhatsAppPhone,
  buildWhatsAppLink,
} from './whatsapp';

const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const MOBILE_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

const setUserAgent = (ua: string) => {
  Object.defineProperty(navigator, 'userAgent', {
    value: ua,
    configurable: true,
  });
};

describe('phone normalization for WhatsApp', () => {
  it('normalizes Yemeni, Saudi, Arabic-digit, multi-phone, and embedded-in-name numbers', () => {
    expect(normalizePhoneForWhatsApp('771234567')).toBe('967771234567');
    expect(normalizePhoneForWhatsApp('0771234567')).toBe('967771234567');
    expect(normalizePhoneForWhatsApp('٠٧٧١٢٣٤٥٦٧')).toBe('967771234567');
    expect(normalizePhoneForWhatsApp('0501234567')).toBe('966501234567');
    expect(normalizePhoneForWhatsApp('501234567')).toBe('966501234567');
    expect(normalizePhoneForWhatsApp('771717585 / 771312202')).toBe('967771717585');
    expect(normalizeWhatsAppPhone(null, 'احمد سالم عقيل 777700861')).toBe('967777700861');
    expect(resolveWhatsAppPhone('', 'ابو بكر عقيل 773440333')).toBe('967773440333');
    expect(buildWhatsAppLink('771234567', 'مرحباً')).toBe(
      'https://wa.me/967771234567?text=%D9%85%D8%B1%D8%AD%D8%A8%D8%A7%D9%8B'
    );
  });
});

describe('shareSpreadsheet', () => {
  const blob = new Blob(['dummy'], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const options = {
    blob,
    fileName: 'فاتورة_100.xlsx',
    shareTitle: 'فاتورة 100',
    shareText: 'مرفق فاتورة رقم 100',
    fallbackText: 'مرفق فاتورة رقم 100. يرجى الاطلاع على الملف المرفق.',
    onDownloadFallback: vi.fn().mockResolvedValue(undefined),
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    setUserAgent(MOBILE_UA);
  });

  afterEach(() => {
    delete (navigator as unknown as { canShare?: unknown }).canShare;
    setUserAgent(DESKTOP_UA);
    vi.restoreAllMocks();
  });

  it('uses the native share sheet on mobile when canShare supports files', async () => {
    const canShare = vi.fn().mockReturnValue(true);
    const share = vi.fn().mockResolvedValue(undefined);
    (navigator as unknown as { canShare: unknown }).canShare = canShare;
    (navigator as unknown as { share: unknown }).share = share;

    await shareSpreadsheet(options);

    expect(canShare).toHaveBeenCalledTimes(1);
    expect(share).toHaveBeenCalledTimes(1);
    expect(options.onDownloadFallback).not.toHaveBeenCalled();
    const callArgs = share.mock.calls[0][0] as { files: File[] };
    expect(callArgs.files[0].name).toBe('فاتورة_100.xlsx');
    expect(callArgs.files[0].type).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
  });

  it('skips Windows share sheet on desktop and opens customer WhatsApp chat directly', async () => {
    setUserAgent(DESKTOP_UA);
    const canShare = vi.fn().mockReturnValue(true);
    const share = vi.fn().mockResolvedValue(undefined);
    (navigator as unknown as { canShare: unknown }).canShare = canShare;
    (navigator as unknown as { share: unknown }).share = share;
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

    await shareSpreadsheet({ ...options, phone: '771234567' });

    expect(share).not.toHaveBeenCalled();
    expect(options.onDownloadFallback).toHaveBeenCalledTimes(1);
    expect(openSpy).toHaveBeenCalledTimes(1);
    const url = openSpy.mock.calls[0][0] as string;
    expect(url.startsWith('https://web.whatsapp.com/send?phone=967771234567&text=')).toBe(true);
  });

  it('falls back to download + WhatsApp when canShare is unavailable', async () => {
    (navigator as unknown as { canShare?: unknown }).canShare = undefined;
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

    await shareSpreadsheet(options);

    expect(options.onDownloadFallback).toHaveBeenCalledTimes(1);
    expect(openSpy).toHaveBeenCalledTimes(1);
    const url = openSpy.mock.calls[0][0] as string;
    expect(url.startsWith('https://wa.me/?text=')).toBe(true);
  });

  it('falls back to download + WhatsApp when the native share sheet fails on mobile', async () => {
    const canShare = vi.fn().mockReturnValue(true);
    const share = vi.fn().mockRejectedValue(new Error('share failed'));
    (navigator as unknown as { canShare: unknown }).canShare = canShare;
    (navigator as unknown as { share: unknown }).share = share;
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

    await expect(shareSpreadsheet(options)).resolves.toBeUndefined();

    expect(options.onDownloadFallback).toHaveBeenCalledTimes(1);
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect((openSpy.mock.calls[0][0] as string).startsWith('https://wa.me/?text=')).toBe(true);
  });

  it('does not force the fallback when the user cancels the share sheet on mobile', async () => {
    const canShare = vi.fn().mockReturnValue(true);
    const share = vi.fn().mockRejectedValue(new DOMException('cancelled', 'AbortError'));
    (navigator as unknown as { canShare: unknown }).canShare = canShare;
    (navigator as unknown as { share: unknown }).share = share;
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

    await expect(shareSpreadsheet(options)).resolves.toBeUndefined();

    expect(options.onDownloadFallback).not.toHaveBeenCalled();
    expect(openSpy).not.toHaveBeenCalled();
  });
});

describe('shareExcelFile (legacy)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    setUserAgent(MOBILE_UA);
    delete (navigator as unknown as { canShare?: unknown }).canShare;
  });

  it('shares natively on mobile when available', async () => {
    const canShare = vi.fn().mockReturnValue(true);
    const share = vi.fn().mockResolvedValue(undefined);
    (navigator as unknown as { canShare: unknown }).canShare = canShare;
    (navigator as unknown as { share: unknown }).share = share;

    await shareExcelFile(new Blob(['x']), 'test.xlsx', 'T', 'text');

    expect(share).toHaveBeenCalledTimes(1);
  });
});

describe('sharePdfViaWhatsApp & shareExcelViaWhatsApp', () => {
  const pdfBlob = new Blob(['%PDF-1.4'], { type: 'application/pdf' });
  const xlsxBlob = new Blob(['PK'], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  let createObjectUrlMock: ReturnType<typeof vi.fn>;
  let revokeObjectUrlMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.restoreAllMocks();
    setUserAgent(DESKTOP_UA);
    createObjectUrlMock = vi.fn().mockReturnValue('blob:mock-file');
    revokeObjectUrlMock = vi.fn();
    URL.createObjectURL = createObjectUrlMock as unknown as typeof URL.createObjectURL;
    URL.revokeObjectURL = revokeObjectUrlMock as unknown as typeof URL.revokeObjectURL;
  });

  afterEach(() => {
    delete (navigator as unknown as { canShare?: unknown }).canShare;
    delete (navigator as unknown as { share?: unknown }).share;
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    setUserAgent(DESKTOP_UA);
    vi.restoreAllMocks();
  });

  it('sanitizes unsafe filename characters and ensures extensions', () => {
    expect(sanitizePdfFileName('فاتورة/2026:1*؟')).toBe('فاتورة_2026_1_؟.pdf');
    expect(sanitizePdfFileName('bond.PDF')).toBe('bond.PDF');
    expect(sanitizeExcelFileName('كشف/عميل')).toBe('كشف_عميل.xlsx');
  });

  it('shares { files: [file], text } on mobile when preferNativeShare is true and navigator.canShare supports PDF', async () => {
    setUserAgent(MOBILE_UA);
    const canShare = vi.fn().mockReturnValue(true);
    const share = vi.fn().mockResolvedValue(undefined);
    (navigator as unknown as { canShare: unknown }).canShare = canShare;
    (navigator as unknown as { share: unknown }).share = share;

    const result = await sharePdfViaWhatsApp({
      blob: pdfBlob,
      fileName: 'فاتورة_101',
      shareTitle: 'فاتورة #101',
      shareText: 'مرفق فاتورة رقم 101 بصيغة PDF',
      phone: '0501234567',
      preferNativeShare: true,
    });

    expect(result).toBe('native');
    expect(share).toHaveBeenCalledTimes(1);
    const payload = share.mock.calls[0][0] as { files: File[]; text?: string; title?: string };
    expect(payload.files).toHaveLength(1);
    expect(payload.files[0].name).toBe('فاتورة_101.pdf');
    expect(payload.files[0].type).toBe('application/pdf');
    expect(payload.text).toBe('مرفق فاتورة رقم 101 بصيغة PDF');
    expect(payload.title).toBeUndefined();
  });

  it('jumps directly to customer WhatsApp chat on mobile when phone is valid', async () => {
    setUserAgent(MOBILE_UA);
    const share = vi.fn().mockResolvedValue(undefined);
    (navigator as unknown as { canShare: unknown }).canShare = vi.fn().mockReturnValue(true);
    (navigator as unknown as { share: unknown }).share = share;
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

    const result = await sharePdfViaWhatsApp({
      blob: pdfBlob,
      fileName: 'كشف_حساب',
      shareTitle: 'كشف حساب',
      shareText: 'السلام عليكم ورحمة الله وبركاته',
      phone: '0501234567',
    });

    expect(result).toBe('download_and_wa');
    expect(share).not.toHaveBeenCalled();
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(String(openSpy.mock.calls[0][0])).toContain('https://wa.me/966501234567?text=');
  });

  it('returns aborted cleanly on mobile AbortError', async () => {
    setUserAgent(MOBILE_UA);
    const canShare = vi.fn().mockReturnValue(true);
    const share = vi.fn().mockRejectedValue(new DOMException('cancelled', 'AbortError'));
    (navigator as unknown as { canShare: unknown }).canShare = canShare;
    (navigator as unknown as { share: unknown }).share = share;
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

    const result = await sharePdfViaWhatsApp({
      blob: pdfBlob,
      fileName: 'سند_55',
      shareTitle: 'سند #55',
      shareText: 'مرفق سند بصيغة PDF',
    });

    expect(result).toBe('aborted');
    expect(openSpy).not.toHaveBeenCalled();
    expect(createObjectUrlMock).not.toHaveBeenCalled();
  });

  it('downloads PDF without opening WhatsApp when openWhatsAppOnDesktop is false', async () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const result = await sharePdfViaWhatsApp({
      blob: pdfBlob,
      fileName: 'فاتورة_200',
      shareTitle: 'فاتورة #200',
      shareText: 'مرفق فاتورة رقم 200 بصيغة PDF',
      phone: '0771234567',
      openWhatsAppOnDesktop: false,
    });

    expect(result).toBe('downloaded');
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(openSpy).not.toHaveBeenCalled();
  });

  it('skips navigator.share on Windows Desktop even when canShare=true and opens web.whatsapp.com/send?phone=<phone>&text=...', async () => {
    setUserAgent(DESKTOP_UA);
    const canShare = vi.fn().mockReturnValue(true);
    const share = vi.fn().mockResolvedValue(undefined);
    (navigator as unknown as { canShare: unknown }).canShare = canShare;
    (navigator as unknown as { share: unknown }).share = share;
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const result = await sharePdfViaWhatsApp({
      blob: pdfBlob,
      fileName: 'سند_99',
      shareTitle: 'سند #99',
      shareText: 'مرفق سند رقم 99 بصيغة PDF',
      phone: '0771234567',
    });

    expect(share).not.toHaveBeenCalled();
    expect(result).toBe('download_and_wa');
    expect(clickSpy).toHaveBeenCalledTimes(1);
    const url = openSpy.mock.calls[0][0] as string;
    expect(url.startsWith('https://web.whatsapp.com/send?phone=967771234567&text=')).toBe(true);
  });

  it('downloads Excel and navigates preOpenedWindow to customer WhatsApp Web chat on Desktop', async () => {
    setUserAgent(DESKTOP_UA);
    const preOpenedWindow = { closed: false, location: { href: '' }, close: vi.fn() } as unknown as Window;
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const result = await shareExcelViaWhatsApp({
      blob: xlsxBlob,
      fileName: 'كشف_عميل',
      shareTitle: 'كشف عميل',
      shareText: 'مرفق كشف حساب بصيغة Excel',
      phone: '777700861 / 733111222',
      preOpenedWindow,
    });

    expect(result).toBe('download_and_wa');
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(
      preOpenedWindow.location.href.startsWith(
        'https://web.whatsapp.com/send?phone=967777700861&text='
      )
    ).toBe(true);
  });
});

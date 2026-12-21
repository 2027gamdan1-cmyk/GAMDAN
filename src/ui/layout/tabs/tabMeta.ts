/* eslint-disable complexity, max-lines-per-function */
/**
 * Workspace Tab Meta & Resolvers — تعريف مسميات وأيقونات التبويبات بحسب مسار الصفحة.
 * موحّدة بالكامل مع تسميات الواجهة الحديثة (الشريط الجانبي) والواجهة الكلاسيكية (شريط الأوامر).
 *
 * @module ui/layout/tabs/tabMeta
 */

import {
  LayoutDashboard,
  ShoppingBag,
  ShoppingCart,
  Store,
  Package,
  BrainCircuit,
  Receipt,
  FileText,
  Users,
  Truck,
  Building2,
  Calculator,
  BarChart3,
  MessageSquare,
  Settings,
  Car,
  ReceiptText,
  Scale,
  Shield,
  Palette,
  Layers,
  Headphones,
  RotateCcw,
  type LucideIcon,
} from 'lucide-react';
import { ROUTES } from '../../../core/routes/paths';
import { getMenuLabelKey } from '../../../core/constants';
import ar from '../../../lib/locales/ar.json';

const arDict = ar as Record<string, string>;

export interface TabMetaInfo {
  title: string;
  labelKey?: string;
  iconKey: string;
  IconComponent: LucideIcon;
}

export const ICON_MAP: Record<string, LucideIcon> = {
  LayoutDashboard,
  ShoppingBag,
  ShoppingCart,
  Store,
  Package,
  BrainCircuit,
  Receipt,
  FileText,
  Users,
  Truck,
  Building2,
  Calculator,
  BarChart3,
  MessageSquare,
  Settings,
  Car,
  ReceiptText,
  Scale,
  Shield,
  Palette,
  Layers,
  Headphones,
  RotateCcw,
};

type Translator = (key: string) => string;

const resolveTabTitle = (
  translate: Translator | undefined,
  labelKey: string,
  fallback: string
): string => {
  if (!translate) return fallback;
  const translated = translate(labelKey).trim();
  return translated.length > 0 && translated !== labelKey ? translated : fallback;
};

/**
 * استخراج بيانات العنوان والأيقونة بحسب مسار الصفحة
 * يدعم تمرير دالة الترجمة `t` لتوحيد التبويبات مع اللغة النشطة (عربي/إنجليزي) والواجهتين الحديثة والكلاسيكية.
 */
export function getTabMeta(pathname: string, translate?: Translator): TabMetaInfo {
  const cleanPath = pathname.split('?')[0].split('#')[0];

  if (cleanPath === '/' || cleanPath === ROUTES.DASHBOARD.ROOT) {
    return {
      title: resolveTabTitle(translate, 'overview', 'الرئيسية'),
      labelKey: 'overview',
      iconKey: 'LayoutDashboard',
      IconComponent: LayoutDashboard,
    };
  }

  if (cleanPath === ROUTES.DASHBOARD.SALES) {
    return {
      title: resolveTabTitle(translate, 'invoices', 'المبيعات'),
      labelKey: 'invoices',
      iconKey: 'ShoppingBag',
      IconComponent: ShoppingBag,
    };
  }

  if (cleanPath === ROUTES.DASHBOARD.PURCHASES) {
    return {
      title: resolveTabTitle(translate, 'purchases', 'المشتريات'),
      labelKey: 'purchases',
      iconKey: 'ShoppingCart',
      IconComponent: ShoppingCart,
    };
  }

  if (cleanPath === ROUTES.DASHBOARD.BONDS) {
    return {
      title: resolveTabTitle(translate, 'receipts', 'السندات المالية'),
      labelKey: 'receipts',
      iconKey: 'FileText',
      IconComponent: FileText,
    };
  }

  if (cleanPath.startsWith(ROUTES.DASHBOARD.DEBTS)) {
    return {
      title: resolveTabTitle(translate, 'debts', 'الديون والتحصيل'),
      labelKey: 'debts',
      iconKey: 'Scale',
      IconComponent: Scale,
    };
  }

  if (cleanPath === ROUTES.DASHBOARD.CUSTOMER_SERVICE) {
    return {
      title: resolveTabTitle(translate, 'customer_service', 'خدمة العملاء والواتساب'),
      labelKey: 'customer_service',
      iconKey: 'Headphones',
      IconComponent: Headphones,
    };
  }

  if (cleanPath === ROUTES.DASHBOARD.CLIENTS || cleanPath === '/parties') {
    return {
      title: resolveTabTitle(translate, 'parties_hub', 'العملاء'),
      labelKey: 'parties_hub',
      iconKey: 'Users',
      IconComponent: Users,
    };
  }

  if (cleanPath === ROUTES.DASHBOARD.SUPPLIERS) {
    return {
      title: resolveTabTitle(translate, 'suppliers', 'الموردون'),
      labelKey: 'suppliers',
      iconKey: 'Truck',
      IconComponent: Truck,
    };
  }

  if (cleanPath === ROUTES.DASHBOARD.EMPLOYEES) {
    return {
      title: resolveTabTitle(translate, 'employees', 'الموظفون'),
      labelKey: 'employees',
      iconKey: 'Users',
      IconComponent: Users,
    };
  }

  if (cleanPath.startsWith(ROUTES.DASHBOARD.INVENTORY)) {
    if (cleanPath === ROUTES.DASHBOARD.INVENTORY_QUICK_AUDIT) {
      return {
        title: resolveTabTitle(translate, 'quick_audit_title', 'الجرد السريع'),
        labelKey: 'quick_audit_title',
        iconKey: 'Layers',
        IconComponent: Layers,
      };
    }
    if (cleanPath.startsWith(`${ROUTES.DASHBOARD.INVENTORY}/audit/`)) {
      return {
        title: resolveTabTitle(translate, 'audit_stock_title', 'جلسة جرد'),
        labelKey: 'audit_stock_title',
        iconKey: 'Layers',
        IconComponent: Layers,
      };
    }
    return {
      title: resolveTabTitle(translate, 'products', 'المخزون'),
      labelKey: 'products',
      iconKey: 'Package',
      IconComponent: Package,
    };
  }

  if (cleanPath === ROUTES.DASHBOARD.EXPENSES) {
    return {
      title: resolveTabTitle(translate, 'expenses', 'المصروفات'),
      labelKey: 'expenses',
      iconKey: 'ReceiptText',
      IconComponent: ReceiptText,
    };
  }

  if (cleanPath === ROUTES.DASHBOARD.ACCOUNTING) {
    return {
      title: resolveTabTitle(translate, 'accounting', 'المحاسبة'),
      labelKey: 'accounting',
      iconKey: 'Calculator',
      IconComponent: Calculator,
    };
  }

  if (cleanPath === ROUTES.DASHBOARD.REPORTS) {
    return {
      title: resolveTabTitle(translate, 'reports', 'التقارير'),
      labelKey: 'reports',
      iconKey: 'BarChart3',
      IconComponent: BarChart3,
    };
  }

  if (cleanPath === ROUTES.DASHBOARD.CHAT) {
    return {
      title: resolveTabTitle(translate, 'internal_chat', 'المحادثات والتواصل'),
      labelKey: 'internal_chat',
      iconKey: 'MessageSquare',
      IconComponent: MessageSquare,
    };
  }

  if (cleanPath === ROUTES.DASHBOARD.APPEARANCE) {
    return {
      title: resolveTabTitle(translate, 'menu_appearance', 'المظهر والسمات'),
      labelKey: 'menu_appearance',
      iconKey: 'Palette',
      IconComponent: Palette,
    };
  }

  if (cleanPath.startsWith(ROUTES.DASHBOARD.SETTINGS)) {
    return {
      title: resolveTabTitle(translate, 'settings', 'الإعدادات'),
      labelKey: 'settings',
      iconKey: 'Settings',
      IconComponent: Settings,
    };
  }

  if (cleanPath === ROUTES.DASHBOARD.VIN) {
    return {
      title: resolveTabTitle(translate, 'vin_intelligence', 'ذكاء الشاصي (VIN)'),
      labelKey: 'vin_intelligence',
      iconKey: 'Car',
      IconComponent: Car,
    };
  }

  if (cleanPath === ROUTES.DASHBOARD.DAILY_RECONCILIATION) {
    return {
      title: resolveTabTitle(translate, 'daily_reconciliation', 'المطابقة اليومية'),
      labelKey: 'daily_reconciliation',
      iconKey: 'Scale',
      IconComponent: Scale,
    };
  }

  if (cleanPath.startsWith(ROUTES.ADMIN.ROOT)) {
    return {
      title: resolveTabTitle(translate, 'admin_hub_title', 'لوحة الإدارة'),
      labelKey: 'admin_hub_title',
      iconKey: 'Shield',
      IconComponent: Shield,
    };
  }

  const parts = cleanPath.split('/').filter(Boolean);
  const fallbackTitle = parts.length > 0 ? parts[parts.length - 1] : 'شاشة';
  return { title: fallbackTitle, iconKey: 'Layers', IconComponent: Layers };
}

/**
 * قائمة الشاشات السريعة لزر الإضافة (+) في شريط التبويبات — موحّدة مع التسميات الرسمية
 */
const QUICK_LAUNCH_SPECS: ReadonlyArray<{ path: string; iconKey: string }> = [
  { path: ROUTES.DASHBOARD.SALES, iconKey: 'ShoppingBag' },
  { path: ROUTES.DASHBOARD.PURCHASES, iconKey: 'ShoppingCart' },
  { path: ROUTES.DASHBOARD.BONDS, iconKey: 'FileText' },
  { path: ROUTES.DASHBOARD.CLIENTS, iconKey: 'Users' },
  { path: ROUTES.DASHBOARD.INVENTORY, iconKey: 'Package' },
  { path: ROUTES.DASHBOARD.ACCOUNTING, iconKey: 'Calculator' },
  { path: ROUTES.DASHBOARD.EXPENSES, iconKey: 'ReceiptText' },
  { path: ROUTES.DASHBOARD.REPORTS, iconKey: 'BarChart3' },
  { path: ROUTES.DASHBOARD.CHAT, iconKey: 'MessageSquare' },
  { path: ROUTES.DASHBOARD.CUSTOMER_SERVICE, iconKey: 'Headphones' },
];

/** التسميات مشتقة من MENU_ITEMS + ar.json (لا نصوص مكرّرة هنا). */
export const QUICK_LAUNCH_ITEMS = QUICK_LAUNCH_SPECS.map(spec => {
  const labelKey = getMenuLabelKey(spec.path);
  return { ...spec, labelKey, title: (arDict[labelKey] ?? labelKey) as string };
});

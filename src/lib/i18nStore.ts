// ============================================
// Internationalization Store
// ============================================

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// Import default Arabic translations synchronously; lazy-load English only when needed.
import ar from './locales/ar.json';

type Lang = 'en' | 'ar';

interface I18nState {
  lang: Lang;
  dir: 'ltr' | 'rtl';
  dictionary: Record<string, string>;
  setLang: (lang: Lang) => void;
  initializeLang: () => void;
}

// Dictionary mapping (`en` is populated dynamically on first switch to English)
const dictionaries: Record<Lang, Record<string, string>> = {
  ar,
  en: {},
};

let enLoadPromise: Promise<Record<string, string>> | null = null;

function ensureEnglishDictionary(): Promise<Record<string, string>> {
  if (Object.keys(dictionaries.en).length > 0) {
    return Promise.resolve(dictionaries.en);
  }
  enLoadPromise ??= import('./locales/en.json')
    .then(mod => {
      dictionaries.en = mod.default;
      return dictionaries.en;
    })
    .catch((err: unknown) => {
      enLoadPromise = null;
      throw err;
    });
  return enLoadPromise;
}

export const useI18nStore = create<I18nState>()(
  persist(
    (set, get) => ({
      lang: 'ar',
      dir: 'rtl',
      dictionary: dictionaries.ar,

      setLang: (lang: Lang) => {
        const hasLoadedEn = Object.keys(dictionaries.en).length > 0;
        set({
          lang,
          dir: lang === 'ar' ? 'rtl' : 'ltr',
          dictionary: lang === 'ar' ? dictionaries.ar : hasLoadedEn ? dictionaries.en : dictionaries.ar,
        });

        // Update document direction
        if (typeof document !== 'undefined') {
          document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
          document.documentElement.lang = lang;
        }

        if (lang === 'en' && !hasLoadedEn) {
          void ensureEnglishDictionary()
            .then(enDict => {
              if (get().lang === 'en') {
                set({ dictionary: enDict });
              }
            })
            .catch(() => undefined);
        }
      },

      initializeLang: () => {
        const { lang } = get();
        const hasLoadedEn = Object.keys(dictionaries.en).length > 0;
        set({
          dictionary: lang === 'ar' ? dictionaries.ar : hasLoadedEn ? dictionaries.en : dictionaries.ar,
          dir: lang === 'ar' ? 'rtl' : 'ltr',
        });

        // تحديث اتجاه الصفحة
        if (typeof document !== 'undefined') {
          document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
          document.documentElement.lang = lang;
        }

        if (lang === 'en' && !hasLoadedEn) {
          void ensureEnglishDictionary()
            .then(enDict => {
              if (get().lang === 'en') {
                set({ dictionary: enDict });
              }
            })
            .catch(() => undefined);
        }
      },
    }),
    {
      name: 'alzhra-i18n',
      partialize: state => ({
        lang: state.lang,
      }),
      merge: (persistedState: unknown, currentState) => {
        const persisted = persistedState as Partial<I18nState> | undefined;
        const persistedLang: Lang = persisted?.lang === 'en' ? 'en' : 'ar';
        const hasLoadedEn = Object.keys(dictionaries.en).length > 0;
        return {
          ...currentState,
          ...(persisted ?? {}),
          lang: persistedLang,
          dir: persistedLang === 'ar' ? 'rtl' : 'ltr',
          dictionary:
            persistedLang === 'ar' ? dictionaries.ar : hasLoadedEn ? dictionaries.en : dictionaries.ar,
        };
      },
    }
  )
);

// Export dictionaries for direct access if needed
export { dictionaries };

// Export types
export type { Lang, I18nState };

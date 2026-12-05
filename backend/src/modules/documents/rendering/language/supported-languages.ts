/** Catalog keys shared by account preferences, PDF rendering, and mail. */
export const SUPPORTED_RENDER_LANGUAGES = ['en', 'fr', 'it', 'pl', 'de', 'pt', 'zh-Hant'] as const;

export type RenderLanguage = (typeof SUPPORTED_RENDER_LANGUAGES)[number];

/** The universal fallback — see this module's own header and `resolveRecipientLanguage`'s. Every
 *  hardcoded string this render layer had before this feature existed was already English; keeping it
 *  as the floor of the fallback chain changes nothing for a client/company that never sets a language. */
export const DEFAULT_RENDER_LANGUAGE: RenderLanguage = 'en';

/** Resolves a stored or submitted language to its canonical catalog key. */
export function normalizeRenderLanguage(value: unknown): RenderLanguage | undefined {
  if (typeof value !== 'string') return undefined;
  const normalized = value.trim().toLowerCase();
  if (normalized.startsWith('zh-')) {
    try {
      if (new Intl.Locale(normalized).maximize().script === 'Hant') return 'zh-Hant';
    } catch {
      return undefined;
    }
  }
  return SUPPORTED_RENDER_LANGUAGES.find((language) => language.toLowerCase() === normalized);
}

/**
 * Slugify utility with built-in Bangla (Bengali) transliteration.
 *
 * The previous implementation stripped every non-ASCII character, so a
 * Bangla-only name such as "আমার গল্প" was reduced to a single "-" — causing
 * every Bangla-named template to collide on the slug "-".
 *
 * This module transliterates Bangla characters to Latin first, then performs
 * standard slug normalization, so distinct names produce distinct slugs.
 */

/**
 * Mapping of Bangla (Bengali) Unicode characters to their Latin
 * transliteration. Covers independent vowels, consonants, dependent vowel
 * signs, diacritic marks, digits and a few Assamese variants.
 */
const BANGLA_MAP: Record<string, string> = {
  // ── Vowel signs / diacritics ──────────────────────────────
  '\u0981': 'n', // ঁ candrabindu
  '\u0982': 'n', // ং anusvara
  '\u0983': 'h', // ঃ visarga
  '\u09BC': '', // ় nukta
  '\u09BD': '', // ঽ avagraha
  '\u09CD': '', // ্ virama (hasant) — forms conjuncts

  // ── Independent vowels ───────────────────────────────────
  '\u0985': 'a', // অ
  '\u0986': 'aa', // আ
  '\u0987': 'i', // ই
  '\u0988': 'ii', // ঈ
  '\u0989': 'u', // উ
  '\u098A': 'uu', // ঊ
  '\u098B': 'ri', // ঋ
  '\u098C': 'ri', // ঌ (r-vocalic, rare)
  '\u098F': 'e', // এ
  '\u0990': 'oi', // ঐ
  '\u0993': 'o', // ও
  '\u0994': 'ou', // ঔ

  // ── Consonants ────────────────────────────────────────────
  '\u0995': 'k', // ক
  '\u0996': 'kh', // খ
  '\u0997': 'g', // গ
  '\u0998': 'gh', // ঘ
  '\u0999': 'ng', // ঙ
  '\u099A': 'ch', // চ
  '\u099B': 'chh', // ছ
  '\u099C': 'j', // জ
  '\u099D': 'jh', // ঝ
  '\u099E': 'n', // ঞ
  '\u099F': 't', // ট
  '\u09A0': 'th', // ঠ
  '\u09A1': 'd', // ড
  '\u09A2': 'dh', // ঢ
  '\u09A3': 'n', // ণ
  '\u09A4': 't', // ত
  '\u09A5': 'th', // থ
  '\u09A6': 'd', // দ
  '\u09A7': 'dh', // ধ
  '\u09A8': 'n', // ন
  '\u09AA': 'p', // প
  '\u09AB': 'ph', // ফ
  '\u09AC': 'b', // ব
  '\u09AD': 'bh', // ভ
  '\u09AE': 'm', // ম
  '\u09AF': 'y', // য
  '\u09B0': 'r', // র
  '\u09B2': 'l', // ল
  '\u09B6': 'sh', // শ
  '\u09B7': 'sh', // ষ
  '\u09B8': 's', // স
  '\u09B9': 'h', // হ
  '\u09CE': 't', // ৎ khanda ta
  '\u09DC': 'r', // ড় rra
  '\u09DD': 'rh', // ঢ় rha
  '\u09DF': 'y', // য় yya
  '\u09F0': 'r', // ৰ (Assamese ra)
  '\u09F1': 'w', // ৱ (Assamese va)

  // ── Dependent vowel signs ────────────────────────────────
  '\u09BE': 'aa', // া
  '\u09BF': 'i', // ি
  '\u09C0': 'ii', // ী
  '\u09C1': 'u', // ু
  '\u09C2': 'uu', // ূ
  '\u09C3': 'ri', // ৃ
  '\u09C4': 'ri', // ৄ
  '\u09C7': 'e', // ে
  '\u09C8': 'oi', // ৈ
  '\u09CB': 'o', // ো
  '\u09CC': 'ou', // ৌ

  // ── Bangla digits ────────────────────────────────────────
  '\u09E6': '0', // ০
  '\u09E7': '1', // ১
  '\u09E8': '2', // ২
  '\u09E9': '3', // ৩
  '\u09EA': '4', // ৪
  '\u09EB': '5', // ৫
  '\u09EC': '6', // ৬
  '\u09ED': '7', // ৭
  '\u09EE': '8', // ৮
  '\u09EF': '9', // ৯
};

/**
 * Convert an arbitrary string (including Bangla text) into a URL-safe slug.
 *
 * Steps:
 *  1. Transliterate known Bangla characters to Latin.
 *  2. NFD-normalize remaining text and strip combining diacritics (handles
 *     accented Latin like é -> e, ñ -> n).
 *  3. Lowercase.
 *  4. Drop anything that is not a-z, 0-9, space or hyphen.
 *  5. Collapse runs of spaces/hyphens into a single hyphen.
 *  6. Trim leading/trailing hyphens.
 *
 * Returns an empty string when the input contains no mappable characters
 * (e.g. only emoji); callers should apply a fallback in that case.
 */
export function slugify(input: string): string {
  if (!input) return '';

  // 1. Transliterate Bangla characters.
  const transliterated = Array.from(input)
    .map((ch) => BANGLA_MAP[ch] ?? ch)
    .join('');

  // 2. Decompose accented characters and strip combining marks.
  const normalized = transliterated.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  // 3. Lowercase.
  // 4. Keep only a-z, 0-9, spaces and hyphens.
  // 5. Collapse spaces/hyphens into a single hyphen.
  // 6. Trim leading/trailing hyphens.
  const slug = normalized
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/[\s-]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return slug;
}

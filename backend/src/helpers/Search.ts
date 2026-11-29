// THE SEARCH OF THE WHOLE SYSTEM, as a person expects it: no accents, no capitals and the words in any order. "mae vitor", "Vitor"
// and "mãe" all find the contact saved as "Mãe do Vitor"; "administracao" finds "Administração". Each word typed must be in one of the
// columns (all the words together narrow the list). No extension of the database (unaccent, pg_trgm): the nightly backup copies only the
// public schema, so the folding is done with translate(), plain SQL.
const ACCENTED = "áàâãäåéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÅÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ";
const PLAIN = "aaaaaaeeeeiiiiooooouuuucnaaaaaaeeeeiiiiooooouuuucn";

// a SQL string literal: the words never have "\\", "%" or "_" (searchWords takes them out), so doubling the quote is enough
const quoted = (v: string): string => `'${v.replace(/'/g, "''")}'`;

// the same folding in JavaScript (for lists filtered in memory)
export const foldText = (value: unknown): string =>
  String(value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// the words of a search: folded, without the wildcards of LIKE, at most 6 (a pasted paragraph does not become a huge query)
export const searchWords = (term: unknown, max = 6): string[] =>
  foldText(term).replace(/[%_\\]/g, " ").split(/\s+/).filter(Boolean).slice(0, max);

// a column (already quoted, e.g. "Contact"."name") folded the same way in SQL
export const foldedSql = (column: string): string => `lower(translate(COALESCE(${column}::text, ''), '${ACCENTED}', '${PLAIN}'))`;

// The condition of a search, or null when nothing was typed. `columns` are text columns; `phoneColumns` match the digits of a word made
// only of numbers (3 or more), whatever mask the phone was saved with.
export const searchSql = (term: unknown, columns: string[], phoneColumns: string[] = []): string | null => {
  const words = searchWords(term);
  if (!words.length || !columns.length) return null;
  return words
    .map(word => {
      const like = quoted(`%${word}%`);
      const any = columns.map(c => `${foldedSql(c)} LIKE ${like}`);
      const digits = word.replace(/\D/g, "");
      if (digits.length >= 3 && digits === word.replace(/[\s().+-]/g, "")) {
        phoneColumns.forEach(c => any.push(`regexp_replace(COALESCE(${c}::text, ''), '\\D', '', 'g') LIKE ${quoted(`%${digits}%`)}`));
      }
      return `(${any.join(" OR ")})`;
    })
    .join(" AND ");
};

// the same rule for a list already in memory: every word in some of the texts
export const matchesSearch = (texts: unknown[], term: unknown): boolean => {
  const words = searchWords(term);
  if (!words.length) return true;
  const hay = texts.map(foldText).join(" \u0001 ");
  return words.every(w => hay.includes(w));
};

// The search of the whole system, the same rule of the server (backend/src/helpers/Search.ts): no accents, no capitals and the words
// in any order. "mae vitor" and "Vitor" find "Mãe do Vitor"; "administracao" finds "Administração".
export const fold = (value) => String(value == null ? "" : value).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export const searchWords = (term) => fold(term).split(/\s+/).filter(Boolean).slice(0, 6);

// every word typed is in one of the texts (a text or a list of texts)
export const matchesSearch = (texts, term) => {
  const words = searchWords(term);
  if (!words.length) return true;
  const hay = (Array.isArray(texts) ? texts : [texts]).map(fold).join(" \u0001 ");
  return words.every((w) => hay.includes(w));
};

// for the MUI Autocomplete: filterOptions={searchFilterOptions((o) => o.name)}
export const searchFilterOptions = (labelOf) => (options, state) => options.filter((o) => matchesSearch(labelOf(o), state.inputValue));

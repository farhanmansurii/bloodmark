/** Words of the editor screen in other languages, by the English ones. What is not here stays English. */
const languages: Record<string, Record<string, string>> = {
  hi: {
    Undo: "पूर्ववत",
    Redo: "फिर करें",
    Delete: "हटाएँ",
    Properties: "गुण",
    Tools: "उपकरण",
  },
};

export function t(words: string, locale: string = "en"): string {
  return languages[locale]?.[words] ?? words;
}

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { STR } from "./strings";

const I18nCtx = createContext(/** @type {ReturnType<typeof useI18nValue> | null} */ (null));

// "1 entry", not "1 entries". Chinese measure words don't inflect.
const SINGULARS = { entries: "entry1", photos: "photo1", treesCount: "tree1", publicCount: "publicCount1", classmates: "classmate1" };

export function I18nProvider({ children }) {
  return <I18nCtx.Provider value={useI18nValue()}>{children}</I18nCtx.Provider>;
}

function useI18nValue() {
  const [lang, setLang] = useState("en");

  // The page's own language follows the app's, so VoiceOver reads Chinese
  // with a Chinese voice instead of spelling it out in English.
  useEffect(() => {
    document.documentElement.lang = lang === "zh" ? "zh-Hans" : "en";
  }, [lang]);

  const value = useMemo(() => {
    /** @param {string} k @returns {string} */
    function t(k) {
      const v = STR[k];
      return v ? v[lang === "en" ? 0 : 1] : k;
    }
    function nOf(n, key) {
      if (lang !== "en") return t(key);
      return n === 1 && SINGULARS[key] ? t(SINGULARS[key]) : t(key);
    }
    function nameOf(it) {
      return lang === "en" ? it.name : it.nameZh || it.name;
    }
    return { lang, setLang, t, nOf, nameOf };
  }, [lang]);
  return value;
}

export function useI18n() {
  const ctx = useContext(I18nCtx);
  if (!ctx) throw new Error("useI18n must be used within I18nProvider");
  return ctx;
}

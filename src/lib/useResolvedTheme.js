import { useEffect, useState } from "react";
import { normalizeTheme } from "./constants";

function prefersDark() {
  return typeof window !== "undefined"
    && window.matchMedia
    && window.matchMedia("(prefers-color-scheme: dark)").matches;
}

// "system" isn't a real data-theme value — it means "whichever of Light or
// Dark matches the OS right now," and stays live if the OS preference
// changes while the app is open. Anything else (light, dark) passes
// through, under its current name.
export function useResolvedTheme(savedTheme) {
  const themeId = normalizeTheme(savedTheme);
  const [dark, setDark] = useState(prefersDark);

  useEffect(() => {
    if (themeId !== "system" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e) => setDark(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [themeId]);

  if (themeId !== "system") return themeId;
  return dark ? "dark" : "light";
}

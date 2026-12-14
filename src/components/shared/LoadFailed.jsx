import { useI18n } from "../../i18n/I18nContext";

// Shown where something from the server couldn't be loaded, so a dropped
// connection reads as one, instead of as "nobody here" or "no results".
export default function LoadFailed({ onRetry }) {
  const { t } = useI18n();
  return (
    <div className="load-failed" role="alert">
      <div className="sub">{t("loadFailed")}</div>
      <button type="button" className="btn2" onClick={onRetry}>{t("tryAgain")}</button>
    </div>
  );
}

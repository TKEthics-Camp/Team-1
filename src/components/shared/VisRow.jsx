import { useI18n } from "../../i18n/I18nContext";
import { useAuth } from "../../store/AuthContext";
import { useConsentStatus } from "../../lib/useConsentStatus";
import Icon from "./Icon";

// Private / Public choice, shared by journal entries and photos — what it
// actually does differs by caller. A journal entry's flag really is synced
// and enforced server-side (see entries_select in the migrations): once an
// account is discoverable, its public entries are visible to others. A
// photo's flag works the same way, through photos_select and the storage
// policy on its file.
//
// Not offered at all to an account under a no-sharing guardian consent: the
// server refuses anything public from it, so a public entry would never
// save there and would sit on this device as unsynced for good.
export default function VisRow({ value, onChange }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const consent = useConsentStatus(user && user.id);
  if (consent && consent.disclosure_locked) return null;
  const options = [
    ["private", "lock", t("visPrivate")],
    ["public", "globe", t("visPublic")],
  ];
  return (
    <div className="field">
      <span className="label">{t("visLabel")}</span>
      <div className="seg">
        {options.map(([key, icon, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={value === key ? "true" : "false"}
            onClick={() => onChange(key)}
            className="btn-with-ico"
          >
            <Icon name={icon} size={15} />
            {label}
          </button>
        ))}
      </div>
      <span className="sub">{t("visNote")}</span>
    </div>
  );
}

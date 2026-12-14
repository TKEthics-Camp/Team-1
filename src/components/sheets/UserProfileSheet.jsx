import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useI18n } from "../../i18n/I18nContext";
import { useUI } from "../../ui/UIContext";
import { pullPublicProfile } from "../../lib/remote";
import LoadFailed from "../shared/LoadFailed";
import { minutesOf, fmtHours } from "../../lib/derived";
import { treeStage } from "../../lib/tree";
import Sheet from "../shared/Sheet";
import Tree from "../shared/Tree";
import PersonAvatar from "../shared/PersonAvatar";
import ReportMenu from "../shared/ReportMenu";

// Tap a search result: their public trees only (interests_select's own RLS
// gate) — tapping one of those trees opens a read-only view of its public
// photos and journal, and there's still no way to message them — same
// hands-off rule as the fake classmate sheet.
export default function UserProfileSheet({ userId, displayName, accountType, avatar }) {
  const { t, nameOf } = useI18n();
  const { closeSheet } = useUI();
  const navigate = useNavigate();
  const location = useLocation();
  const [state, setState] = useState(/** @type {{ loading: boolean, interests: any[], entries: any[], photos: any[], failed?: boolean }} */ ({ loading: true, interests: [], entries: [], photos: [] }));
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    // An org account never has hobbies of its own — skip the fetch and the
    // "no public trees" empty state that would otherwise always show for one.
    if (accountType === "org") { setState({ loading: false, interests: [], entries: [], photos: [] }); return; }
    let cancelled = false;
    setState({ loading: true, interests: [], entries: [], photos: [] });
    pullPublicProfile(userId).then((garden) => {
      if (cancelled) return;
      setState(garden ? { loading: false, ...garden } : { loading: false, interests: [], entries: [], photos: [], failed: true });
    });
    return () => { cancelled = true; };
  }, [userId, accountType, attempt]);

  const { loading, interests, entries, photos, failed } = state;

  // Carries what's needed to reopen this exact sheet if the user backs out
  // of the hobby they're about to open — see PublicInterestScreen's back
  // arrow and RoutedShell's openUserProfile handling in App.jsx. "from" is
  // wherever this sheet is currently sitting on top of (Explore, Home...),
  // since a sheet never changes the URL underneath it.
  function openInterest(interestId) {
    closeSheet();
    navigate(`/user/${userId}/interest/${interestId}`, {
      state: { reopenUserProfile: { userId, displayName, accountType, avatar }, from: location.pathname },
    });
  }

  return (
    <Sheet onClose={closeSheet}>
      <div className="row" style={{ gap: 12 }}>
        <PersonAvatar avatar={avatar} size={46} />
        <div className="grow">
          <h2>{displayName || t("someone")}</h2>
          {accountType === "org" && <div className="sub">{t("searchUsersOrg")}</div>}
        </div>
        {/* Reporting a person, rather than one thing they posted — the case
            the reports table's "user" target_type exists for, and the only
            one a child has when it's the account itself that's the problem.
            Blocking closes the sheet: their trees are about to stop being
            visible, so leaving it open would just empty itself out. */}
        <ReportMenu
          targetType="user"
          targetId={userId}
          authorId={userId}
          onBlocked={closeSheet}
        />
      </div>

      {loading ? (
        <div className="sub">{t("profileLoading")}</div>
      ) : accountType === "org" ? null : failed ? (
        <LoadFailed onRetry={() => setAttempt((n) => n + 1)} />
      ) : interests.length === 0 ? (
        <div className="sub">{t("profileNoPublicTrees")}</div>
      ) : (
        <div className="ideas">
          {interests.map((it) => {
            const minutes = minutesOf(entries, it.id);
            // Their public photos count toward the stage, the same as on the
            // tree's own page. Health isn't judged from here — only the
            // public part of someone's activity is visible — so it's drawn
            // healthy.
            const stage = treeStage(it, entries, photos);
            return (
              <div
                className="idea"
                key={it.id}
                role="button"
                tabIndex={0}
                style={{ cursor: "pointer" }}
                onClick={() => openInterest(it.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") openInterest(it.id);
                }}
              >
                <div style={{ flex: "none" }}>
                  <Tree interest={it} size={46} stage={stage} health="healthy" />
                </div>
                <div className="grow">
                  <div className="idea-nm">{nameOf(it)}</div>
                  <div className="idea-cat">{fmtHours(minutes)}</div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <button className="btn2" onClick={closeSheet}>{t("close")}</button>
    </Sheet>
  );
}

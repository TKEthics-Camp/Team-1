import { useUI } from "../../ui/UIContext";
import EntrySheet from "./EntrySheet";
import PhotoSheet from "./PhotoSheet";
import TreeSheet from "./TreeSheet";
import StudentSheet from "./StudentSheet";
import UserProfileSheet from "./UserProfileSheet";
import IdeaSheet from "./IdeaSheet";
import JoinClassSheet from "./JoinClassSheet";
import AvatarSheet from "./AvatarSheet";
import YearReviewSheet from "./YearReviewSheet";
import BadgesSheet from "./BadgesSheet";
import RecentlyDeletedSheet from "./RecentlyDeletedSheet";
import MemoriesSheet from "./MemoriesSheet";
import UsernameSheet from "./UsernameSheet";
import WatchingSheet from "./WatchingSheet";
import PasswordSheet from "./PasswordSheet";
import RecoveryCodeSheet from "./RecoveryCodeSheet";

export default function SheetHost() {
  const { sheet } = useUI();
  if (!sheet) return null;
  if (sheet.type === "entry") return <EntrySheet interestId={sheet.id} entryId={sheet.entryId} minutes={sheet.minutes} />;
  if (sheet.type === "photo") return <PhotoSheet interestId={sheet.id} />;
  if (sheet.type === "tree") return <TreeSheet key={sheet.id || "new"} interestId={sheet.id} preset={sheet.preset} />;
  if (sheet.type === "student") return <StudentSheet student={sheet.student} />;
  if (sheet.type === "userProfile") {
    return <UserProfileSheet userId={sheet.userId} displayName={sheet.displayName} accountType={sheet.accountType} avatar={sheet.avatar} />;
  }
  if (sheet.type === "idea") return <IdeaSheet idea={sheet.idea} />;
  if (sheet.type === "joinClass") return <JoinClassSheet />;
  if (sheet.type === "avatar") return <AvatarSheet />;
  if (sheet.type === "yearReview") return <YearReviewSheet />;
  if (sheet.type === "badges") return <BadgesSheet />;
  if (sheet.type === "trash") return <RecentlyDeletedSheet />;
  if (sheet.type === "memories") return <MemoriesSheet />;
  if (sheet.type === "username") return <UsernameSheet />;
  if (sheet.type === "watching") return <WatchingSheet />;
  if (sheet.type === "password") return <PasswordSheet />;
  if (sheet.type === "recovery") return <RecoveryCodeSheet />;
  return null;
}

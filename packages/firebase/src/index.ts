export {
  initFirebase,
  getFirebaseAuth,
  getFirebaseDb,
  getFirebaseStorage,
  isFirebaseConfigured,
  type FirebaseConfig,
  type InitFirebaseOptions,
} from "./config.js";

export {
  signIn,
  signUp,
  signOut,
  subscribeToAuth,
  getCurrentUser,
  type User,
} from "./auth.js";

export {
  createNote,
  updateNote,
  updateNoteSortOrder,
  softDeleteNote,
  subscribeToNotes,
  fetchNotesOnce,
  type SnapshotMeta,
} from "./notes.js";

export {
  createFolder,
  updateFolder,
  softDeleteFolder,
  subscribeToFolders,
} from "./folders.js";

export {
  getUserSettings,
  saveUserSettings,
  subscribeToUserSettings,
} from "./settings.js";

export { uploadNoteImage } from "./storage.js";

export {
  createHabit,
  updateHabit,
  softDeleteHabit,
  subscribeToHabits,
  setHabitCheckIn,
  subscribeToHabitCheckIns,
} from "./habits.js";

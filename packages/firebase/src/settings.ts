import { doc, getDoc, setDoc, onSnapshot, type Unsubscribe } from "firebase/firestore";
import type { UserSettings, Theme } from "@notetaker/shared";
import { getFirebaseDb } from "./config.js";

const SETTINGS = "userSettings";

const defaults: UserSettings = {
  theme: "dark",
};

export async function getUserSettings(userId: string): Promise<UserSettings> {
  const snap = await getDoc(doc(getFirebaseDb(), SETTINGS, userId));
  if (!snap.exists()) return { ...defaults };
  const data = snap.data();
  return {
    theme: (data.theme as Theme) ?? "dark",
    defaultSttModel: data.defaultSttModel as string | undefined,
    defaultLlmModel: data.defaultLlmModel as string | undefined,
  };
}

export async function saveUserSettings(
  userId: string,
  settings: Partial<UserSettings>,
): Promise<void> {
  await setDoc(doc(getFirebaseDb(), SETTINGS, userId), settings, { merge: true });
}

export function subscribeToUserSettings(
  userId: string,
  callback: (settings: UserSettings) => void,
): Unsubscribe {
  return onSnapshot(doc(getFirebaseDb(), SETTINGS, userId), (snap) => {
    if (!snap.exists()) {
      callback({ ...defaults });
      return;
    }
    const data = snap.data();
    callback({
      theme: (data.theme as Theme) ?? "dark",
      defaultSttModel: data.defaultSttModel as string | undefined,
      defaultLlmModel: data.defaultLlmModel as string | undefined,
    });
  });
}

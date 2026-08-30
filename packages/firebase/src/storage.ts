import { newId } from "@notetaker/shared";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { getFirebaseStorage } from "./config.js";

function extFromMime(mime: string): string {
  const map: Record<string, string> = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
    "image/gif": "gif",
    "image/webp": "webp",
    "image/svg+xml": "svg",
  };
  return map[mime] ?? "bin";
}

export async function uploadNoteImage(
  userId: string,
  noteId: string,
  file: Blob,
  opts?: { fileName?: string; contentType?: string },
): Promise<string> {
  const contentType = opts?.contentType ?? file.type ?? "application/octet-stream";
  const ext = opts?.fileName?.split(".").pop() ?? extFromMime(contentType);
  const imageId = newId();
  const path = `note-images/${userId}/${noteId}/${imageId}.${ext}`;
  const storageRef = ref(getFirebaseStorage(), path);
  await uploadBytes(storageRef, file, { contentType });
  return getDownloadURL(storageRef);
}

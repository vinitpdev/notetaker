import { newId, type Folder } from "@notetaker/shared";

const STORAGE_KEY = "notetaker.local.folders";

function load(): Folder[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Folder[];
    return parsed.map((f) => ({
      ...f,
      parentId: f.parentId ?? null,
      createdAt: new Date(f.createdAt),
      updatedAt: new Date(f.updatedAt),
    }));
  } catch {
    return [];
  }
}

function save(folders: Folder[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(folders));
}

export function listLocalFolders(): Folder[] {
  return load()
    .filter((f) => !f.isDeleted)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function createLocalFolder(opts?: {
  id?: string;
  name?: string;
  parentId?: string | null;
  userId?: string;
}): Folder {
  const now = new Date();
  const folder: Folder = {
    id: opts?.id ?? newId(),
    userId: opts?.userId ?? "local",
    name: opts?.name ?? "New folder",
    parentId: opts?.parentId ?? null,
    createdAt: now,
    updatedAt: now,
    isDeleted: false,
  };
  const folders = load();
  folders.push(folder);
  save(folders);
  return folder;
}

export function updateLocalFolder(
  id: string,
  patch: { name?: string; parentId?: string | null; isDeleted?: boolean },
): void {
  const folders = load();
  const idx = folders.findIndex((f) => f.id === id);
  if (idx === -1) return;
  folders[idx] = {
    ...folders[idx]!,
    ...patch,
    updatedAt: new Date(),
  };
  save(folders);
}

export function deleteLocalFolder(id: string): void {
  updateLocalFolder(id, { isDeleted: true });
}

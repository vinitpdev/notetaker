/**
 * MongoDB storage. Notes, folders, habits and check-ins each get a collection of
 * { _id, rev, doc }; images go to GridFS, so the container needs no disk.
 *
 * Works on a standalone server (no transactions). Run one app instance per database:
 * edits are ordered and announced to open browsers within the process.
 */
import { randomBytes } from "node:crypto";
import { finished } from "node:stream/promises";
import { Binary, GridFSBucket, MongoClient } from "mongodb";

const KINDS = ["notes", "folders", "habits", "checkins"];

export async function openMongoStorage(uri) {
  const client = new MongoClient(uri, {
    appName: "my-notes",
    serverSelectionTimeoutMS: 10_000,
    ignoreUndefined: true,
  });
  try {
    await client.connect();
    return await open(client);
  } catch (error) {
    await client.close();
    throw new Error(`Couldn’t open MongoDB: ${error.message}`, { cause: error });
  }
}

async function open(client) {
  const db = client.db();
  const items = Object.fromEntries(KINDS.map((kind) => [kind, db.collection(kind)]));
  const meta = db.collection("meta");
  const writes = db.collection("writes");
  const images = new GridFSBucket(db, { bucketName: "images" });

  await Promise.all([
    ...KINDS.map((kind) => items[kind].createIndex({ rev: 1 })),
    writes.createIndex({ at: 1 }, { expireAfterSeconds: 90 * 86_400 }),
  ]);
  await meta.updateOne(
    { _id: "session" },
    { $setOnInsert: { key: new Binary(randomBytes(32)) } },
    { upsert: true },
  );
  const secret = Buffer.from((await meta.findOne({ _id: "session" })).key.buffer);

  // Highest revision whose item is stored. The counter runs ahead of it during a write,
  // and reporting that would let a browser skip the item.
  let stored = (await meta.findOne({ _id: "rev" }))?.value ?? 0;

  return {
    name: "MongoDB",
    secret,
    rev: () => stored,
    applied: async (id) => Boolean(await writes.findOne({ _id: id })),
    changes: async (rev) => {
      const lists = await Promise.all(
        KINDS.map(async (kind) =>
          (await items[kind].find({ rev: { $gt: rev } }).toArray()).map((r) => ({
            kind,
            id: r._id,
            rev: r.rev,
            doc: r.doc,
          })),
        ),
      );
      return lists.flat().sort((a, b) => a.rev - b.rev);
    },
    get: async (kind, id) => (await items[kind].findOne({ _id: id }))?.doc ?? null,
    put: async (kind, id, doc, writeId) => {
      const { value: rev } = await meta.findOneAndUpdate(
        { _id: "rev" },
        { $inc: { value: 1 } },
        { upsert: true, returnDocument: "after" },
      );
      await items[kind].replaceOne({ _id: id }, { rev, doc }, { upsert: true });
      stored = Math.max(stored, rev);
      // Recorded second: if this is lost, resending applies the same edit again, harmlessly.
      if (writeId) {
        await writes.updateOne({ _id: writeId }, { $set: { at: new Date() } }, { upsert: true });
      }
      return rev;
    },
    saveFile: async (name, body) => {
      const upload = images.openUploadStream(name);
      upload.end(body);
      await finished(upload);
    },
    openFile: async (name) => {
      const [file] = await images.find({ filename: name }).limit(1).toArray();
      return file && { size: file.length, stream: () => images.openDownloadStream(file._id) };
    },
    close: () => client.close(),
  };
}

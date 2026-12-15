"use strict";

const DEFAULTS = {
  FilePath: "",
  WatchedFolders: [], // empty = all folders
  DeleteOnRead: true,
  Exports: {}, // headerMessageId -> { dir, name } of the exported file
};

const folderKey = (folder) => `${folder.accountId}:${folder.path}`;

async function getSettings() {
  const s = await browser.storage.local.get(DEFAULTS);
  return {
    filePath: (s.FilePath || "").trim(),
    watchedFolders: s.WatchedFolders || [],
    deleteOnRead: s.DeleteOnRead !== false,
  };
}

// Serialise read-modify-write access to the Exports map.
let exportsLock = Promise.resolve();
function withExports(fn) {
  const run = exportsLock.then(async () => {
    const { Exports } = await browser.storage.local.get({ Exports: {} });
    const result = await fn(Exports);
    await browser.storage.local.set({ Exports });
    return result;
  });
  exportsLock = run.catch(() => {});
  return run;
}

// Entries are { dir, name }; older builds stored the full path as a string.
function normalizeEntry(entry) {
  if (entry && typeof entry === "object" && entry.dir && entry.name) return entry;
  if (typeof entry === "string") {
    const i = Math.max(entry.lastIndexOf("/"), entry.lastIndexOf("\\"));
    if (i > 0 && i < entry.length - 1) {
      return { dir: entry.slice(0, i), name: entry.slice(i + 1) };
    }
  }
  return null;
}

// Find the first part of the given content type that has a body.
function findPart(part, contentType) {
  if (part.contentType === contentType && typeof part.body === "string") {
    return part.body;
  }
  for (const sub of part.parts || []) {
    const found = findPart(sub, contentType);
    if (found !== null) return found;
  }
  return null;
}

function htmlToText(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script, style").forEach((n) => n.remove());
  return (doc.body.innerText || doc.body.textContent || "").trim();
}

async function getBodyText(messageId) {
  const full = await browser.messages.getFull(messageId);
  const plain = findPart(full, "text/plain");
  if (plain !== null) return plain;
  const html = findPart(full, "text/html");
  if (html !== null) return htmlToText(html);
  return "";
}

function safeFileName(subject) {
  const cleaned = (subject || "")
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, "_")
    .trim()
    .slice(0, 100);
  return cleaned || "no-subject";
}

function timestampPrefix(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(
    d.getHours()
  )}${p(d.getMinutes())}`;
}

// <YYYYMMDDHHMM>-<subject>.txt; a -2, -3, ... suffix is appended only when
// a file with that name already exists in the export directory.
async function uniqueFileName(subject, dir) {
  const base = `${timestampPrefix(new Date())}-${safeFileName(subject)}`;
  let name = `${base}.txt`;
  let n = 2;
  while (await browser.BodyExport.fileExists(dir, name)) {
    name = `${base}-${n}.txt`;
    n++;
  }
  return name;
}

async function notify(title, message) {
  try {
    await browser.notifications.create({ type: "basic", title, message });
  } catch (e) {
    console.error(title, message, e);
  }
}

async function handleNewMessage(message, settings) {
  // Skip mail that already arrived as read (e.g. synced from the server)
  // so a re-sync does not export it twice.
  if (message.read) return;
  if (!settings.filePath) return;

  if (!(await browser.BodyExport.dirExists(settings.filePath))) {
    await notify(
      browser.i18n.getMessage("extensionName"),
      browser.i18n.getMessage("dirCheck")
    );
    return;
  }

  const body = await getBodyText(message.id);
  const name = await uniqueFileName(message.subject, settings.filePath);
  await browser.BodyExport.writeTextFile(settings.filePath, name, body);

  // headerMessageId is stable across moves and compaction, unlike message.id.
  if (settings.deleteOnRead && message.headerMessageId) {
    await withExports((exp) => {
      exp[message.headerMessageId] = { dir: settings.filePath, name };
    });
  }
  // Messages are intentionally left unread after export; the user marking
  // one read later is what triggers deletion of its file.
  await browser.messages.update(message.id, { read: false });
}

browser.messages.onNewMailReceived.addListener(async (folder, messageList) => {
  try {
    const settings = await getSettings();
    if (!settings.filePath) return;
    if (
      settings.watchedFolders.length &&
      !settings.watchedFolders.includes(folderKey(folder))
    ) {
      return;
    }

    let page = messageList;
    while (true) {
      for (const message of page.messages) {
        try {
          await handleNewMessage(message, settings);
        } catch (e) {
          console.error("Autoexport failed for message", message.id, e);
        }
      }
      if (!page.id) break;
      page = await browser.messages.continueList(page.id);
      if (!page.messages.length) break;
    }
  } catch (e) {
    console.error("Autoexport error", e);
  }
});

// Delete the exported file belonging to a message and forget its entry.
async function deleteExport(message, what) {
  if (!message.headerMessageId) return;
  await withExports(async (exp) => {
    const entry = normalizeEntry(exp[message.headerMessageId]);
    if (!entry) {
      delete exp[message.headerMessageId];
      return;
    }
    await browser.BodyExport.deleteFile(entry.dir, entry.name);
    delete exp[message.headerMessageId];
  });
}

// Delete the exported file as soon as the user marks the message as read.
browser.messages.onUpdated.addListener(async (message, changed) => {
  if (changed.read !== true) return;
  try {
    const settings = await getSettings();
    if (!settings.deleteOnRead) return;
    await deleteExport(message, "read");
  } catch (e) {
    console.error("Delete-on-read failed for", message.headerMessageId, e);
  }
});

// A deleted message may never have been marked read, so onUpdated never
// fires for it; delete its exported file here instead.
browser.messages.onDeleted.addListener(async (deletedMessages) => {
  try {
    const settings = await getSettings();
    if (!settings.deleteOnRead) return;
    for (const message of deletedMessages) {
      try {
        await deleteExport(message, "deleted");
      } catch (e) {
        console.error("Delete-on-delete failed for", message.headerMessageId, e);
      }
    }
  } catch (e) {
    console.error("Delete-on-delete failed", e);
  }
});

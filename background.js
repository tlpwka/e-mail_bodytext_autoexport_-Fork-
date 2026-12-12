"use strict";

const DEFAULTS = {
  FilePath: "",
  WatchedFolders: [], // empty = all folders
  DeleteOnRead: true,
  Exports: {}, // headerMessageId -> exported file path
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
  // Subjects can contain characters that are invalid in file names.
  return subject.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_");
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
  const fileName = `${safeFileName(message.subject)}-${Date.now()}.txt`;
  const fullPath = await browser.BodyExport.writeTextFile(
    settings.filePath,
    fileName,
    body
  );

  // headerMessageId is stable across moves and compaction, unlike message.id.
  if (settings.deleteOnRead && message.headerMessageId) {
    await withExports((exp) => {
      exp[message.headerMessageId] = fullPath;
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

// Delete the exported file as soon as the user marks the message as read.
browser.messages.onUpdated.addListener(async (message, changed) => {
  if (changed.read !== true || !message.headerMessageId) return;
  try {
    const settings = await getSettings();
    if (!settings.deleteOnRead) return;
    await withExports(async (exp) => {
      const path = exp[message.headerMessageId];
      if (!path) return;
      await browser.BodyExport.deleteFile(settings.filePath, path);
      delete exp[message.headerMessageId];
    });
  } catch (e) {
    console.error("Delete-on-read failed for", message.headerMessageId, e);
  }
});

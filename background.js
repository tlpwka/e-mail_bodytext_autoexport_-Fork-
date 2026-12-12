"use strict";

const DEFAULTS = { FilePath: "", FolderName: "", DeleteOnRead: true };

// The messaging API has no "marked read" event, so exported messages are
// checked on a timer.
const POLL_INTERVAL_MS = 30000;

async function getSettings() {
  const stored = await browser.storage.local.get(DEFAULTS);
  return {
    filePath: (stored.FilePath || "").trim(),
    folders: (stored.FolderName || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    deleteOnRead: stored.DeleteOnRead !== false,
  };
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
    await browser.notifications.create({
      type: "basic",
      title,
      message,
    });
  } catch (e) {
    console.error(title, message, e);
  }
}

// Remember which exported file belongs to which message so it can be
// deleted once the user marks the message as read.
async function rememberExport(messageId, fileName) {
  const { ExportMap = {} } = await browser.storage.local.get({ ExportMap: {} });
  ExportMap[String(messageId)] = fileName;
  await browser.storage.local.set({ ExportMap });
}

async function handleMessage(message, settings) {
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
  await browser.BodyExport.writeTextFile(settings.filePath, fileName, body);
  await rememberExport(message.id, fileName);
  // Messages are intentionally left unread after export.
  await browser.messages.update(message.id, { read: false });
}

// Poll tracked messages; delete the exported file of every message that
// has been marked as read in Thunderbird.
async function deleteReadExports() {
  const settings = await getSettings();
  if (!settings.deleteOnRead || !settings.filePath) return;

  const { ExportMap = {} } = await browser.storage.local.get({ ExportMap: {} });
  let changed = false;
  for (const [messageId, fileName] of Object.entries(ExportMap)) {
    try {
      const header = await browser.messages.get(Number(messageId));
      if (header && header.read) {
        await browser.BodyExport.deleteFile(settings.filePath, fileName);
        delete ExportMap[messageId];
        changed = true;
      }
    } catch (e) {
      // The message may have been deleted or moved; keep the mapping and
      // retry on the next round.
      console.error("Read-check failed for message", messageId, e);
    }
  }
  if (changed) await browser.storage.local.set({ ExportMap });
}

setInterval(
  () => deleteReadExports().catch((e) => console.error("Read-check error", e)),
  POLL_INTERVAL_MS
);

browser.messages.onNewMailReceived.addListener(async (folder, messageList) => {
  try {
    const settings = await getSettings();
    if (!settings.filePath) return;
    if (
      settings.folders.length &&
      !settings.folders.includes(folder.name) &&
      !settings.folders.includes(folder.path)
    ) {
      return;
    }

    let page = messageList;
    while (true) {
      for (const message of page.messages) {
        try {
          await handleMessage(message, settings);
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

"use strict";

const DEFAULTS = { FilePath: "", SubjectTitle: "" };

async function getSettings() {
  const stored = await browser.storage.local.get(DEFAULTS);
  return {
    filePath: (stored.FilePath || "").trim(),
    subjects: (stored.SubjectTitle || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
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

async function handleMessage(message, settings) {
  if (message.read) return;
  if (!settings.subjects.includes(message.subject)) return;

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
  await browser.messages.update(message.id, { read: true });
}

browser.messages.onNewMailReceived.addListener(async (folder, messageList) => {
  try {
    const settings = await getSettings();
    if (!settings.subjects.length) return;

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

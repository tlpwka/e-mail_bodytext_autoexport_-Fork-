"use strict";

const pathInput = document.getElementById("txtPath");
const folderInput = document.getElementById("txtFolder");
const deleteCheck = document.getElementById("chkDeleteOnRead");
const status = document.getElementById("status");

for (const el of document.querySelectorAll("[data-i18n]")) {
  el.textContent = browser.i18n.getMessage(el.dataset.i18n);
}

async function load() {
  const s = await browser.storage.local.get({ FilePath: "", FolderName: "", DeleteOnRead: true });
  pathInput.value = s.FilePath;
  folderInput.value = s.FolderName;
  deleteCheck.checked = s.DeleteOnRead !== false;
}

async function checkPath() {
  const path = pathInput.value.trim();
  if (path && !(await browser.BodyExport.dirExists(path))) {
    status.textContent = browser.i18n.getMessage("dirCheck");
    status.className = "error";
  } else {
    status.textContent = "";
    status.className = "";
  }
}

pathInput.addEventListener("change", async () => {
  await browser.storage.local.set({ FilePath: pathInput.value.trim() });
  await checkPath();
});

folderInput.addEventListener("change", async () => {
  await browser.storage.local.set({ FolderName: folderInput.value });
});

deleteCheck.addEventListener("change", async () => {
  await browser.storage.local.set({ DeleteOnRead: deleteCheck.checked });
});

load().then(checkPath);

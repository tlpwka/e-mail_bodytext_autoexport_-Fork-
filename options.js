"use strict";

const pathInput = document.getElementById("txtPath");
const deleteBox = document.getElementById("chkDeleteOnRead");
const foldersDiv = document.getElementById("folders");
const status = document.getElementById("status");

for (const el of document.querySelectorAll("[data-i18n]")) {
  el.textContent = browser.i18n.getMessage(el.dataset.i18n);
}

const folderKey = (f) => `${f.accountId}:${f.path}`;

async function saveFolders() {
  const keys = [...foldersDiv.querySelectorAll("input:checked")].map(
    (i) => i.dataset.key
  );
  await browser.storage.local.set({ WatchedFolders: keys });
}

async function addFolders(folders, depth, selected) {
  for (const f of folders) {
    const label = document.createElement("label");
    label.style.paddingLeft = `${depth * 16}px`;
    const box = document.createElement("input");
    box.type = "checkbox";
    box.dataset.key = folderKey(f);
    box.checked = selected.includes(box.dataset.key);
    box.addEventListener("change", saveFolders);
    label.append(box, " ", f.name);
    foldersDiv.append(label);

    const children =
      f.subFolders ?? (await browser.folders.getSubFolders(f, false));
    await addFolders(children, depth + 1, selected);
  }
}

async function buildFolderList(selected) {
  foldersDiv.textContent = "";
  for (const account of await browser.accounts.list()) {
    const head = document.createElement("div");
    head.className = "acct";
    head.textContent = account.name;
    foldersDiv.append(head);
    try {
      const subs = await browser.folders.getSubFolders(
        account.rootFolder || account,
        true
      );
      await addFolders(subs, 1, selected);
    } catch (e) {
      console.error("Could not list folders for", account.name, e);
    }
  }
}

async function load() {
  const s = await browser.storage.local.get({
    FilePath: "",
    WatchedFolders: [],
    DeleteOnRead: true,
  });
  pathInput.value = s.FilePath;
  deleteBox.checked = s.DeleteOnRead !== false;
  await buildFolderList(s.WatchedFolders);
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

deleteBox.addEventListener("change", () =>
  browser.storage.local.set({ DeleteOnRead: deleteBox.checked })
);

load().then(checkPath);

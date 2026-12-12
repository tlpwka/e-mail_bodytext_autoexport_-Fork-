"use strict";

const pathInput = document.getElementById("txtPath");
const deleteBox = document.getElementById("chkDeleteOnRead");
const foldersDiv = document.getElementById("folders");
const status = document.getElementById("status");

for (const el of document.querySelectorAll("[data-i18n]")) {
  el.textContent = browser.i18n.getMessage(el.dataset.i18n);
}

const folderKey = (f) => `${f.accountId}:${f.path}`;

function showFolderError(text) {
  const div = document.createElement("div");
  div.className = "error";
  div.style.color = "#c00";
  div.textContent = text;
  foldersDiv.append(div);
}

async function saveFolders() {
  const keys = [...foldersDiv.querySelectorAll("input:checked")].map(
    (i) => i.dataset.key
  );
  await browser.storage.local.set({ WatchedFolders: keys });
}

async function addFolder(folder, depth, selected) {
  const label = document.createElement("label");
  label.style.paddingLeft = `${depth * 16}px`;
  const box = document.createElement("input");
  box.type = "checkbox";
  box.dataset.key = folderKey(folder);
  box.checked = selected.includes(box.dataset.key);
  box.addEventListener("change", saveFolders);
  label.append(box, " ", folder.name);
  foldersDiv.append(label);

  // Real Folder objects never carry subFolders; children must be fetched
  // one level at a time, then we recurse into each child.
  let children = [];
  try {
    children = await browser.folders.getSubFolders(folder.id ?? folder, false);
  } catch (e) {
    console.error("Could not list subfolders of", folder.path, e);
  }
  for (const child of children) {
    await addFolder(child, depth + 1, selected);
  }
}

async function buildFolderList(selected) {
  foldersDiv.textContent = "";
  let accounts = [];
  try {
    accounts = await browser.accounts.list();
  } catch (e) {
    console.error("accounts.list failed", e);
    showFolderError(`accounts.list: ${e.message}`);
    return;
  }

  for (const account of accounts) {
    const head = document.createElement("div");
    head.className = "acct";
    head.textContent = account.name;
    foldersDiv.append(head);

    try {
      // Manifest V3: accounts expose rootFolder; account.folders may be absent.
      const root = account.rootFolder;
      const tops = root
        ? await browser.folders.getSubFolders(root.id ?? root, false)
        : account.folders || [];
      for (const top of tops) {
        await addFolder(top, 1, selected);
      }
    } catch (e) {
      console.error("Could not list folders for", account.name, e);
      showFolderError(`${account.name}: ${e.message}`);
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

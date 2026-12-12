"use strict";

const pathInput = document.getElementById("txtPath");
const subjectInput = document.getElementById("txtSubject");
const status = document.getElementById("status");

for (const el of document.querySelectorAll("[data-i18n]")) {
  el.textContent = browser.i18n.getMessage(el.dataset.i18n);
}

async function load() {
  const s = await browser.storage.local.get({ FilePath: "", SubjectTitle: "" });
  pathInput.value = s.FilePath;
  subjectInput.value = s.SubjectTitle;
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

subjectInput.addEventListener("change", async () => {
  await browser.storage.local.set({ SubjectTitle: subjectInput.value });
});

load().then(checkPath);

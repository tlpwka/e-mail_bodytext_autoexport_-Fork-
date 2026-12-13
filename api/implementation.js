/* global ExtensionAPI, IOUtils, PathUtils, ChromeUtils */
"use strict";

var { ExtensionUtils } = ChromeUtils.importESModule(
  "resource://gre/modules/ExtensionUtils.sys.mjs"
);
const { ExtensionError } = ExtensionUtils;

// Only a bare file name is accepted, so nothing can escape the export directory.
function checkArgs(dir, fileName) {
  if (!dir) throw new ExtensionError("dir must not be empty");
  if (
    !fileName ||
    fileName === "." ||
    fileName === ".." ||
    /[\\/\x00]/.test(fileName)
  ) {
    throw new ExtensionError("fileName must be a plain file name");
  }
}

this.BodyExport = class extends ExtensionAPI {
  getAPI(context) {
    return {
      BodyExport: {
        async dirExists(path) {
          try {
            if (!path) return false;
            const info = await IOUtils.stat(path);
            return info.type === "directory";
          } catch (e) {
            return false;
          }
        },

        async fileExists(dir, fileName) {
          checkArgs(dir, fileName);
          try {
            const info = await IOUtils.stat(PathUtils.join(dir, fileName));
            return info.type === "file";
          } catch (e) {
            return false;
          }
        },

        async writeTextFile(dir, fileName, text) {
          checkArgs(dir, fileName);
          const fullPath = PathUtils.join(dir, fileName);
          await IOUtils.writeUTF8(fullPath, text);
          return fullPath;
        },

        async deleteFile(dir, fileName) {
          checkArgs(dir, fileName);
          const fullPath = PathUtils.join(dir, fileName);
          await IOUtils.remove(fullPath, { ignoreAbsent: true, recursive: false });
          return fullPath;
        },
      },
    };
  }
};

/* global ExtensionAPI, IOUtils, PathUtils */
"use strict";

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

        async writeTextFile(dir, fileName, text) {
          // fileName is a bare name; refuse anything that tries to leave the directory.
          if (/[\\/]/.test(fileName)) {
            throw new ExtensionError("fileName must not contain path separators");
          }
          const fullPath = PathUtils.join(dir, fileName);
          await IOUtils.writeUTF8(fullPath, text);
          return fullPath;
        },
      },
    };
  }
};

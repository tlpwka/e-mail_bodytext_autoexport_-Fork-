# E-Mail Bodytext Autoexport (Fork)

A Thunderbird add-on that automatically exports the body text of new e-mails
into a configurable directory, with optional folder filtering and automatic
cleanup when an e-mail is read.

Fork of [Sebastian Rastberger's](https://sebrasoft.ch) original
*E-Mail Bodytext Autoexport*, rebranded and extended. It installs and runs
completely independently of the original (separate add-on ID).

## Features

- **Auto-export**: every newly arriving e-mail's body is written as a plain
  text file named `<YYYYMMDDHHMM>-<subject>[-N].txt` (local time; `-N` only
  when a same-minute file already exists, HTML messages converted to text).
  No subject filtering — all e-mails are exported.
- **Messages stay unread**: exported messages are explicitly set back to
  unread.
  - ToDo: add setting
- **Delete on read**: when you mark an exported e-mail as read in Thunderbird,
  its exported file is deleted immediately (event-driven, no polling).
  Deleted e-mails are cleaned up too, whether or not they were ever read.
  - ToDo: add setting (fix it)
- **Folder filter**: optionally restrict exporting to selected folders via a
  checkbox tree (all accounts, all subfolders). Leave everything unchecked to
  export from every folder.

## Settings

| Setting | Description |
|---|---|
| Save path | Directory the `.txt` files are written to. Must exist. |
| Delete on read | Delete the exported file when the e-mail is marked as read (default: on). |
| Folders | Optional whitelist of folders to export from (checkbox tree). |

## Installation (development build)

The add-on uses an unsigned custom API, so it requires **Thunderbird Developer
Edition or Nightly** with `xpinstall.signatures.required = false` set in
`about:config`.

```bash
git clone -b main http://192.168.1.98:3002/forgejo_user/export_text_body
cd export_text_body
zip -r ../export_text_body-fork-v2.3.xpi .
```

Then install the `.xpi` via `about:addons → ⚙ → Install Add-on From File`.

> **Packaging note**: `manifest.json` must sit at the **root** of the zip
> (hence `zip ... .` from inside the repo directory). Zipping the parent
> directory or a Forgejo source archive produces a "does not contain a valid
> manifest" error on install.

## Known shortcomings

- `api/schema.json` must be a JSON **array** of namespaces (`[{...}]`). The
  object form makes Gecko throw `json is not iterable` and
  `browser.BodyExport` is never created. See issue #13.
- The folder tree in the options page needs the `accountsFolders` permission;
  plain `folders` does not exist in Thunderbird's schema.
- `ExtensionError` is not a global in experiment-API contexts; it must be
  imported via `ChromeUtils.importESModule`.

## Requirements

- Thunderbird (Betterbird) 128 up to 155 — Developer Edition/Nightly for
  unsigned installs
- Permissions used: `messagesRead`, `messagesUpdate`, `accountsRead`,
  `accountsFolders`, `storage`, `notifications`

## Version history

- **2.3** — Add-on version bumped to 2.3; supported Thunderbird range widened
  to 128–155 (`strict_max_version` 155.*).
- **2.2** — First version.
# What a license is, and why this project uses MIT (a beginner explanation)

## What is a license?

Code that you write **belongs to you by law, automatically**. Other people may "use, copy, change or redistribute" it only if the owner allows it.
The license (here the `LICENSE` file plus the `"license"` field in `package.json`) is **the permission the owner writes in advance**: what other people may do with the code.
Without a license other people have **no right** to use the code, even when it is visible on GitHub or npm.

## The two options that were considered

| | `MIT` (chosen) | `UNLICENSED` |
| --- | --- | --- |
| In one sentence | "Free to use for anything, you only have to keep the author's name and the license text." | "Nobody may use it except the owner." |
| Can someone install it from npm and use it in their own work? | Yes (commercial work included) | Not legally, even though it can technically be installed |
| Can they modify it or copy it into their own project? | Yes | No |
| What must they do to use it? | Keep the `LICENSE` text | Ask the owner for permission case by case |
| Is the owner liable for bugs? | No ("AS IS", no warranty) | Not stated |
| Good for | Libraries that should be widely used (React, Vue and Tiptap are MIT too) | Company-internal code that is not meant to be shared |

## Things to know before choosing MIT

1. **It cannot be taken back for versions that are already released.** If `0.1.0` is released under MIT, the people who have it can keep using that version even if a later version changes the license.
2. **Others may resell it or build products with it**, as long as they keep the MIT text. The owner cannot forbid that.
3. **The copyright holder** in the `LICENSE` file is currently "AgentT". To use a different name, change the single `Copyright (c) 2026 ...` line.
4. **MIT does not cover things that are bundled from elsewhere.** A font such as TH Sarabun New has its own license. Check the font's terms before you bundle it (see `docs/FONTS.md`).
5. **Dependency licenses.** The Tiptap and ProseMirror packages used by this library are MIT as well, so they can be combined with it. Their notices are in `THIRD_PARTY_LICENSES.md`.

## When is UNLICENSED the right choice?

When the code is **secret or internal only** and nobody else should use it, for example a company-internal package published to a private registry.
(`"private": true` in `package.json` is an extra guard against publishing to the public npm registry by accident.)

## Summary for this project

The package is published on the public npm registry and is meant to be used by other systems, so the license is **MIT**.
If that changes later, edit `LICENSE` and the `"license"` field in `package.json`, and record in `CHANGELOG.md` from which version the license changed.

# The browser version's hosting (WP15.6)

The browser version is the studio's own build, as static files at `app.storystage.org`, in the subdomain's own folder on Bluehost, apart from the WordPress site (decision 0046). It has no Prompter, no key and no dictation (0022, 0060), and no server code.

- **`htaccess`** is uploaded with the build as `.htaccess`, and sets how Apache serves it:
  - cross-origin isolation, for speak line's engine on several threads;
  - the same content security policy as the apps, with nothing remote;
  - the right type for WebAssembly, glTF and the speech files;
  - no folder listings, and nothing starting with a dot;
  - HTTPS only on the real site;
  - caching: the page always fresh, Vite's content-named files kept for a year, and the Backstage and voices for an hour.
- **The `browser` workflow** builds it with the shipped Backstage and speak line's engine, serves it from a real Apache with that file, and checks each rule and the studio itself in Chromium (`hosting.hosting.ts`). It keeps the result as one zip, with its SHA-256, for 90 days. It runs on a release tag, by hand (**Actions › browser › Run workflow**), and on changes to this folder.

## Putting a build on app.storystage.org (the owner)

1. In GitHub, open the **browser** workflow's latest run, for the release you're putting up, and download `storystage-browser-<version>-<commit>` from **Artifacts**. It holds the zip and its `.sha256`.
2. In Bluehost's **File Manager**, open the folder `app.storystage.org` points at (`~/app.storystage.org`). Show hidden files (**Settings › Show Hidden Files**). Leave Bluehost's own `cgi-bin/`, `.well-known/` (the certificate's renewal reads it) and `.ftpquota` where they are.
3. Move everything else into a folder named after its version, outside the subdomain's folder, so it can go back if needed: for example `~/app.storystage.org-0.1.0-fe9c9d1`.
4. Upload the zip into the subdomain's folder, and **Extract** it there. Check `.htaccess` is in the folder, beside `index.html`, `assets/`, `backstage/`, `speech/` and `starters/`. Then delete the zip.
   - The zip is about 620 MB (617 MB on 5 Dec 2026: 6,169 files, 922 MB unpacked), more than the File Manager's 500 MB upload limit. Upload it with FTP (Bluehost's **FTP accounts**), then extract it in the File Manager.
   - While the site is behind the demo password, keep the live `.htaccess` instead of the build's (below).
5. Open `https://app.storystage.org` in Chrome or Edge and check:
   - the studio opens;
   - a speak line plays after its voices download;
   - the Prompter, the key and the microphone buttons aren't there;
   - in the developer tools, `crossOriginIsolated` is `true` on the Console.

   M6's script (`docs/test/M6-distribution.md`) has the rest.

**To go back:** delete the folder's contents (but not Bluehost's own, in step 2), and move the previous version's files back in.

## The demo password (until the launch)

Since 24 Nov 2026 the live site asks for a password ("StoryStage demo", cPanel's **Directory Privacy**), so only the people given it see the studio before the public launch. Its lines are in the live `.htaccess` only, not in this folder's `htaccess`: the build's file followed by these changes.

- At the top, before the build's lines, a block asks for the password, over HTTPS only and not under `/.well-known/`:

  ```apache
  <If "(%{HTTPS} == 'on' || %{HTTP:X-Forwarded-Proto} == 'https') && %{REQUEST_URI} !~ m#^/\.well-known/#">
    AuthType Basic
    AuthName "StoryStage demo"
    AuthUserFile "<the account's home folder>/.htpasswds/app.storystage.org/passwd"
    Require valid-user
  </If>
  ```

- The HTTPS redirect applies to every host, not just `app.storystage.org`, and leaves out `/.well-known/`.
- At the end (added 5 Dec 2026), the dotfile rule comes again. The password block's `Require valid-user` replaces `<FilesMatch "^\.">`'s `Require all denied` for anyone signed in, so without this a signed-in visitor could read `/.htaccess`:

  ```apache
  <If "%{REQUEST_URI} =~ m#/\.(?!well-known/)#">
    Require all denied
  </If>
  ```

So when putting up a build before the launch, keep the live `.htaccess`: move it aside in step 3 and back after step 4. **At the launch,** upload the build's `.htaccess` in its place, and turn the password off in Directory Privacy.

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
   - Keep the live `.htaccess` instead of the build's (below).
5. Open `https://app.storystage.org` in Chrome or Edge and check:
   - the studio opens;
   - a speak line plays after its voices download;
   - the Prompter, the key and the microphone buttons aren't there;
   - in the developer tools, `crossOriginIsolated` is `true` on the Console.

   M6's script (`docs/test/M6-distribution.md`) has the rest.

**To go back:** delete the folder's contents (but not Bluehost's own, in step 2), and move the previous version's files back in.

## The live `.htaccess`

From 24 Nov 2026 the live site asked for a password ("StoryStage demo", cPanel's **Directory Privacy**), so only the people given it saw the studio before the launch. **On 17 Dec 2026 it opened to everyone:** the password block was taken out of the live `.htaccess`, and Directory Privacy shows the folder as not private. A copy of the file with the password is kept in the account's home folder, outside the site.

The live file is the build's `htaccess` with two changes from the demo, which stay:

- The HTTPS redirect applies to every host, not just `app.storystage.org`, and leaves out `/.well-known/`, which the certificate's renewal reads:

  ```apache
  RewriteCond %{HTTPS} !=on
  RewriteCond %{HTTP:X-Forwarded-Proto} !=https
  RewriteCond %{REQUEST_URI} !^/\.well-known/
  RewriteRule ^ https://app.storystage.org%{REQUEST_URI} [R=301,L]
  ```

- At the end, the dotfile rule comes again. It was needed while the password's `Require valid-user` replaced `<FilesMatch "^\.">`'s `Require all denied` for a signed-in visitor, and does no harm now:

  ```apache
  <If "%{REQUEST_URI} =~ m#/\.(?!well-known/)#">
    Require all denied
  </If>
  ```

So when putting up a build, keep the live `.htaccess`: move it aside in step 3 and back after step 4. (`assemble.sh`, in the delta upload, keeps it and checks it unchanged.)

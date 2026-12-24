# KeyPoint

[Open KeyPoint](https://briancasreal-404.github.io/KeyPoint/)

A static personal chat workspace for your own API keys. No shared AI subscription, analytics, proxy or database is bundled. Choose Add API key, select the issuer, paste a key and use Detect. Connect also looks up models when the ID is blank. Check the proposed ID before sending. Listing does not guarantee model access. Provider billing applies. If the service blocks browser requests, use the Mac app.

## Email accounts

Select Sign in and use your existing Arco email and password. New users can create one account for both apps and verify by email. Password resets apply to both apps. Sessions are separate. KeyPoint backups use the private keypointVaults collection. Arco scores are stored separately. Use Start syncing with a separate passphrase or unlock your existing encrypted backup. After you unlock, every completed exchange, chat deletion, connected API key and installed skill is saved automatically. Wait for Saved to cloud before leaving. Sign in and unlock again on another device to load the latest history. Concurrent edits never merge automatically. If a save conflicts, export a copy before signing out. The encrypted profile limit is 950,000 characters. Export a local copy before replacing a workspace. Resetting an account password does not recover the backup passphrase.

In Account → Security, Change passphrase keeps cloud data and requires the current passphrase. Forgot passphrase? verifies the account password. Use it on an unlocked, synced device to keep your history. From a locked device it replaces cloud history with an empty workspace after explicit confirmation. Download the old encrypted backup first. It still requires the old passphrase. Unlock again with the new passphrase on other devices. Local profiles and Arco scores are unchanged.

Firebase Authentication handles account emails and passwords. The profile is encrypted on your device before upload to Firestore in Hong Kong. Only the signed-in, verified owner can read or write their document. Account tokens stay in memory. Sign out clears the open workspace and leaves separately saved local profiles and Mac Keychain entries in place.

## Remember me

On a private Mac, check Remember me on this Mac at sign-in. KeyPoint stores a Firebase refresh token in Apple Keychain and verifies the account when you reopen the app online. Your password and backup passphrase are excluded. Choose Account → Forget this Mac to stop automatic sign-in while keeping this session open. Signing out also removes the Mac sign-in. You may need to sign in again after a password change or revoked session.

On the website, Remember me on this device remembers your email locally and requests password saving in supported browser password managers. Accept the browser prompt to enable autofill. Forget saved sign-in removes the website’s saved email. Manage saved passwords in your browser. On both versions, use Account → Unlock & sync to open encrypted chats.

## Photos and formatted replies

Assistant messages render Markdown headings, lists, tables, quotes, links and code. External image links require a click. Select Images to search Wikimedia Commons with just the search phrase and open a source page for license details. To generate an image, connect OpenAI, Gemini or OpenRouter and choose an available image model. Generation sends only the prompt and can incur extra charges. Use Save image before leaving. Saved history includes a small JPEG preview. Image bytes are excluded from subsequent model requests.

## Code agent

Select Code agent → Open folder to browse a project on Desktop or elsewhere. Filter the list and review up to 40 files of 120 KB each. You can also choose individual files or start without files. Reopen the folder to refresh the snapshot. Changing chats disconnects it. Each request can make up to six provider calls. The model can request literal searches and line ranges, and propose exact replacements or new files. Check source files for secrets before using them. Filenames, requested code and tool results go to the selected provider. Agent answers, filenames in the activity log, and any excerpts the model quotes can enter your history. Pending proposals and file access are session-only. Switching chats disconnects files.

Review the original and proposed file before applying. The Mac version and browsers supporting file handles can update selected files after a stale-content check. Other browsers download edited copies. Save new files individually and select them again for later edits. The agent does not run commands, install dependencies or execute tests. Keep a version-controlled copy.

## Profiles

Guest conversations clear when you leave. Mac Keychain saving for built-in providers defaults to on. Uncheck it before connecting on a shared device. Web guests must unlock a profile or cloud sync to retain keys. Open Guest, select Save this workspace and choose a unique passphrase. The encrypted local profile includes chats, attached text in sent messages, skills and AI provider keys. Use Lock profile before leaving a shared device. One local profile is stored at a time. Export an encrypted file before replacing it. There is no passphrase recovery. Anyone who can run code in the unlocked page or access the unlocked device may see your data. Use a trusted device and limited API credentials. Do not use sensitive data on shared hosting.

To transfer between devices, export a KeyPoint file and open it on the other device. Alternatively, select GitHub account and follow the setup instructions. Use only a dedicated private repository and a short-lived fine-grained token scoped to its Contents permission. Save and load manually. A previously saved copy must be loaded before it can be updated. Back up unsynced edits first. The token is not persisted. Git history retains encrypted copies. Do not change the private repository to public. This project repository only hosts the web client.

## Skills and connections

Paste a GitHub file link to standalone SKILL.md or a KeyPoint prompt plugin. See [the Markdown example](examples/SKILL.md) and [JSON example](examples/plugin.json). Review the source before installing. Click an installed skill to apply it to your next message. The instructions stay in the chat context. No remote scripts, shell commands, tool servers or repository dependencies run. Treat third-party instructions and email as untrusted content.

Use Connections to import text, plain-text email or calendar files for review. For optional Google access, configure an OAuth web client in Google Cloud, enable the Gmail and/or Calendar API, set your own test account and register the exact JavaScript origin shown by the app. Use the public client ID, never a secret. The optional Google popup requests read-only access and retrieves recent snippets or event summaries. It cannot send email. No Google client is supplied. The Mac version can read a selected message from Apple Mail with permission.

## Hosting

The site uses plain HTML, CSS and JavaScript. Serve this directory over HTTPS or localhost. Keep your credentials outside these files. Use a separate trusted origin for your own deployment, especially if other sites are hosted under the same GitHub Pages origin. The app contacts selected services directly. It cannot override browser CORS rules.

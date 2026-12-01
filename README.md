# Internal Chat

Mobile-first web chat for an organization. Next.js serves the interface, a Node.js server handles sessions and live messages, and MongoDB stores accounts and chat history.

## Run locally

1. Start [MongoDB Community Server](https://www.mongodb.com/docs/manual/administration/install-community/) on `127.0.0.1:27017`.
2. Open this folder in VS Code. Use Node.js 22.13 or newer.
3. If `.env` is missing, copy `.env.example` to `.env` and set `CHAT_ADMIN_PASSWORD`. The first run creates `AdminEA` with that password. Later starts keep the password stored in MongoDB.
4. Run `npm ci` and `npm run dev`, then open `http://localhost:3000`.

For a production build, run `npm run build` followed by `npm start`.

## Deploy on Vercel

1. Import the GitHub repository as a **Next.js** project. Keep the framework's default build settings and project root.
2. Connect a [MongoDB Atlas database](https://www.mongodb.com/docs/atlas/reference/partner-integrations/vercel/) to the project. The integration can set `MONGODB_URI` for you. If you have an existing database, use its connection string and ensure the database accepts connections from the deployment.
3. Under **Settings → Environment Variables**, set the following for **Production**. To test a preview with independent accounts, configure the same keys for **Preview** with a separate database.

   | Key | Value |
   | --- | --- |
   | `MONGODB_URI` | Atlas connection string. Leave the integration-provided value in place if present. |
   | `CHAT_ADMIN_PASSWORD` | A new password between 8 and 128 characters. |
   | `CHAT_ADMIN_USERNAME` | Optional. Defaults to `AdminEA`. |
   | `MONGODB_DATABASE` | Optional. Defaults to `internal_chat`. |

4. Deploy, or [redeploy](https://vercel.com/docs/environment-variables/managing-environment-variables) if you already created a deployment. On the first request with an empty database, the app creates the owner. Sign in with that username and password, then use **Profile → Manage users**.

Vercel uses its own MongoDB connection, so accounts from a local database do not appear in a new Atlas database. After the owner is created, changing the environment password does not reset that account. The hosted app checks for updates about every four seconds while open and accepts attachments up to 3 MB.

## Open on a phone

Set `CHAT_HOST=0.0.0.0` in `.env`, restart the server, and open `http://<server-lan-ip>:3000` on a phone connected to the same network. Allow the chat port on the private network if your firewall requires it. For an on-premises HTTPS address, set `CHAT_SECURE_COOKIES=true` and preserve the original `Host` header at your reverse proxy.

## Use the toolbar

- **Chats** shows recent conversations with unread and pinned filters. Open a conversation to search its messages, pin it, or send text, emoji, files or voice messages.
- **People** finds coworkers and opens direct messages. **Saved** shows your bookmarks. Use **Message options** to reply, react, copy text, bookmark, or edit and delete messages you sent.
- **Capture** takes photos or opens the gallery. The browser needs camera or microphone permission on localhost or HTTPS for live preview and voice recording. The native photo picker is available from the Capture screen on HTTP as well.
- **Profile** has light, dark and system appearance options. Select **Manage users** to add accounts, set access, suspend accounts or reset passwords. `AdminEA` can also add administrators. A password reset signs the affected user out of existing sessions.

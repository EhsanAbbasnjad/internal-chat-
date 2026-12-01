# Internal Chat

Mobile-first web chat for an organization. Next.js serves the interface, a Node.js server handles sessions and live messages, and MongoDB stores accounts and chat history.

## Run locally

1. Start [MongoDB Community Server](https://www.mongodb.com/docs/manual/administration/install-community/) on `127.0.0.1:27017`.
2. Open this folder in VS Code. Use Node.js 22.13 or newer.
3. If `.env` is missing, copy `.env.example` to `.env` and set `CHAT_ADMIN_PASSWORD`. The first run creates `AdminEA` with that password. Later starts keep the password stored in MongoDB.
4. Run `npm ci` and `npm run dev`, then open `http://localhost:3000`.

For a production build, run `npm run build` followed by `npm start`.

## Open on a phone

Set `CHAT_HOST=0.0.0.0` in `.env`, restart the server, and open `http://<server-lan-ip>:3000` on a phone connected to the same network. Allow the chat port on the private network if your firewall requires it. For an on-premises HTTPS address, set `CHAT_SECURE_COOKIES=true` and preserve the original `Host` header at your reverse proxy.

## Use the toolbar

- **Chats** shows recent conversations with unread and pinned filters. Open a conversation to search its messages, pin it, or send text, emoji, files or voice messages.
- **People** finds coworkers and opens direct messages. **Saved** shows your bookmarks. Use **Message options** to reply, react, copy text, bookmark, or edit and delete messages you sent.
- **Capture** takes photos or opens the gallery. The browser needs camera or microphone permission on localhost or HTTPS for live preview and voice recording. The native photo picker is available from the Capture screen on HTTP as well.
- **Profile** has light, dark and system appearance options. Select **Manage users** to add accounts, set access, suspend accounts or reset passwords. `AdminEA` can also add administrators. A password reset signs the affected user out of existing sessions.

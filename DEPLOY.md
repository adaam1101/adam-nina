# Make It Real-Time For Nina

This version includes a small Node server. When both of you open the same hosted URL with the same `room` value, the chat, reminders, movie controls, and games sync live.

## Run On Your Computer

1. Install Node.js from https://nodejs.org if you do not already have it.
2. Open a terminal in this folder.
3. Run:

```powershell
npm start
```

4. Open:

```text
http://localhost:3000/?room=adam-nina
```

This works on your computer only unless you expose it with a tunnel or deploy it online.

## Put It Online

The easiest free-ish deployment path is Render, Railway, or Fly.io.

Use these settings:

- Build command: leave blank or use `npm install`
- Start command: `npm start`
- Node version: 18 or newer

After it deploys, send Nina a link like:

```text
https://your-site-name.onrender.com/?room=adam-nina
```

Keep the `?room=adam-nina` part the same for both of you. You can change it to a private room name if you want, such as `?room=adam-nina-secret-date`.

## Notes

- The server saves room data to `data/rooms.json`.
- On many free hosts, saved files can reset when the service restarts. For a more permanent version, the next upgrade would connect this to Firebase, Supabase, or a small database.
- Browser notifications only work after each person clicks the Notifications button and allows them.

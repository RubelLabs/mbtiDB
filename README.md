# mbtiDB

A Vencord userplugin for crowdsourced MBTI voting. The top-voted type shows next to names in chat and on profiles. Click a badge to see the breakdown or vote.

## Browser extension (Chrome, Edge, Brave)

For Discord in the browser, not the desktop app.

1. Download `vencord-mbtidb-chrome.zip` from Releases and unzip it into a folder you'll keep.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and pick that folder.
4. Disable the official Vencord extension if you have it, reload Discord and enable **mbtiDB** in Vencord's plugin settings.

Logging in here asks you to paste the redirected address into the plugin settings once. The extension doesn't update itself.

## Install on desktop

You need [Git](https://git-scm.com/downloads), [Node.js](https://nodejs.org) 22+ and pnpm (`npm install -g pnpm`).

```bash
git clone https://github.com/Vendicated/Vencord
cd Vencord
pnpm install --frozen-lockfile
git clone https://github.com/YOURNAME/mbtiDB src/userplugins/mbtiDB
pnpm build
pnpm inject
```

Restart Discord, enable **mbtiDB** under Settings → Vencord → Plugins, and restart once more. To vote, log in from the plugin's settings.

To update: `git pull` inside `src/userplugins/mbtiDB`, then `pnpm build` in the Vencord folder.

## Privacy

- Vote totals for each Discord user are public.
- Your individual votes are stored with your Discord ID. Other users can't see them, but whoever runs the database can.
- Logging in creates an account in the database (Supabase) with your Discord profile details, including your email address.
- To show badges, the plugin sends the Discord IDs of users on your screen to the database.
- To have votes about you or your account removed, open an issue on this repository.

## Run your own database

Create a Supabase project with Discord login, add `http://localhost:54545/mbtidb-callback` to its redirect URLs, run `schema.sql` in the SQL Editor, then put your project URL and publishable key in the plugin settings.

## Note

Client mods such as Vencord are against Discord's Terms of Service. Use at your own risk. MBTI votes are guesses for fun, not assessments.

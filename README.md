# mbtiDB

A Vencord userplugin for crowdsourced MBTI voting. The top-voted type shows next to names in chat and on profiles. Click a badge to see the breakdown or vote.

## Install

You need [Git](https://git-scm.com/downloads), [Node.js](https://nodejs.org) 22+ and pnpm (`npm install -g pnpm`).

```bash
git clone https://github.com/Vendicated/Vencord
cd Vencord
pnpm install --frozen-lockfile
git clone https://github.com/RubelLabs/mbtiDB src/userplugins/mbtiDB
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

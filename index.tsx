import { NavContextMenuPatchCallback } from "@api/ContextMenu";
import { Button } from "@components/Button";
import ErrorBoundary from "@components/ErrorBoundary";
import { Paragraph } from "@components/Paragraph";
import definePlugin, { PluginNative } from "@utils/types";
import { User } from "@vencord/discord-types";
import { Menu, useState } from "@webpack/common";

import { clearCache, finishLogin, isLoggedIn, logout, settings, startLogin, waitForWebRedirect } from "./api";
import { MbtiIcon, openVoteModal, typeStyle, useTally } from "./VoteModal";

const Native = VencordNative.pluginHelpers.mbtiDB as PluginNative<typeof import("./native")>;

function Badge({ userId, username, showEmpty = false }: { userId: string; username: string; showEmpty?: boolean; }) {
    const tally = useTally(userId);
    if (!tally && !showEmpty) return null;

    return (
        <button
            type="button"
            className="vc-mbti-badge"
            style={typeStyle(tally?.top_type)}
            aria-label={`MBTI votes for ${username}`}
            onClick={e => {
                e.stopPropagation();
                openVoteModal(userId, username);
            }}
        >
            <MbtiIcon />
            {tally?.top_type ?? "Add MBTI"}
        </button>
    );
}

function LoginPanel() {
    const [loggedIn, setLoggedIn] = useState(isLoggedIn());
    const [waiting, setWaiting] = useState(false);
    const [status, setStatus] = useState("");

    async function login() {
        setWaiting(true);
        setStatus("");
        try {
            const authUrl = await startLogin();
            let redirect: Promise<string>;
            if (IS_WEB) {
                redirect = waitForWebRedirect();
                VencordNative.native.openExternal(authUrl);
            } else {
                redirect = Native.waitForRedirect(authUrl);
            }
            await finishLogin(await redirect);
            setLoggedIn(true);
        } catch (e) {
            setStatus(e instanceof Error ? e.message : String(e));
        } finally {
            setWaiting(false);
        }
    }

    if (loggedIn) return (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <Paragraph>Logged in. You can vote.</Paragraph>
            <Button variant="secondary" onClick={() => { logout(); setLoggedIn(false); }}>Log out</Button>
        </div>
    );

    return (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <Button onClick={login}>Log in with Discord</Button>
            {waiting && <Paragraph>Authorize in your browser, then come back here.</Paragraph>}
            {status && <Paragraph>{status}</Paragraph>}
        </div>
    );
}

const userContextPatch: NavContextMenuPatchCallback = (children, { user }: { user?: User; }) => {
    if (!user) return;
    children.push(
        <Menu.MenuItem
            id="vc-mbtidb-vote"
            label="MBTI Vote"
            icon={MbtiIcon}
            leadingAccessory={{ type: "icon", icon: MbtiIcon }}
            action={() => openVoteModal(user.id, user.username)}
        />
    );
};

export default definePlugin({
    name: "mbtiDB",
    description: "Crowdsourced MBTI types in chat and on profiles",
    authors: [{ name: "RubelLabs", id: 0n }],
    settings,
    settingsAboutComponent: ErrorBoundary.wrap(LoginPanel),
    contextMenus: { "user-context": userContextPatch },

    // Same spots ReviewDB patches
    patches: [
        {
            // DM profile sidebar
            find: ".SIDEBAR,disableToolbar:",
            replacement: {
                match: /user:(\i),widgets:.{0,100}?\}\),(?=.{0,100}user:\i,currentUser:\i)/,
                replace: "$&$self.renderProfileBadge({user:$1}),"
            }
        },
        {
            // User popout
            find: '"UserProfilePopout");',
            replacement: {
                match: /user:(\i),widgets:.{0,100}?\}\),/,
                replace: "$&$self.renderProfileBadge({user:$1}),"
            }
        },
        {
            // Bot popout
            find: '"BotUserProfilePopout"',
            replacement: {
                match: /\(0,\i\.jsx\)\(\i\.\i,\{user:(\i),currentUser:\i,guildId:\i\?\.id,onOpenUserProfileModal:\i,onClose:\i\}\)/,
                replace: "$self.renderProfileBadge({user:$1}),$&"
            }
        }
    ],

    renderProfileBadge: ErrorBoundary.wrap(({ user }: { user: User; }) => (
        <div style={{ padding: "4px 12px" }}>
            <Badge userId={user.id} username={user.username} showEmpty />
        </div>
    ), { noop: true }),

    renderMessageDecoration: ({ message }) => message.webhookId
        ? null
        : <Badge userId={message.author.id} username={message.author.username} />,

    stop: clearCache
});

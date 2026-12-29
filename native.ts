// Runs in Electron's main process
import { ConnectSrc, CspPolicies } from "@main/csp";
import { IpcMainInvokeEvent, shell } from "electron";
import { createServer } from "http";

CspPolicies["*.supabase.co"] = ConnectSrc;

const PORT = 54545;
const LOGIN_TIMEOUT = 5 * 60_000;

let cancel: (() => void) | undefined;

/** Opens the login page and resolves with the URL Supabase redirects back to */
export function waitForRedirect(_: IpcMainInvokeEvent, authUrl: string): Promise<string> {
    if (!authUrl.startsWith("https://")) return Promise.reject(new Error("The Supabase URL must start with https://"));
    cancel?.();

    return new Promise((resolve, reject) => {
        const server = createServer((req, res) => {
            const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);
            if (url.pathname !== "/mbtidb-callback") {
                res.writeHead(404, { Connection: "close" }).end();
                return;
            }

            res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", Connection: "close" })
                .end("<h2>mbtiDB</h2><p>You can close this tab and go back to Discord.</p>");
            finish();
            resolve(url.href);
        });

        function finish() {
            clearTimeout(timer);
            server.close();
            cancel = undefined;
        }

        function fail(message: string) {
            finish();
            reject(new Error(message));
        }

        const timer = setTimeout(() => fail("Login timed out, try again"), LOGIN_TIMEOUT);
        cancel = () => fail("Login restarted");

        server.on("error", e => fail(`Could not listen on port ${PORT}: ${e.message}`));
        // Loopback only, so nothing else on the network can reach it
        server.listen(PORT, "127.0.0.1", () => {
            shell.openExternal(authUrl).catch(() => fail("Could not open your browser"));
        });
    });
}

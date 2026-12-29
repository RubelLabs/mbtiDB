import "./style.css";

import ErrorBoundary from "@components/ErrorBoundary";
import { Paragraph } from "@components/Paragraph";
import { RenderModalProps } from "@vencord/discord-types";
import { Modal, openModal, useEffect, useState } from "@webpack/common";
import { CSSProperties, SVGProps } from "react";

import { castVote, getMyVote, getTally, isLoggedIn, peekTally, subscribe } from "./api";
import { MBTI_TYPES, MbtiType } from "./types";

/** Sets the --mbti CSS variable: purple NT, green NF, blue SJ, amber SP */
export function typeStyle(type?: MbtiType): CSSProperties {
    const color = !type ? "#8e929c"
        : type[1] === "N" ? (type[2] === "T" ? "#9b7ede" : "#3fbf8f")
            : type[3] === "J" ? "#4a9fe0" : "#e0a526";
    return { "--mbti": color } as CSSProperties;
}

/** Four quadrants for the four letters */
export function MbtiIcon({ width = 12, height = 12, className }: SVGProps<SVGSVGElement>) {
    return (
        <svg viewBox="0 0 24 24" width={width} height={height} className={className} fill="currentColor" aria-hidden>
            <path d="M11 2v9H2a10 10 0 0 1 9-9Z" />
            <path d="M13 2a10 10 0 0 1 9 9h-9Z" opacity=".65" />
            <path d="M2 13h9v9a10 10 0 0 1-9-9Z" opacity=".65" />
            <path d="M13 13h9a10 10 0 0 1-9 9Z" />
        </svg>
    );
}

export function useTally(userId: string) {
    const [, setVersion] = useState(0);

    useEffect(() => {
        let mounted = true;
        const update = () => { if (mounted) setVersion(v => v + 1); };
        const unsubscribe = subscribe(id => { if (id === userId) update(); });
        getTally(userId).then(update);

        return () => {
            mounted = false;
            unsubscribe();
        };
    }, [userId]);

    return peekTally(userId);
}

function VoteModal({ modalProps, userId, username }: { modalProps: RenderModalProps; userId: string; username: string; }) {
    const tally = useTally(userId);
    const [myVote, setMyVote] = useState<MbtiType | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const loggedIn = isLoggedIn();

    useEffect(() => {
        if (loggedIn) getMyVote(userId).then(setMyVote, e => setError(String(e.message)));
    }, [userId]);

    async function vote(type: MbtiType) {
        setBusy(true);
        setError("");
        try {
            await castVote(userId, type);
            setMyVote(type);
        } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
        } finally {
            setBusy(false);
        }
    }

    const results = tally
        ? MBTI_TYPES
            .map(type => ({ type, votes: tally.counts[type] ?? 0 }))
            .filter(r => r.votes > 0)
            .sort((a, b) => b.votes - a.votes)
        : [];

    return (
        <Modal {...modalProps} size="sm" title={`MBTI: ${username}`}>
            <div className="vc-mbti-modal">
                {tally === undefined && <Paragraph>Loading…</Paragraph>}
                {tally === null && <Paragraph>No votes yet. Pick a type to cast the first one.</Paragraph>}

                {tally && results.map(({ type, votes }) => {
                    const percent = Math.round(votes / tally.total_votes * 100);
                    return (
                        <div className="vc-mbti-result" style={typeStyle(type)} key={type}>
                            <span>{type}</span>
                            <div className="vc-mbti-track">
                                <div className="vc-mbti-fill" style={{ width: `${percent}%` }} />
                            </div>
                            <span className="vc-mbti-count">{percent}% ({votes})</span>
                        </div>
                    );
                })}

                <div className="vc-mbti-grid">
                    {MBTI_TYPES.map(type => (
                        <button
                            type="button"
                            key={type}
                            className="vc-mbti-type"
                            style={typeStyle(type)}
                            aria-pressed={type === myVote}
                            disabled={!loggedIn || busy}
                            onClick={() => vote(type)}
                        >
                            {type}
                        </button>
                    ))}
                </div>

                {!loggedIn && <Paragraph>Log in from the mbtiDB plugin settings to vote.</Paragraph>}
                {error && <Paragraph>Error: {error}</Paragraph>}
            </div>
        </Modal>
    );
}

export function openVoteModal(userId: string, username: string) {
    openModal(modalProps => (
        <ErrorBoundary>
            <VoteModal modalProps={modalProps} userId={userId} username={username} />
        </ErrorBoundary>
    ));
}

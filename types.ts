export const MBTI_TYPES = [
    "INTJ", "INTP", "ENTJ", "ENTP", "INFJ", "INFP", "ENFJ", "ENFP",
    "ISTJ", "ISFJ", "ESTJ", "ESFJ", "ISTP", "ISFP", "ESTP", "ESFP"
] as const;

export type MbtiType = typeof MBTI_TYPES[number];

export interface Tally {
    target_id: string;
    top_type: MbtiType;
    total_votes: number;
    counts: Partial<Record<MbtiType, number>>;
}

export interface Session {
    access_token: string;
    refresh_token: string;
    /** Unix time in seconds */
    expires_at: number;
}

export interface TokenResponse {
    access_token: string;
    refresh_token: string;
    expires_in: number;
}

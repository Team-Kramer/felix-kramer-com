import type { DraftChallenge } from './draft-challenge';
import type { DraftSessionSnapshot } from './draft-session';
import type { DraftScore } from './draft-score';

export const DRAFT_HISTORY_KEY = 'fk-draft-history-v1';
export const MAX_DRAFT_HISTORY = 20;

export interface DraftHistoryEntry {
	id: string;
	savedAt: string;
	challenge: DraftChallenge;
	session: DraftSessionSnapshot;
	score: DraftScore;
}

function storage(): Storage {
	if (typeof localStorage === 'undefined') throw new Error('Browser storage is unavailable.');
	return localStorage;
}

export function loadDraftHistory(): DraftHistoryEntry[] {
	const value = storage().getItem(DRAFT_HISTORY_KEY);
	if (!value) return [];
	try {
		const parsed: unknown = JSON.parse(value);
		if (!Array.isArray(parsed)) throw new Error('Invalid Draft history');
		return parsed.slice(0, MAX_DRAFT_HISTORY) as DraftHistoryEntry[];
	} catch (error) {
		throw new Error('Draft history could not be read.', { cause: error });
	}
}

export function saveDraftHistory(entry: DraftHistoryEntry): DraftHistoryEntry[] {
	const next = [entry, ...loadDraftHistory().filter((item) => item.id !== entry.id)].slice(
		0,
		MAX_DRAFT_HISTORY
	);
	try {
		storage().setItem(DRAFT_HISTORY_KEY, JSON.stringify(next));
		return next;
	} catch (error) {
		throw new Error('Draft history could not be saved.', { cause: error });
	}
}

export function clearDraftHistory(): void {
	try {
		storage().removeItem(DRAFT_HISTORY_KEY);
	} catch (error) {
		throw new Error('Draft history could not be cleared.', { cause: error });
	}
}

export function removeDraftHistoryEntry(id: string): DraftHistoryEntry[] {
	const next = loadDraftHistory().filter((entry) => entry.id !== id);
	try {
		storage().setItem(DRAFT_HISTORY_KEY, JSON.stringify(next));
		return next;
	} catch (error) {
		throw new Error('Draft history entry could not be removed.', { cause: error });
	}
}

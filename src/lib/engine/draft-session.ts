import {
	createDraft,
	drawCandidates,
	placeCard,
	selectCard,
	isComplete,
	type DraftCard,
	type DraftState,
	type Player
} from './draft';
import type { Position } from './formation';
import type { Playstyle } from './formation';
import { rngFromString } from './prng';

export type DraftPhase = 'setup' | 'drawing' | 'placing' | 'complete' | 'campaign';

export interface DraftConfig {
	formationId: string;
	playstyle: Playstyle;
	redraws: number;
	playersCount: number;
	memoryMode: boolean;
	seed: string;
	datasetId: string;
	datasetVersion: string;
}

export interface DraftSession {
	config: DraftConfig;
	phase: DraftPhase;
	state: DraftState;
	candidates: DraftCard[];
	currentCard: DraftCard | null;
}

export interface DraftSessionSnapshot {
	version: 1;
	config: DraftConfig;
	phase: DraftPhase;
	slotPlayerIds: Record<string, string | null>;
	drawnPlayerIds: string[];
	candidatePlayerIds: string[];
	currentPlayerId: string | null;
	usedNations: string[];
}

export function createDraftSession(
	slotDefs: Array<{ id: string; position: Position }>,
	config: DraftConfig
): DraftSession {
	return {
		config,
		phase: 'setup',
		state: createDraft(slotDefs, { redraws: config.redraws }),
		candidates: [],
		currentCard: null
	};
}

export function drawSession(session: DraftSession, players: Player[]): DraftCard[] {
	const rng = rngFromString(`${session.config.seed}:draw:${session.state.drawn.length}`);
	session.candidates = drawCandidates(session.state, rng, players);
	session.currentCard = null;
	session.phase = 'drawing';
	return session.candidates;
}

export function selectSessionCard(session: DraftSession, card: DraftCard): void {
	selectCard(session.state, card);
	session.currentCard = card;
	session.candidates = [];
	session.phase = 'placing';
}

export function placeSessionCard(session: DraftSession, slotId: string): void {
	if (!session.currentCard) throw new Error('No candidate selected');
	placeCard(session.state, slotId, session.currentCard);
	session.currentCard = null;
	session.phase = isComplete(session.state) ? 'complete' : 'setup';
}

export function serializeDraftSession(session: DraftSession): string {
	const playerId = (player: Player | null) => player?.id ?? null;
	const snapshot: DraftSessionSnapshot = {
		version: 1,
		config: session.config,
		phase: session.phase,
		slotPlayerIds: Object.fromEntries(
			session.state.slots.map((slot) => [slot.id, playerId(slot.player)])
		),
		drawnPlayerIds: session.state.drawn.map((card) => card.player.id),
		candidatePlayerIds: session.candidates.map((card) => card.player.id),
		currentPlayerId: playerId(session.currentCard?.player ?? null),
		usedNations: [...session.state.usedNations]
	};
	return JSON.stringify(snapshot);
}

export function deserializeDraftSession(serialized: string): DraftSessionSnapshot {
	const value: unknown = JSON.parse(serialized);
	if (!value || typeof value !== 'object') throw new Error('Invalid Draft session');
	const snapshot = value as Partial<DraftSessionSnapshot>;
	if (snapshot.version !== 1 || !snapshot.config || !snapshot.phase) {
		throw new Error('Unsupported Draft session version');
	}
	return {
		version: 1,
		config: snapshot.config,
		phase: snapshot.phase,
		slotPlayerIds: snapshot.slotPlayerIds ?? {},
		drawnPlayerIds: snapshot.drawnPlayerIds ?? [],
		candidatePlayerIds: snapshot.candidatePlayerIds ?? [],
		currentPlayerId: snapshot.currentPlayerId ?? null,
		usedNations: snapshot.usedNations ?? []
	};
}

import type { DraftState, Player } from './draft';

export interface DraftScore {
	overall: number;
	attack: number;
	midfield: number;
	defense: number;
	goalkeeping: number;
	/** Null when the dataset has no club relationships for the drafted players. */
	chemistry: number | null;
}

function average(players: Array<Player | null>): number {
	const rated = players.filter((player): player is Player => player !== null);
	if (rated.length === 0) return 0;
	return rated.reduce((sum, player) => sum + player.rating, 0) / rated.length;
}

export function scoreDraft(state: DraftState): DraftScore {
	const byPosition = (position: Player['position']) =>
		state.slots.filter((slot) => slot.position === position).map((slot) => slot.player);
	const players = state.slots.map((slot) => slot.player);
	const clubs = players
		.map((player) => player?.teamId)
		.filter((teamId): teamId is string => !!teamId);
	let chemistry: number | null = null;
	if (clubs.length > 0) {
		const counts = new Map<string, number>();
		for (const club of clubs) counts.set(club, (counts.get(club) ?? 0) + 1);
		const largestGroup = Math.max(...counts.values());
		chemistry = Math.round((largestGroup / players.filter(Boolean).length) * 100);
	}
	return {
		overall: average(players),
		attack: average(byPosition('FWD')),
		midfield: average(byPosition('MID')),
		defense: average(byPosition('DEF')),
		goalkeeping: average(byPosition('GK')),
		chemistry
	};
}

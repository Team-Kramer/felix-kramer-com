import type { DraftState } from './draft';

export type DraftChallenge = 'none' | 'free-selection' | 'one-club';

export interface DraftChallengeProgress {
	challenge: DraftChallenge;
	filled: number;
	total: number;
	valid: boolean;
	available: boolean;
	message: string;
}

export function getChallengeProgress(
	state: DraftState,
	challenge: DraftChallenge,
	hasMemberships: boolean
): DraftChallengeProgress {
	const filledPlayers = state.slots.map((slot) => slot.player).filter(Boolean);
	const filled = filledPlayers.length;
	const total = state.slots.length;
	if (challenge === 'one-club' && !hasMemberships) {
		return {
			challenge,
			filled,
			total,
			valid: false,
			available: false,
			message: 'Der One-Club-Modus benötigt Team-Zuordnungen im lokalen Dataset.'
		};
	}
	if (challenge === 'one-club') {
		const clubs = new Set(filledPlayers.map((player) => player?.teamId).filter(Boolean));
		return {
			challenge,
			filled,
			total,
			valid: clubs.size <= 1,
			available: true,
			message: clubs.size <= 1 ? 'Alle Spieler stammen aus demselben Club.' : 'Mehrere Clubs ausgewählt.'
		};
	}
	return {
		challenge,
		filled,
		total,
		valid: true,
		available: true,
		message: challenge === 'free-selection' ? 'Freie Auswahl aktiviert.' : 'Standard-Draft aktiviert.'
	};
}

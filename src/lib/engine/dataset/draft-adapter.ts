import type { Player } from '../draft';
import type { FootballDataset } from './types';

export interface DraftCapabilities {
	players: boolean;
	teams: boolean;
	memberships: boolean;
	ratings: boolean;
	historicalRatings: boolean;
	ages: boolean;
}

function ageAtYear(dateOfBirth: string | undefined, year: number): number | undefined {
	if (!dateOfBirth) return undefined;
	const birth = new Date(dateOfBirth);
	if (Number.isNaN(birth.getTime())) return undefined;
	return Math.max(0, year - birth.getUTCFullYear());
}

export function getDraftCapabilities(dataset: FootballDataset): DraftCapabilities {
	const snapshotsByPlayer = new Map<string, number>();
	for (const snapshot of dataset.playerSnapshots) {
		snapshotsByPlayer.set(snapshot.playerId, (snapshotsByPlayer.get(snapshot.playerId) ?? 0) + 1);
	}
	return {
		players: dataset.players.length > 0,
		teams: dataset.teams.length > 0,
		memberships: dataset.memberships.some((membership) => membership.role === 'player'),
		ratings: dataset.playerSnapshots.some((snapshot) => snapshot.ability?.current !== undefined),
		historicalRatings: [...snapshotsByPlayer.values()].some((count) => count > 1),
		ages: dataset.players.some((player) => player.dateOfBirth !== undefined)
	};
}

export function toDraftPlayers(dataset: FootballDataset, wcYear = 2026): Player[] {
	if (dataset.players.length > 0) {
		return dataset.players.filter((p) => p.status === 'active').map((p, index) => {
			const snapshots = dataset.playerSnapshots.filter((snapshot) => snapshot.playerId === p.id);
			const currentSnapshot = snapshots.find((snapshot) => snapshot.ability?.current !== undefined) ?? snapshots[0];
			const membership = dataset.memberships.find(
				(item) => item.playerId === p.id && (item.role === 'player' || item.role === 'national-team')
			);
			const team = membership ? dataset.teams.find((item) => item.id === membership.teamId) : undefined;
			const rating = Math.round(currentSnapshot?.ability?.current ?? 60);
			return {
				id: p.id,
				name: p.canonicalName,
				nation: p.nationalityCodes[0] ?? `FN${index + 1}`,
				wcYear,
				position: (['GK', 'DEF', 'MID', 'FWD'] as Player['position'][]).find((position) =>
					p.positions.includes(position)
				) ?? 'MID',
				rating,
				teamId: team?.id,
				teamName: team?.canonicalName,
				age: ageAtYear(p.dateOfBirth, wcYear),
				seasonRating: rating,
				primeRating: currentSnapshot?.ability?.potential
			};
		});
	}
	return Array.from({ length: 48 }, (_, index) => ({
		id: `player-fictional-${String(index + 1).padStart(2, '0')}`,
		name: `Fictional Player ${String(index + 1).padStart(2, '0')}`,
		nation: `FN${String((index % 16) + 1).padStart(2, '0')}`,
		wcYear,
		position: (['GK', 'DEF', 'MID', 'FWD'] as Player['position'][])[index % 4],
		rating: 62 + (index % 29),
	}));
}

<script lang="ts">
	import type { Player } from '$lib/engine/draft';
	import { getFormation } from '$lib/engine/formation';
	import type { Position } from '$lib/engine/formation';

	let {
		formationId = '4-3-3',
		players = {},
		compact = false,
		activePlayer = null,
		onSlotSelect,
		onPlayerDrop
	}: {
		formationId: string;
		/** slot id → placed player. */
		players?: Record<string, Player | null>;
		compact?: boolean;
		/** Player currently waiting to be placed. */
		activePlayer?: Player | null;
		onSlotSelect?: (slotId: string) => void;
		onPlayerDrop?: (slotId: string) => void;
	} = $props();

	const formation = $derived(getFormation(formationId));

	/** Vertical band (top %) per position — GK at the bottom. */
	const BAND: Record<Position, number> = { FWD: 14, MID: 44, DEF: 74, GK: 92 };

	const positioned = $derived.by(() => {
		const lines: Record<Position, number> = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
		const total: Record<Position, number> = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
		for (const s of formation.slots) total[s.position]++;
		return formation.slots.map((slot) => {
			const i = lines[slot.position]++;
			const n = total[slot.position];
			const left = ((i + 1) / (n + 1)) * 100;
			return { slot, left, top: BAND[slot.position] };
		});
	});

	const canPlace = (position: Position, slotId: string) =>
		!players[slotId] && !!activePlayer && activePlayer.position === position;

	function dropOnSlot(event: DragEvent, slotId: string) {
		event.preventDefault();
		if (canPlace(formation.slots.find((slot) => slot.id === slotId)?.position ?? 'GK', slotId)) {
			onPlayerDrop?.(slotId);
		}
	}
</script>

<div
	class="relative w-full overflow-hidden rounded-xl border border-line-strong bg-pitch shadow-card"
	style:aspect-ratio="3/4"
	role="region"
	aria-label="Aufstellung {formation.name}"
	ondragover={(event) => event.preventDefault()}
>
	<!-- pitch markings -->
	<div class="pointer-events-none absolute inset-0" aria-hidden="true">
		<div class="absolute inset-x-0 top-1/2 h-px bg-white/20"></div>
		<div class="absolute left-1/2 top-1/2 h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/20"></div>
		<div class="absolute inset-x-[15%] top-0 h-10 border border-t-0 border-white/20"></div>
		<div class="absolute inset-x-[30%] top-0 h-4 border border-t-0 border-white/20"></div>
		<div class="absolute inset-x-[15%] bottom-0 h-10 border border-b-0 border-white/20"></div>
		<div class="absolute inset-x-[30%] bottom-0 h-4 border border-b-0 border-white/20"></div>
	</div>

	<!-- GK (implicit) -->
	<div class="absolute -translate-x-1/2 -translate-y-1/2" style:left="50%" style:top="{BAND.GK}%">
		<div
			class="flex flex-col items-center gap-0.5 {compact ? 'scale-75' : ''}"
			aria-label="Torwart"
		>
			<button
				type="button"
				class="flex h-9 w-9 items-center justify-center rounded-full border text-caption font-bold text-white shadow-md transition-[transform,background-color,border-color] duration-150 ease-out active:scale-95 {canPlace(
					'GK',
					'GK'
				)
					? 'border-white bg-accent text-on-green ring-2 ring-white/70'
					: 'border-white/40 bg-coral/80'}"
				aria-label="Torwart{players.GK ? `: ${players.GK.name}` : ': frei'}"
				disabled={!!players.GK || !canPlace('GK', 'GK')}
				ondragover={(event) => event.preventDefault()}
				ondrop={(event) => dropOnSlot(event, 'GK')}
				onclick={() => onSlotSelect?.('GK')}
			>
				{players.GK ? players.GK.name.slice(0, 3) : 'GK'}
			</button>
			{#if players.GK}
				<span class="max-w-20 truncate rounded bg-black/50 px-1 text-center text-caption font-semibold text-white backdrop-blur-sm">
					{players.GK.name}
				</span>
				<span class="font-mono text-caption tabular-nums text-white/80">{players.GK.rating}</span>
			{/if}
		</div>
	</div>

	{#each positioned as { slot, left, top } (slot.id)}
		{@const player = players[slot.id]}
		<div
			class="absolute -translate-x-1/2 -translate-y-1/2 transition-[left,top] duration-200 ease-out {compact ? 'scale-75' : ''}"
			style:left="{left}%"
			style:top="{top}%"
		>
			<div class="flex w-16 flex-col items-center gap-0.5" aria-label="{slot.label}{player ? `: ${player.name}` : ': frei'}">
				<button
					type="button"
					class="flex h-9 w-9 items-center justify-center rounded-full text-caption font-bold shadow-md transition-[transform,background-color,border-color] duration-150 ease-out active:scale-95 {player
						? 'border border-white/50 bg-accent text-on-green'
						: canPlace(slot.position, slot.id)
							? 'border-2 border-white bg-accent text-on-green ring-2 ring-accent/70'
							: 'border border-dashed border-white/50 bg-black/30 text-white/70'}"
					aria-label="{slot.label}{player ? `: ${player.name}` : ': frei'}"
					aria-pressed={canPlace(slot.position, slot.id)}
					disabled={!!player || !canPlace(slot.position, slot.id)}
					ondragover={(event) => event.preventDefault()}
					ondrop={(event) => dropOnSlot(event, slot.id)}
					onclick={() => onSlotSelect?.(slot.id)}
				>
					{player ? player.name.slice(0, 3) : slot.label}
				</button>
				<span
					class="max-w-16 truncate rounded bg-black/50 px-1 text-center text-caption font-semibold text-white backdrop-blur-sm"
				>
					{player ? player.name : '—'}
				</span>
				{#if player}<span class="font-mono text-caption tabular-nums text-white/80">{player.rating}</span>{/if}
			</div>
		</div>
	{/each}
</div>

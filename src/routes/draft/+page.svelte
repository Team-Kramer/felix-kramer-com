<script lang="ts">
	import { onMount } from 'svelte';
	import {
		Button,
		Select,
		SectionTitle,
		FormationBuilder,
		ResultCard,
		Banner,
		DatasetManager
	} from '$lib/ui';
	import { useI18n } from '$lib/i18n';
	import { getDefaultDataset } from '$lib/engine/dataset';
	import { datasetStore } from '$lib/engine/dataset/store.svelte';
	import { projectForGameMode } from '$lib/engine/dataset/profiles';
	import { routeTeams } from '$lib/engine/dataset/adapter';
	import { toDraftPlayers } from '$lib/engine/dataset/draft-adapter';
	import {
		createDraft,
		drawCandidates,
		selectCard,
		placeCard,
		redraw,
		isComplete,
		avgRating,
		type DraftState,
		type DraftCard
	} from '$lib/engine/draft';
	import { FORMATIONS, teamElo, type Playstyle } from '$lib/engine/formation';
	import { toMemoryMode } from '$lib/engine/memory-mode';
	import { runCampaign, type CampaignResult } from '$lib/engine/campaign';
	import { scoreDraft } from '$lib/engine/draft-score';
	import { getChallengeProgress, type DraftChallenge } from '$lib/engine/draft-challenge';
	import { getDraftCapabilities } from '$lib/engine/dataset/draft-adapter';
	import { serializeDraftSession, type DraftSession } from '$lib/engine/draft-session';
	import {
		loadDraftHistory,
		removeDraftHistoryEntry,
		saveDraftHistory,
		type DraftHistoryEntry
	} from '$lib/engine/draft-history';
	import { rngFromString } from '$lib/engine/prng';

	const i18n = useI18n();
	const dataset = $derived(projectForGameMode(datasetStore.dataset ?? getDefaultDataset(), 'draft'));
	const players = $derived(toDraftPlayers(dataset));
	const capabilities = $derived(getDraftCapabilities(dataset));

	let formationId = $state('4-3-3');
	let playstyle = $state<Playstyle>('balanced');
	let memoryMode = $state(false);
	let challenge = $state<DraftChallenge>('none');
	let playersCount = $state(1);
	let turn = $state(0);
	let draft = $state<DraftState | null>(null);
	let currentCard = $state<DraftCard | null>(null);
	let candidates = $state<DraftCard[]>([]);
	let campaignResult = $state<CampaignResult | null>(null);
	let error = $state<string | null>(null);
	let statusMessage = $state('');
	let reviewOpen = $state(false);
	let historySaved = $state(false);
	let historyEntries = $state<DraftHistoryEntry[]>([]);

	const formationOptions = $derived(FORMATIONS.map((f) => ({ value: f.id, label: f.name })));

	onMount(() => {
		newDraft();
		try {
			historyEntries = loadDraftHistory();
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		}
	});

	function slotDefs() {
		const formation = FORMATIONS.find((f) => f.id === formationId) ?? FORMATIONS[0];
		return [{ id: 'GK', position: 'GK' as const }, ...formation.slots];
	}

	function newDraft() {
		draft = createDraft(slotDefs());
		currentCard = null;
		candidates = [];
		campaignResult = null;
		reviewOpen = false;
		historySaved = false;
		turn = 0;
		error = null;
		statusMessage = 'Neuer Draft gestartet.';
	}

	function draw() {
		if (!draft) return;
		try {
			const rng = rngFromString('draft-' + formationId + '-' + draft.drawn.length);
			candidates = drawCandidates(draft, rng, players);
			error = null;
			statusMessage = 'Drei Kandidaten bereit zur Auswahl.';
		} catch {
			error = 'No more squads available';
			statusMessage = '';
		}
	}

	function selectCandidate(card: DraftCard) {
		if (!draft) return;
		try {
			selectCard(draft, card);
			currentCard = card;
			candidates = [];
			turn = (turn + 1) % playersCount;
			error = null;
			statusMessage = `${card.player.name} ausgewählt. Wähle eine passende Position.`;
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		}
	}

	function place(slotId: string) {
		if (!draft || !currentCard) return;
		try {
			const playerName = currentCard.player.name;
			placeCard(draft, slotId, currentCard);
			currentCard = null;
			error = null;
			statusMessage = `${playerName} platziert.`;
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		}
	}

	function doRedraw() {
		if (!draft) return;
		try {
			const rng = rngFromString('redraw-' + formationId + '-' + draft.drawn.length);
			currentCard = redraw(draft, rng, players);
			error = null;
			statusMessage = 'Neue Karte gezogen.';
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		}
	}

	const complete = $derived(draft ? isComplete(draft) : false);
	const rating = $derived(draft ? avgRating(draft) : 0);
	const score = $derived(draft ? scoreDraft(draft) : null);
	const challengeProgress = $derived(
		draft ? getChallengeProgress(draft, challenge, capabilities.memberships) : null
	);
	const elo = $derived(teamElo(rating, playstyle));

	// Memory mode: strip ratings from the displayed card.
	const displayCard = $derived(
		currentCard && memoryMode
			? toMemoryMode({
					slots: [],
					drawn: [currentCard],
					redrawsLeft: 0,
					usedNations: []
				}).drawn[0]
			: currentCard
	);

	const filledSlots = $derived(draft?.slots.filter((slot) => slot.player).length ?? 0);

	function startDragging(event: DragEvent) {
		if (!currentCard || !event.dataTransfer) return;
		event.dataTransfer.effectAllowed = 'move';
		event.dataTransfer.setData('text/plain', currentCard.player.id);
	}

	function startCampaign() {
		if (!draft || !complete || !reviewOpen) return;
		if (!challengeProgress?.available || !challengeProgress.valid) {
			error = challengeProgress?.message ?? 'Challenge nicht erfüllt.';
			statusMessage = 'Campaign kann erst nach erfolgreicher Challenge-Prüfung starten.';
			return;
		}
		const teams = routeTeams(dataset).slice(0, 16).map((team) => ({
			id: team.id,
			name: team.name,
			elo: dataset.teamSnapshots.find((snapshot) => snapshot.teamId === team.id)?.rating.elo ?? 1500
		}));
		campaignResult = runCampaign({
			xi: draft,
			playstyle,
			seed:
				`campaign-${dataset.dataset.id}-${dataset.dataset.datasetVersion}-` +
				`${formationId}-${draft.slots.map((slot) => slot.player?.id ?? 'empty').join('.')}`,
			teamCount: 16,
			teamPool: teams
		});
		statusMessage = 'Campaign gestartet.';
	}

	function openReview() {
		if (!complete) return;
		reviewOpen = true;
		error = challengeProgress?.valid ? null : challengeProgress?.message ?? 'Challenge nicht erfüllt.';
		statusMessage = challengeProgress?.valid
			? 'Draft geprüft und bereit für die Campaign.'
			: 'Draft-Review abgeschlossen: Challenge noch nicht erfüllt.';
	}

	function currentSession(): DraftSession {
		if (!draft) throw new Error('No Draft is active.');
		return {
			config: {
				formationId,
				playstyle,
				redraws: draft.redrawsLeft,
				playersCount,
				memoryMode,
				seed: `draft-${dataset.dataset.id}-${formationId}`,
				datasetId: dataset.dataset.id,
				datasetVersion: dataset.dataset.datasetVersion
			},
			phase: complete ? 'complete' : currentCard ? 'placing' : candidates.length ? 'drawing' : 'setup',
			state: draft,
			candidates,
			currentCard
		};
	}

	function downloadJson(filename: string, value: string) {
		const url = URL.createObjectURL(new Blob([value], { type: 'application/json' }));
		const link = document.createElement('a');
		link.href = url;
		link.download = filename;
		link.click();
		URL.revokeObjectURL(url);
	}

	function saveHistory() {
		try {
			const session = currentSession();
			saveDraftHistory({
				id: `${session.config.datasetId}:${session.config.seed}:${session.state.drawn.length}`,
				savedAt: new Date().toISOString(),
				challenge,
				session: JSON.parse(serializeDraftSession(session)),
				score: scoreDraft(session.state)
			});
			historySaved = true;
			historyEntries = loadDraftHistory();
			statusMessage = 'Draft lokal gespeichert.';
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		}

	}

	function removeHistoryEntry(id: string) {
		try {
			historyEntries = removeDraftHistoryEntry(id);
			statusMessage = 'Lokaler Draft entfernt.';
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		}
	}

	function exportDraft() {
		try {
			const session = currentSession();
			downloadJson(`draft-${session.config.formationId}.json`, serializeDraftSession(session));
			statusMessage = 'Datensparsamer Draft exportiert.';
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		}
	}

	function exportPrivateResult() {
		if (!draft || !complete) return;
		downloadJson(
			`draft-result-${formationId}.json`,
			JSON.stringify(
				{
					kind: 'private-draft-result',
					exportedAt: new Date().toISOString(),
					formationId,
					challenge,
					lineup: draft.slots.map((slot) => ({
						slotId: slot.id,
						player: slot.player
					})),
					score,
					campaignResult
				},
				null,
				2
			)
		);
		statusMessage = 'Privater Ergebnisexport erstellt.';
	}

	const nationName = (id: string) => id;
</script>

<svelte:head>
	<title>{i18n.t('draft.title')} — Felix Kramer</title>
	<meta name="description" content={i18n.t('draft.subtitle')} />
</svelte:head>

<div class="mx-auto max-w-6xl px-4 py-12">
	<SectionTitle level="h1" emoji="🃏" title={i18n.t('draft.title')} />
	<p class="mt-2 max-w-2xl text-ink-secondary">{i18n.t('draft.subtitle')}</p>
	<DatasetManager />

	<!-- Config -->
	<div class="mt-8 grid gap-4 md:grid-cols-4">
		<Select
			id="draft-formation"
			label={i18n.t('draft.formation')}
			value={formationId}
			options={formationOptions}
			onchange={(v) => {
				formationId = v;
				newDraft();
			}}
		/>
		<Select
			id="draft-challenge"
			label="Challenge"
			value={challenge}
			options={[
				{ value: 'none', label: 'Standard' },
				{ value: 'free-selection', label: 'Freie Auswahl' },
				{ value: 'one-club', label: 'One Club' }
			]}
			onchange={(value) => (challenge = value as DraftChallenge)}
		/>
		<Select
			id="draft-playstyle"
			label={i18n.t('draft.playstyle')}
			value={playstyle}
			options={[
				{ value: 'defensive', label: i18n.t('draft.defensive') },
				{ value: 'balanced', label: i18n.t('draft.balanced') },
				{ value: 'attacking', label: i18n.t('draft.attacking') }
			]}
			onchange={(v) => (playstyle = v as Playstyle)}
		/>
		<Select
			id="draft-players"
			label={i18n.t('draft.passAndPlay')}
			value={String(playersCount)}
			options={[
				{ value: '1', label: '1' },
				{ value: '2', label: '2' },
				{ value: '3', label: '3' },
				{ value: '4', label: '4' }
			]}
			onchange={(v) => {
				playersCount = Number(v);
				turn = 0;
			}}
		/>
		<div class="flex items-end">
			<label class="flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg border border-line bg-surface p-4">
				<span class="text-sm font-medium text-ink">{i18n.t('draft.memoryMode')}</span>
				<input
					type="checkbox"
					class="h-4 w-4 accent-accent"
					bind:checked={memoryMode}
				/>
			</label>
		</div>
	</div>

	{#if memoryMode}
		<p class="mt-2 text-xs text-ink-tertiary">{i18n.t('draft.memoryModeHint')}</p>
	{/if}
	{#if challengeProgress}
		<div class="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-secondary" role="status">
			<span class="font-mono font-semibold tabular-nums">
				Challenge {challengeProgress.filled}/{challengeProgress.total}
			</span>
			<span>{challengeProgress.message}</span>
			{#if !challengeProgress.available}
				<span class="text-coral">Nicht verfügbar</span>
			{/if}
		</div>
	{/if}
	<p class="sr-only" role="status" aria-live="polite">{statusMessage}</p>

	<!-- Draft board -->
	<div class="mt-8 grid gap-6 lg:grid-cols-2">
		<!-- Pitch -->
		<div>
			<FormationBuilder
				formationId={formationId}
				players={draft
					? Object.fromEntries(draft.slots.map((s) => [s.id, s.player]))
					: {}}
				activePlayer={currentCard?.player ?? null}
				onSlotSelect={place}
				onPlayerDrop={place}
			/>
			<div class="mt-3 flex items-center justify-between text-sm">
				<span class="font-mono font-bold tabular-nums text-ink">{filledSlots} / {draft?.slots.length ?? 11}</span>
				<span class="text-ink-secondary">
					{i18n.t('draft.avgRating')}: <strong class="font-mono tabular-nums">{rating.toFixed(1)}</strong>
				</span>
				<span class="text-ink-secondary">
					{i18n.t('draft.teamElo')}: <strong class="font-mono tabular-nums">{Math.round(elo)}</strong>
				</span>
			</div>
			{#if score}
				<div class="mt-4 grid grid-cols-2 gap-2 text-xs sm:grid-cols-5" aria-label="Draft-Bewertung">
					{#each [
						['Angriff', score.attack],
						['Mittelfeld', score.midfield],
						['Abwehr', score.defense],
						['Torwart', score.goalkeeping],
						['Chemie', score.chemistry]
					] as [label, value]: [string, number | null]}
						<div class="rounded-lg border border-line bg-surface px-2 py-2">
							<span class="block text-ink-tertiary">{label}</span>
							<strong class="font-mono tabular-nums text-ink">{value === null ? '—' : Number(value).toFixed(1)}</strong>
						</div>
					{/each}
				</div>
			{/if}
		</div>

		<!-- Card + actions -->
		<div class="space-y-4">
			{#if playersCount > 1}
				<p class="text-sm font-semibold text-ink-secondary">
					👤 {i18n.t('draft.passAndPlay')}: {turn + 1} / {playersCount}
				</p>
			{/if}

			{#if candidates.length > 0}
				<div class="glass rounded-xl p-4">
					<p class="text-sm font-semibold text-ink">Wähle einen Spieler für deine Aufstellung</p>
					<div class="mt-3 grid gap-2 sm:grid-cols-3">
						{#each candidates as candidate (candidate.player.id)}
							<button
								type="button"
								class="rounded-lg border border-line bg-surface p-3 text-left transition-[transform,border-color,background-color] duration-150 ease-out active:scale-[0.98] hover:border-accent hover:bg-accent/5"
								aria-label="{candidate.player.name}, {candidate.player.position}"
								onclick={() => selectCandidate(candidate)}
							>
								<span class="block text-caption font-semibold uppercase tracking-wide text-ink-tertiary">
									{nationName(candidate.nation)} · WM {candidate.wcYear}
								</span>
								<span class="mt-1 block font-semibold text-ink">{candidate.player.name}</span>
								<span class="text-sm text-ink-secondary">
									{candidate.player.position}
									{#if !memoryMode} · <span class="font-mono tabular-nums">{candidate.player.rating}</span>{/if}
								</span>
							</button>
						{/each}
					</div>
				</div>
			{:else if currentCard}
				<div
					class="glass cursor-grab rounded-xl p-4 active:cursor-grabbing"
					draggable="true"
					role="button"
					tabindex="0"
					aria-label="Spielerkarte ziehen oder Position auswählen"
					ondragstart={startDragging}
				>
					<p class="text-caption font-semibold uppercase tracking-wide text-ink-tertiary">
						{nationName(currentCard.nation)} · WM {currentCard.wcYear}
					</p>
					<p class="mt-1 text-headline-md font-bold text-ink">{currentCard.player.name}</p>
					<p class="text-sm text-ink-secondary">
						{currentCard.player.position}
						{#if !memoryMode}
							· <span class="font-mono tabular-nums">{currentCard.player.rating}</span>
						{/if}
					</p>
					<div class="mt-3 flex flex-wrap gap-2">
						{#each draft?.slots ?? [] as s (s.id)}
							{#if !s.player && s.position === currentCard.player.position}
								<Button variant="secondary" onclick={() => place(s.id)}>
									{s.id}
								</Button>
							{/if}
						{/each}
						{#if (draft?.redrawsLeft ?? 0) > 0}
							<Button variant="icon-outline" aria-label={i18n.t('draft.redraw')} onclick={doRedraw}>
								<span class="material-symbols-outlined" aria-hidden="true">refresh</span>
							</Button>
						{/if}
					</div>
					<p class="mt-3 text-xs text-ink-tertiary">
						Position anklicken oder Spieler auf einen hervorgehobenen Slot ziehen.
					</p>
				</div>
			{:else}
				<div class="rounded-xl border border-dashed border-line bg-surface/50 p-6 text-center text-sm text-ink-tertiary">
					{complete ? i18n.t('draft.completeHint') : i18n.t('draft.drawCard') + '…'}
				</div>
			{/if}

			<div class="flex flex-wrap items-center gap-3">
				<Button onclick={draw} disabled={!!currentCard || candidates.length > 0 || complete}>
					{i18n.t('draft.drawCard')}
				</Button>
				<Button variant="secondary" onclick={newDraft}>
					{i18n.t('common.reset')}
				</Button>
				{#if draft}
					<span class="text-xs text-ink-tertiary">
						{i18n.t('draft.redrawsLeft')}: {draft.redrawsLeft}
					</span>
				{/if}
			</div>

			{#if error}
				<Banner variant="warning" message={error} />
			{/if}

			{#if complete}
				{#if !reviewOpen}
					<Button variant="primary" pulse onclick={openReview}>
						Draft prüfen
					</Button>
				{:else}
					<div class="rounded-xl border border-line bg-surface p-4" role="status">
						<p class="text-sm font-semibold text-ink">Draft-Review</p>
						<p class="mt-1 text-sm text-ink-secondary">
							{challengeProgress?.message}
						</p>
						<div class="mt-3 flex flex-wrap gap-2">
							<Button variant="primary" pulse onclick={startCampaign} disabled={!challengeProgress?.valid}>
								{i18n.t('draft.runCampaign')}
							</Button>
							<Button variant="secondary" onclick={() => (reviewOpen = false)}>Zurück zum Draft</Button>
							<Button variant="secondary" onclick={saveHistory} disabled={historySaved}>
								{historySaved ? 'Lokal gespeichert' : 'Lokal speichern'}
							</Button>
							<Button variant="secondary" onclick={exportDraft}>Draft exportieren</Button>
							<Button variant="secondary" onclick={exportPrivateResult}>Privates Ergebnis exportieren</Button>
						</div>
					</div>
				{/if}
			{/if}
		</div>
	</div>

	<!-- Campaign result -->
	{#if campaignResult}
		<div class="mt-10">
			<SectionTitle emoji="🏁" title={i18n.t('draft.campaign')} />
			<div class="mt-4 max-w-xl">
				<ResultCard result={campaignResult} teamName={i18n.t('draft.yourTeam')} />
			</div>
		</div>
	{/if}

	{#if historyEntries.length > 0}
		<section class="mt-10" aria-labelledby="draft-history-title">
			<div class="flex flex-wrap items-end justify-between gap-3">
				<div>
					<h2 id="draft-history-title" class="text-xl font-bold text-ink">Lokale Draft-History</h2>
					<p class="mt-1 text-sm text-ink-secondary">
						Nur auf diesem Gerät gespeichert. Es werden keine Spielernamen automatisch geteilt.
					</p>
				</div>
			</div>
			<div class="mt-4 grid gap-3 md:grid-cols-2">
				{#each historyEntries as entry (entry.id)}
					<article class="rounded-xl border border-line bg-surface p-4">
						<div class="flex items-start justify-between gap-3">
							<div>
								<p class="font-semibold text-ink">{entry.session.config.formationId} · {entry.challenge}</p>
								<p class="mt-1 text-xs text-ink-tertiary">
									{new Date(entry.savedAt).toLocaleString()} · {entry.session.config.datasetId}
								</p>
							</div>
							<button
								type="button"
								class="text-xs font-semibold text-coral underline-offset-2 hover:underline"
								onclick={() => removeHistoryEntry(entry.id)}
							>
								Entfernen
							</button>
						</div>
						<p class="mt-3 text-sm text-ink-secondary">
							Score {entry.score.overall.toFixed(1)} · {Object.values(entry.session.slotPlayerIds).filter(Boolean).length}/11 Spieler
						</p>
					</article>
				{/each}
			</div>
		</section>
	{/if}
</div>

import { strFromU8, unzipSync } from 'fflate';
import { DatasetValidationError, validateDataset } from './schema';
import type { FootballDataset } from './types';

export class DatasetImportError extends Error {
	readonly cause: unknown;

	constructor(message: string, cause?: unknown) {
		super(message);
		this.name = 'DatasetImportError';
		this.cause = cause;
	}
}

/** 20 MB keeps browser parsing and storage realistic for a single JSON file. */
export const MAX_IMPORT_FILE_SIZE = 20 * 1024 * 1024;

export function checkImportSize(file: File): void {
	if (file.size > MAX_IMPORT_FILE_SIZE) {
		throw new DatasetImportError(`Dataset file is too large (${(file.size / 1024 / 1024).toFixed(1)} MB, maximum ${MAX_IMPORT_FILE_SIZE / 1024 / 1024} MB).`);
	}
}

export function parseDatasetJson(json: string): FootballDataset {
	let value: unknown;
	try {
		value = JSON.parse(json);
	} catch (error) {
		throw new DatasetImportError('Dataset is not valid JSON.', error);
	}

	try {
		return validateDataset(value);
	} catch (error) {
		if (error instanceof DatasetValidationError) throw error;
		throw new DatasetImportError('Dataset could not be validated.', error);
	}
}

export async function importDatasetFile(file: File): Promise<FootballDataset> {
	if (typeof file?.text !== 'function') {
		throw new DatasetImportError('Selected file cannot be read.');
	}
	checkImportSize(file);

	if (file.name.toLowerCase().endsWith('.zip')) {
		return importDatasetZip(file);
	}

	return parseDatasetJson(await file.text());
}

async function importDatasetZip(file: File): Promise<FootballDataset> {
	let archive: Record<string, Uint8Array>;
	try {
		archive = unzipSync(new Uint8Array(await file.arrayBuffer()));
	} catch (error) {
		throw new DatasetImportError('ZIP archive could not be opened.', error);
	}

	const entries = Object.entries(archive).filter(([, data]) => data.byteLength > 0);
	const datasetEntry =
		entries.find(([name]) => name.toLowerCase().split('/').pop() === 'dataset.json') ??
		(entries.length === 1 && entries[0][0].toLowerCase().endsWith('.json') ? entries[0] : undefined);

	if (!datasetEntry) {
		throw new DatasetImportError(
			'ZIP archive must contain a dataset.json file. Supporting files can stay in the archive, but the dataset itself must be combined into that JSON file.'
		);
	}

	const [, data] = datasetEntry;
	if (data.byteLength > MAX_IMPORT_FILE_SIZE) {
		throw new DatasetImportError(
			`Dataset file is too large (${(data.byteLength / 1024 / 1024).toFixed(1)} MB, maximum ${MAX_IMPORT_FILE_SIZE / 1024 / 1024} MB).`
		);
	}

	return parseDatasetJson(strFromU8(data));
}

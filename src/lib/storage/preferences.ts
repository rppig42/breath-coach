import {
	DEFAULT_SESSION_CONFIG,
	type SessionConfig,
	sanitizeSessionConfig
} from '$lib/breathing/session';

const STORAGE_KEY = 'breath-coach:preferences';

export function loadPreferences(): SessionConfig {
	if (typeof localStorage === 'undefined') {
		return DEFAULT_SESSION_CONFIG;
	}

	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (!raw) return DEFAULT_SESSION_CONFIG;

		return sanitizeSessionConfig(JSON.parse(raw) as Partial<SessionConfig>);
	} catch {
		return DEFAULT_SESSION_CONFIG;
	}
}

export function savePreferences(config: SessionConfig) {
	if (typeof localStorage === 'undefined') return;

	localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitizeSessionConfig(config)));
}

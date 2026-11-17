export const themePreferences = ['light', 'dark', 'system'] as const

export type ThemePreference = (typeof themePreferences)[number]

export const THEME_COOKIE = 'theme'

const THEME_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365

export function parseThemePreference(value: string | null | undefined): ThemePreference {
	return value === 'light' || value === 'dark' ? value : 'system'
}

/**
 * The server renders the preference into `<html data-theme>`, so the attribute is the
 * client-side source of truth. "system" is resolved by a CSS media query, not by script.
 */
export function readThemePreference(): ThemePreference {
	return parseThemePreference(document.documentElement.dataset.theme)
}

export function applyThemePreference(preference: ThemePreference) {
	// Many controls animate their colours; without this they fade while the rest of the page snaps.
	const pauseTransitions = document.createElement('style')
	pauseTransitions.textContent = '*, *::before, *::after { transition: none !important; }'
	document.head.append(pauseTransitions)

	document.documentElement.dataset.theme = preference
	document.cookie = `${THEME_COOKIE}=${preference}; Path=/; Max-Age=${THEME_COOKIE_MAX_AGE_SECONDS}; SameSite=Lax`

	// Force a style recalculation with transitions off before turning them back on.
	void getComputedStyle(document.body).color
	requestAnimationFrame(() => pauseTransitions.remove())
}

export type ColorThemeId = 'emerald' | 'coffee' | 'ocean' | 'amber';

export interface ThemeOption {
  id: ColorThemeId;
  label: string;
  swatch: string;
}

export const THEME_OPTIONS: ThemeOption[] = [
  { id: 'emerald', label: 'Daye Green', swatch: '#0E6B45' },
  { id: 'coffee', label: 'Coffee Roast', swatch: '#6D3B1A' },
  { id: 'ocean', label: 'Ocean Freight', swatch: '#1D5B9B' },
  { id: 'amber', label: 'Harvest Gold', swatch: '#9A5B13' },
];

export interface ThemePreferences {
  colorTheme: ColorThemeId;
  darkMode: boolean;
}

const THEME_STORAGE_KEY = 'daye_bensa_theme_prefs_v1';

export function loadThemePreferences(): ThemePreferences {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ThemePreferences>;
      const validTheme = THEME_OPTIONS.some((t) => t.id === parsed.colorTheme)
        ? (parsed.colorTheme as ColorThemeId)
        : 'emerald';
      return {
        colorTheme: validTheme,
        darkMode: Boolean(parsed.darkMode),
      };
    }
  } catch {
    // ignore storage errors
  }
  return { colorTheme: 'emerald', darkMode: false };
}

export function saveThemePreferences(prefs: ThemePreferences): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

export function applyThemeToDocument(prefs: ThemePreferences): void {
  const root = document.documentElement;
  if (prefs.darkMode) {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  root.setAttribute('data-theme', prefs.colorTheme);
}

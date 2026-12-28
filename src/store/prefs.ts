import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * The ONLY persisted store. Holds small preferences — never file contents,
 * never conversion output. localStorage is not a file store.
 */
type PrefsState = {
  theme: "light" | "dark" | "system";
  favorites: string[];
  recents: string[];
  localeBannerDismissed: boolean;
  setTheme: (theme: PrefsState["theme"]) => void;
  toggleFavorite: (slug: string) => void;
  pushRecent: (slug: string) => void;
  dismissLocaleBanner: () => void;
};

export const usePrefs = create<PrefsState>()(
  persist(
    (set) => ({
      theme: "system",
      favorites: [],
      recents: [],
      localeBannerDismissed: false,
      setTheme: (theme) => set({ theme }),
      toggleFavorite: (slug) =>
        set((state) => ({
          favorites: state.favorites.includes(slug)
            ? state.favorites.filter((s) => s !== slug)
            : [...state.favorites, slug],
        })),
      pushRecent: (slug) =>
        set((state) => ({
          recents: [slug, ...state.recents.filter((s) => s !== slug)].slice(0, 8),
        })),
      dismissLocaleBanner: () => set({ localeBannerDismissed: true }),
    }),
    { name: "file-tools-prefs", version: 1 },
  ),
);

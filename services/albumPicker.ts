import { createStore } from "@/services/store";

// The photos to put in an album, while the list of albums is open.
export const albumPicker = createStore<{ ids: number[]; onAdded?: () => void } | null>(null);

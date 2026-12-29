import type { Rect, TimelineItem } from "@/services/gridLayout";
import { createStore } from "@/services/store";

// The photo that is open full screen. It is drawn above the tabs, by the root layout.
export type OpenPhoto = {
  items: TimelineItem[];
  index: number;
  rect: Rect; // the thumbnail it grows out of
  reveal: (id: number) => Rect | null; // the thumbnail to shrink back into
};

export const viewer = createStore<OpenPhoto | null>(null);

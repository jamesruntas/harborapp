import { createStore } from "@/services/store";

// Whether videos play with sound. Kept from one video to the next.
export const sound = createStore(false);

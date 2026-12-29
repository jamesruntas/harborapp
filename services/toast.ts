import { createStore } from "@/services/store";

export type Toast = {
  text: string;
  progress?: number; // 0 to 1; stays until replaced
  onCancel?: () => void;
  icon?: "done" | "problem";
};

export const toast = createStore<Toast | null>(null);

let timer: ReturnType<typeof setTimeout> | undefined;

export function showToast(next: Toast) {
  clearTimeout(timer);
  toast.set(next);
  if (next.progress === undefined) timer = setTimeout(() => toast.set(null), 3500);
}

export const hideToast = () => toast.set(null);

import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Formats an integer amount of cents as dollars, e.g. 8000 -> "80.00". */
export function centsToDollars(cents: number) {
  return (cents / 100).toFixed(2);
}

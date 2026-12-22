// Contact address shown wherever users are pointed to support. Support links
// are hidden when it is not configured, rather than pointing at an address
// nobody reads.
export const SUPPORT_EMAIL: string | null =
  process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() || null;

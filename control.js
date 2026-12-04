// Layout of the memory the page and the game's worker share (Int32 slots).
export const SLEEP = 0;          // the worker sleeps on this slot between frames
export const FAST = 1;           // 1 while fast-forward is on
export const KEYS_WRITTEN = 2;   // key events the page has written (counts up)
export const KEYS_READ = 3;      // key events the worker has taken
export const CLASSIC = 4;        // 1 while the original CGA picture is shown instead of the modern look
export const RING = 16;          // the key events: scan code | 0x100 when pressed
export const RING_SIZE = 256;    // a power of two
export const SLOTS = RING + RING_SIZE;

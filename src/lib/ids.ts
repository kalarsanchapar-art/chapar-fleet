let counter = 0;

/** Short, collision-resistant id for client-side records. */
export function createId(prefix = 'id'): string {
  counter = (counter + 1) % 10000;
  const random = Math.random().toString(36).slice(2, 7);
  return `${prefix}-${Date.now().toString(36)}${counter.toString(36)}${random}`;
}

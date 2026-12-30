/**
 * The Zen garden opens at "/". Specs about the older home choose it the way a
 * person would, with the saved preference, so they keep testing what they were written for.
 */
export const oldHome = (origin: string) => ({
  cookies: [],
  origins: [{ origin: new URL(origin).origin, localStorage: [{ name: 'flags.gardenHome', value: 'false' }] }],
});

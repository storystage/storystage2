/**
 * Models whose makers have them face away (-Z), which StoryStage turns round to face the front.
 * Their joints' own axes come round with them, so forwards and backwards, and rolling left and
 * right, are the other way about from everyone else's (issue 1441). The stage puts that right, and
 * whatever reads a joint's turn from a file must do the same.
 */

/** The node our own import and conversion put over a model they turn round, in its file. */
export const TURN_NODE = 'storystage-face-plus-z';

/**
 * Whether a model's glTF JSON is one of these: a VRM 0.x avatar, which the stage turns itself, or a
 * file already turned round (an imported VRM 0.x avatar, or one of Alice's). Nothing else has it.
 */
export function isTurnedRound(json: unknown): boolean {
  const { nodes, extensions } = (typeof json === 'object' && json !== null ? json : {}) as {
    readonly nodes?: unknown;
    readonly extensions?: { readonly VRM?: unknown } | null;
  };
  if (extensions?.VRM) return true;
  return (
    Array.isArray(nodes) &&
    nodes.some((n: { readonly name?: unknown } | null) => n?.name === TURN_NODE)
  );
}

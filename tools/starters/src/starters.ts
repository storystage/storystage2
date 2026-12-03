/** Every story starter, in the order New film offers them (16.10). */
import type { StarterSpec } from './build.ts';
import { grannysVisitor } from './starters/grannys-visitor.ts';
import { owlAndTheKey } from './starters/owl-and-the-key.ts';

export const STARTERS: readonly StarterSpec[] = [owlAndTheKey, grannysVisitor];

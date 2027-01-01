/**
 * The Story API blocks and questions a step can use (`docs/spec/04-prompter.md` section 6.11). One
 * that only films from Alice have (`importedOnly`, such as a joint that moves) isn't here, so a
 * plan, a build and the step editor find no such block. A film that has one keeps it, and its code
 * is sent with the rest.
 *
 * It isn't `isOffered`: that also leaves out a block something better has replaced, which a plan
 * made before may still ask.
 */
import { entriesOf, findEntry, type ApiClass, type ApiEntry } from '@storystage/story-api';

const canPlan = (entry: ApiEntry): boolean => entry.importedOnly !== true;

export const stepEntriesOf = (cls: ApiClass): readonly ApiEntry[] => entriesOf(cls).filter(canPlan);

export function stepEntry(cls: ApiClass, name: string): ApiEntry | undefined {
  const entry = findEntry(cls, name);
  return entry && canPlan(entry) ? entry : undefined;
}

import type { Stage } from '@storystage/stage';
import { FakeStage } from '@storystage/stage/testing';
import type { ShownStage } from './makeStage.ts';

/** For tests: a stage whose graphics can go, as a real one's do. */
export class LosingStage extends FakeStage {
  private readonly goneListeners = new Set<() => void>();
  onGraphicsLost(listener: () => void): () => void {
    this.goneListeners.add(listener);
    return () => void this.goneListeners.delete(listener);
  }
  /** The device's graphics go. */
  lose(): void {
    for (const listener of [...this.goneListeners]) listener();
  }
  get shown(): ShownStage {
    return this as Stage;
  }
}

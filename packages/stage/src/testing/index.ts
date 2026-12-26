/** `@storystage/stage/testing`: the fake stage and the contract's test suite (WP0.8, WP18.1). */
export { FakeStage, hashState, type FakeStageCall, type FakeStageOptions } from './fake-stage.ts';
export { SETUP, cmd, describeStageContract } from './conformance.ts';
export { describeEditableStageContract } from './editing-conformance.ts';
export { describeViewerDragContract } from './viewer-drag-conformance.ts';
export { describeViewerMovesContract } from './viewer-moves-conformance.ts';

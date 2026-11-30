/**
 * The one place that names a model (decision 0019, `docs/spec/04-prompter.md` section 1.3).
 * Mode routing (WP24.3, the owner's choice of 30 Nov 2026): Explain and the script check run on
 * Haiku 5.5, after two evaluation runs on it (13.7). The story coach stays on Opus 5.5, as story
 * allows no failures and Haiku had one in each run. Haiku 5.5 has no server-side fallback.
 */
import type { PrompterMode } from './transport.ts';

export interface ModeSettings {
  readonly model: string;
  readonly effort: 'low' | 'medium';
  /** Thinking counts towards it, so it leaves room for that as well as the reply. */
  readonly maxTokens: number;
  /** Ask for `fallbacks: "default"` (spec 04, section 1.4). */
  readonly fallback: boolean;
}

const READ_ONLY: ModeSettings = {
  model: 'claude-opus-5-5',
  effort: 'low',
  maxTokens: 16000,
  fallback: true,
};
/** Explain and the script check: the read-only settings on Haiku 5.5, with no fallback. */
const EXPLAINING: ModeSettings = {
  model: 'claude-haiku-5-5',
  effort: 'low',
  maxTokens: 16000,
  fallback: false,
};
const BUILDING: ModeSettings = {
  model: 'claude-opus-5-5',
  effort: 'medium',
  maxTokens: 32000,
  fallback: true,
};

export const MODE_SETTINGS: Readonly<Record<PrompterMode, ModeSettings>> = {
  explain: { ...EXPLAINING },
  storyCoach: { ...READ_ONLY },
  scriptCheck: { ...EXPLAINING },
  showMeHow: { ...BUILDING },
  buildIt: { ...BUILDING },
};

/** The models with a server-side refusal fallback (section 1.4). Haiku 5.5 has none. */
export const FALLBACK_MODELS: ReadonlySet<string> = new Set(['claude-opus-5-5']);

/**
 * A mode's settings on another model (section 1.3): the same effort and `max_tokens`, and the
 * fallback only where that model has one. It is what the table becomes when routing moves a mode
 * (WP24.3), and what the evaluation sends to try a model before then (13.7).
 */
export function settingsOn(mode: PrompterMode, model: string): ModeSettings {
  return { ...MODE_SETTINGS[mode], model, fallback: FALLBACK_MODELS.has(model) };
}

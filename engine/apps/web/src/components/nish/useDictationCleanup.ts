import { postProcessEnvironmentTranscript } from "@t3tools/client-runtime/voice-input";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import { resolveSpeechVocabulary } from "@t3tools/shared/speech";
import * as Option from "effect/Option";

import { useClientSettings, useEnvironmentSettings } from "../../hooks/useSettings";
import { runEnvironmentSpeech } from "../../speech/runEnvironmentSpeech";
import {
  chooseTranscriptCleanup,
  readCleanupGrant,
  useCleanupGrant,
} from "../../speech/voiceConsent";
import { useEnvironment } from "../../state/environments";
import { useEnvironmentScope, usePreparedConnection } from "../../state/session";

const CONTEXT_LIMIT = 1_024;

/**
 * T3's transcript cleanup (Settings → Voice → Clean up transcripts) for the phone's own recognizer: the same
 * opt-in, prompt, dictionary and cleanup model, with the draft before the words as context. Text only, never audio.
 */
export function useNishDictationCleanup(input: {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId | null;
  readonly projectName: string | null;
}) {
  const capabilities = useEnvironment(input.environmentId)?.serverConfig?.environment.capabilities;
  const connection = Option.getOrNull(usePreparedConnection(input.environmentId));
  const allowed = useEnvironmentScope(input.environmentId, AuthOrchestrationOperateScope);
  const prepared =
    allowed && (capabilities?.voiceTranscription || capabilities?.cloudVoiceTranscription)
      ? connection
      : null;
  const settings = useClientSettings();
  const projectWords = useEnvironmentSettings(
    input.environmentId,
    (all) => resolveProjectSettings(all, input.projectId).settings.speechProjectCustomWords,
  );
  const grant = useCleanupGrant();

  /** The cleaned words, or null when cleanup is off or can't run here. */
  const clean = (transcript: string, before: string, signal: AbortSignal): Promise<string> | null => {
    const startedWith = readCleanupGrant();
    if (!prepared || startedWith === null || !transcript.trim()) return null;
    const cue = settings.speechCorrectionWord;
    const { speechCustomWords } = resolveSpeechVocabulary({
      personal: settings.speechCustomWords,
      project: projectWords,
      hints: [cue, input.projectName ?? ""],
    });
    const text = before.slice(-CONTEXT_LIMIT);
    return runEnvironmentSpeech(
      postProcessEnvironmentTranscript(
        prepared,
        transcript,
        { text, selection: { start: text.length, end: text.length } },
        {
          speechCustomWords,
          speechPostProcessingPrompt: settings.speechPostProcessingPrompt,
          ...(cue.trim() ? { speechCorrectionWord: cue } : {}),
        },
        () => readCleanupGrant() === startedWith,
      ),
      { signal },
    ).then((result) => result.text);
  };

  return {
    available: prepared !== null,
    on: grant !== null,
    toggle: () => chooseTranscriptCleanup(grant === null),
    clean,
  };
}

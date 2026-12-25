package aaa.corex.ai

/**
 * Phase 2/3 hooks — intentionally NOT implemented in phase 1.
 *
 * Phase 2 (Assistant): CorexVoiceInteractionService +
 * VoiceInteractionSessionService, registered as the default digital
 * assistant, so Corex can be invoked from home/lock screen like Gemini
 * (power-button hold / gesture), listening and speaking. Manifest entries
 * are stubbed as comments in AndroidManifest.xml.
 *
 * Phase 3 (Agent): CorexAccessibilityService to tap/type/scroll/search
 * inside other apps (generic, all apps equal), with:
 *  - step-by-step progress shown to the user,
 *  - permission prompt before important actions (send message, call,
 *    delete, money/purchase, settings change),
 *  - emergency stop button,
 *  - hard refusal for lock screen / password / OTP / banking flows.
 */
object Hooks {
    const val PHASE_2_DEFAULT_ASSISTANT = "TODO phase 2"
    const val PHASE_3_ACCESSIBILITY_AGENT = "TODO phase 3"
}

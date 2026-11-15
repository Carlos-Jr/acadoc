export {
  ASSISTANT_TIMEOUT_MS,
  DEFAULT_ASSISTANT_RATE_PER_HOUR,
  DEFAULT_DEEPSEEK_BASE_URL,
  DEFAULT_DEEPSEEK_MODEL,
  DEFAULT_DEEPSEEK_VISION_MODEL,
  assistantAvailable,
  getAssistantConfig,
  type AssistantConfig,
} from './config.js';
export { AssistantError, type AssistantErrorKind } from './errors.js';
export { AssistantService, MODE_PARAMETERS, TEXT_ONLY_FALLBACK_NOTE, type SuggestOptions } from './service.js';
export { AssistantRateLimiter } from './rate-limit.js';
export {
  prepareVisionImage,
  visionDataUrl,
  VISION_MAX_BYTES,
  VISION_MIME_TYPES,
  type VisionImage,
  type VisionImageFailure,
  type VisionImageResult,
} from './image.js';
export {
  AssistantSettingsStore,
  createAssistantSettingsStore,
  normalizeBaseUrl,
  resolveAppSecret,
  type AssistantSettingsStoreOptions,
} from './settings.js';
export {
  CONNECTION_MESSAGES,
  testAssistantConnection,
  type ConnectionTestResult,
} from './connection-test.js';
export { registerAssistantAdminRoutes, type AssistantAdminRoutesDeps } from './admin-routes.js';
export type { AssistantDocumentContext } from './prompts.js';

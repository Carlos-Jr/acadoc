// Assistente de escrita. O editor monta AssistantBubbleButton no menu de seleção e
// dispara window CustomEvent 'editmytex:assistant' para os demais modos (legenda, equação, continuar).
import { mountAssistantEventHost } from './eventHost';

mountAssistantEventHost();

export { AssistantBubbleButton, dispatchAssistantEvent } from './AssistantBubbleButton';
export type { AssistantBubbleButtonProps } from './AssistantBubbleButton';
export {
  closeAssistantEventHost,
  mountAssistantEventHost,
  resetAssistantEventHost,
} from './eventHost';
export type { AssistantEventDetail } from './eventHost';
export { AssistantPopover } from './AssistantPopover';
export type { AssistantPopoverProps } from './AssistantPopover';
export { useAssistant, suggestionValue } from './useAssistant';
export {
  assistantStatusKey,
  getAssistantStatus,
  refreshAssistantStatus,
  resetAssistantStatus,
  resetProjectRoles,
  useAssistantStatus,
  useProjectAccess,
  useProjectRole,
} from './status';
export { serializeSelection } from './serialize';
export type { SerializedSelection } from './serialize';
export { diffAssistantText } from './diff';
export type { AssistantDiffPart } from './diff';
export { streamAssistant } from './stream';
export { AssistantChatPanel, INITIAL_SUGGESTIONS } from './chat/AssistantChatPanel';
export type { AssistantChatPanelProps } from './chat/AssistantChatPanel';
export { useAssistantChat } from './chat/useAssistantChat';
export type { UseAssistantChatOptions, UseAssistantChatResult } from './chat/useAssistantChat';
export { loadInstructionHistory, rememberInstruction } from './history';
export { quickActions } from './actions';

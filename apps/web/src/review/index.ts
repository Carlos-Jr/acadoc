// Verificação do documento: lógica pura (checks) e painel da barra lateral.
export { ReviewPanel } from './ReviewPanel';
export type { ReviewPanelProps } from './ReviewPanel';
export {
  categoryFor,
  evaluateDocument,
  groupIssues,
  groupSuggestions,
  loadReviewData,
  navigateToIssue,
  openIssueSettings,
  plural,
  splitIssues,
  SEVERITY_LABEL,
  type IssueCategory,
  type IssueGroup,
  type ReviewData,
  type SuggestionGroup,
} from './checks';
export {
  MISSING_SPACE_CODE,
  SENTENCE_START_CODE,
  TEXT_CHECK_CODES,
  checkTextStyle,
  checkTextStyleForChapters,
  isTextCheck,
  textIssueLocation,
  type TextCheckCode,
  type TextIssueLocation,
} from './textChecks';
export {
  EMPTY_IGNORE_STATE,
  canDisableCheck,
  disableCheck,
  disabledTextChecks,
  enableChecks,
  filterIgnoredIssues,
  ignoreOccurrence,
  ignoreStorageKey,
  isIssueIgnored,
  issueIgnoreKey,
  readIgnoreState,
  writeIgnoreState,
  type ReviewIgnoreState,
} from './ignore';

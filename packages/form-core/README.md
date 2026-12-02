# @earcanjos/form-core

Questionnaire engine core: branching/visibility, answer semantics, locale remap, survey files, management/changelog, migration detection, roles, build identity, contrast, download helpers.

## Install

```bash
npm install @earcanjos/form-core
```

## Usage

```ts
import { getVisibleQuestions, pruneHiddenAnswers } from '@earcanjos/form-core/branching';
import { hasAnswerValue, countMissingRequired } from '@earcanjos/form-core/answers';
import { changelogFieldLabel, formatChangelogEntry } from '@earcanjos/form-core/management';
```

## Exports

### `answers`

- `parseLocalizedNumber`
- `formatLocalizedNumber`
- `hasAnswerValue`
- `nonEmptyToAnswer`
- `trimmedToAnswer`
- `answerAsInputValue`
- `stableStringify`
- `countMissingRequired`

### `branching`

- `isPredicate`
- `evaluatePredicate`
- `evaluateCondition`
- `isQuestionVisible`
- `getVisibleQuestions`
- `pruneHiddenAnswers`

### `build-identity`

- `shortHash`
- `canonicalJson`
- `HashedFile`

### `contrast`

- `AA_NORMAL_TEXT`
- `AA_LARGE_TEXT`
- `Rgb`
- `parseColor`
- `flatten`
- `relativeLuminance`
- `contrastRatio`
- `meetsContrast`
- `AuditedPair`
- `AUDITED_PAIRS`

### `download`

- `exportToJSON`
- `generateFilename`
- `downloadBlob`
- `downloadFile`

`./export` still works as a deprecated alias re-exporting these (removed only
with the owner's yes).

### `locale-answers`

- `remapAnswersToSurvey`

### `management`

- `appendChangeLog`
- `changedInstanceFields`
- `changedFields`
- `withChangeLog`
- `TranslateFn`
- `changelogFieldLabel`
- `formatChangelogEntry`
- `lastChangedAt`
- `DefaultListInput`
- `selectDefaultInstances`

### `migration`

- `DiffQuestion`
- `TypeChangeRow`
- `OptionsChangeRow`
- `SurveyQuestionDiff`
- `SurveyMigration`
- `diffSurveyQuestions`
- `parseSurveySnapshot`
- `detectSurveyMigration`

### `roles`

- `SessionContext`
- `LocalUser`
- `RoleStorageOptions`
- `canEdit`
- `getCurrentRole`
- `getCurrentUser`
- `createSurveyInstance`

### `survey-files`

- `parseSurveyFile`
- `surveyFileFor`
- `surveyFileForLocale`
- `buildSurveySetUrl`

## License
MIT

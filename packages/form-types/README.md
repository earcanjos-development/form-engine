# @earcanjos/form-types

Shared domain types and Zod schemas (Survey, Question, Response, GeoPoint, SurveyInstance) plus ISO-date validation. Leaf package — no @earcanjos deps.

## Install

```bash
npm install @earcanjos/form-types
```

## Usage

```ts
import { SurveySchema, QuestionSchema, ResponseSchema, isValidIsoCalendarDate } from '@earcanjos/form-types';
```

## Exports

### `instance`

- `ChangeField`
- `ChangelogEntry`
- `SurveyInstance`
- `NewSurveyInstance`

### `iso-date`

- `isValidIsoCalendarDate`

### `models`

- `Role`
- `QuestionType`
- `NumberAnswer`
- `DateAnswer`
- `TextareaAnswer`
- `AnswerValue`
- `PredicateOperator`
- `Predicate`
- `LegacyCondition`
- `Question`
- `SurveySet`
- `SurveyDefinition`
- `ImageAttachment`
- `GeoPoint`
- `Response`
- `JSONExport`
- `CSVRow`
- `SurveyProvider`
- `CatalogEntry`

### `wire-schemas`

- `ResponseWireSchema`
- `SurveyWireSchema`

### `schemas`

- `NumberAnswerSchema`
- `DateAnswerSchema`
- `TextareaAnswerSchema`
- `AnswerValueSchema`
- `AnswersSchema`
- `PredicateSchema`
- `LegacyConditionSchema`
- `SurveySetSchema`
- `SurveySchema`
- `ChangeFieldSchema`
- `ChangelogEntrySchema`
- `MAX_CHANGELOG_ENTRIES`
- `QuestionSchema`
- `ImageAttachmentSchema`
- `GeoPointSchema`
- `ResponseSchema`
- `SurveyFromSchema`
- `QuestionFromSchema`
- `ResponseFromSchema`
- `ImageAttachmentFromSchema`
- `GeoPointFromSchema`
- `AnswerValueFromSchema`
- `ChangeFieldFromSchema`
- `ChangelogEntryFromSchema`

## License
MIT

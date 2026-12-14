# @earcanjos/form-zip

Survey ZIP export/import (fflate) with hostile-archive validation (size caps, magic bytes, path traversal guards).

## Install

```bash
npm install @earcanjos/form-zip
```

## Usage

```ts
import { buildResponseZip, parseResponseZip } from '@earcanjos/form-zip';
```

## Exports

### `zip`

- `ZIP_ENTRY_RESPONSE`
- `ZIP_ENTRY_SURVEY`
- `ZIP_ENTRY_CHANGELOG`
- `ZIP_MEDIA_PREFIX`
- `MAX_ZIP_MEDIA_ENTRY_BYTES`
- `MAX_ZIP_DATA_ENTRY_BYTES`
- `MAX_ZIP_ENTRIES`
- `MAX_ZIP_TOTAL_BYTES`
- `ParsedResponseZip`

## License
MIT

# @earcanjos/form-media

Media pipeline: magic-byte image format detection, canvas compression, filename sanitization. Browser-only canvas helpers; format/filename are universal.

## Install

```bash
npm install @earcanjos/form-media
```

## Usage

```ts
import { sniffImageMime, mimeMatchesSniff } from '@earcanjos/form-media/image-format';
import { sanitizeFilename, displayFilename } from '@earcanjos/form-media/filename';
```

## Exports

### `filename`

- `sanitizeFilename`
- `displayFilename`

### `image-format`

- `SUPPORTED_IMAGE_MIMES`
- `SupportedImageMime`
- `sniffImageMime`
- `mimeMatchesSniff`

### `images`

- `MAX_IMAGE_BYTES`
- `MAX_IMAGE_EDGE`
- `IMAGE_QUALITY`
- `MAX_IMAGES_PER_QUESTION`
- `MAX_RESPONSE_IMAGE_BYTES`
- `base64Bytes`
- `fitWithin`
- `ImageDimensions`
- `validateImage`

## License
MIT

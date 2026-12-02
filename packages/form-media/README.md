# @earcanjos/form-media

Media pipeline: magic-byte image format detection, canvas compression, filename sanitization, and a framework-free getUserMedia camera controller. Browser-only canvas/camera helpers; format/filename are universal.

## Install

```bash
npm install @earcanjos/form-media
```

## Usage

```ts
import { sniffImageMime, mimeMatchesSniff } from '@earcanjos/form-media/image-format';
import { sanitizeFilename, displayFilename } from '@earcanjos/form-media/filename';
import { createCameraController } from '@earcanjos/form-media/camera';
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
- `decodeImageDimensions`
- `validateImage`
- `validateImageFile`
- `captureImage`
- `compressImage`
- `handleImageSelection`
- `fileToAttachment`

### `camera`

- `createCameraController`
- `CameraState`
- `CaptureBlocked`
- `CameraController`
- `CameraControllerOptions`

The controller owns the getUserMedia lifecycle: start/close, device
enumeration and persistence, the stale-ticket rule (a stream that arrives
after a close or a newer start is stopped on arrival), the
stored-device-falls-back-to-default rule, the one-camera-app-wide claim, the
black-frame capture guard and the busy-preview sampling guard. The consumer
renders: it binds `getStream()` to its `<video>`, maps states and hints to
its own texts, and mirrors values through `subscribe()`. Works without any
UI framework; a Vue composable is ~30 lines on top.

## License
MIT

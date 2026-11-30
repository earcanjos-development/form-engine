---
name: earcanjos-image-pipeline
description: Use when a phone form captures photos that must not exhaust storage - canvas compression with graceful fallback, stored-byte accounting, per-question and per-response ceilings.
---

# The image pipeline: compress on the way in, account for what is stored

## Every file is compressed before it is stored

Phone cameras produce 4000px JPEGs, and base64 adds ~37% - a handful of raw photos exhausts
IndexedDB and takes the tab with it. `captureImage()` runs every file through canvas compression
(1600px long edge, JPEG q0.75) before storage.

## Record the stored size, not the picked size

The attachment records what was **actually stored** (post-compression byte count). Caps and
ceilings then mean something: per-question (6) and per-response (a stored-byte budget across all
questions - capture order wins; over-budget attachments are dropped with feedback).

## Fallbacks are part of the contract

Where canvas is unavailable (test environments, hardened browsers) compression falls back to the
original data URL rather than failing the capture. Corrupt attachments must not take a whole
export down - skip them and keep building.

## Required photo questions are answered by attachments

Image answers live in an attachments array, not in the form's answer map. Required-question
validation must treat a non-empty attachment list as the answer - see the offline-forms skill.

## In code

In a JS or TS app, import these from the published packages (earcanjos-development/form-engine, framework-free) instead of writing them again. The package is the code; this skill is the why. Each subpath import pulls in only that module.

- `@earcanjos/form-media/images`: `captureImage`, `compressImage`, `handleImageSelection`, `base64Bytes`; the limits `MAX_IMAGE_EDGE` (1600), `IMAGE_QUALITY` (0.75), `MAX_IMAGES_PER_QUESTION` (6), `MAX_RESPONSE_IMAGE_BYTES`
- `@earcanjos/form-media/image-format`: `sniffImageMime`, `mimeMatchesSniff` (trust the bytes, not the file name)

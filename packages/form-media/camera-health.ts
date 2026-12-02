// Black-frame guard for a live camera preview (N3.1 follow-up, moved from
// inquerito-casa). Some devices (virtual cameras like OBS, or a camera another
// app holds) open a stream that paints only black frames. The guard samples
// the preview after it goes live and, if every sample is black, surfaces a
// hint — it never switches devices on its own.
//
// Browser-only glue (drawing the <video> to an offscreen canvas, reading the
// pixels) lives in ./camera.ts: jsdom has no canvas and cannot decode frames,
// so everything that touches pixels is untestable there. The decision logic
// below is pure and fully tested.

/** How many frame samples the guard collects before judging the preview. */
export const BUSY_HINT_SAMPLE_BUDGET = 4;

/** Total sampling attempts (samples + "no frame painted yet" retries). */
export const BUSY_HINT_MAX_ATTEMPTS = 8;

/** RGB values at or below this are codec noise around black, not a picture. */
const BLACK_CHANNEL_TOLERANCE = 24;

/**
 * True when sampled RGBA pixels carry no visible picture — all black, or an
 * empty buffer (nothing was drawn). Pixels are sampled on a stride so a full
 * frame stays cheap to judge.
 */
export function looksBlackFrame(pixels: ArrayLike<number>): boolean {
  const pixelCount = Math.floor(pixels.length / 4);
  if (pixelCount === 0) {
    return true;
  }
  const stride = Math.max(1, Math.floor(pixelCount / 64));
  for (let i = 0; i < pixelCount; i += stride) {
    const at = i * 4;
    if (
      pixels[at] > BLACK_CHANNEL_TOLERANCE ||
      pixels[at + 1] > BLACK_CHANNEL_TOLERANCE ||
      pixels[at + 2] > BLACK_CHANNEL_TOLERANCE
    ) {
      return false;
    }
  }
  return true;
}

/**
 * The busy-camera hint fires only when the whole first budget of samples
 * agreed the frame is black — a single dark frame is not evidence. While the
 * budget is still pending, another attempt could show a healthy frame, so the
 * answer stays no.
 */
export function shouldHintBusyCamera(samples: readonly boolean[]): boolean {
  if (samples.length < BUSY_HINT_SAMPLE_BUDGET) {
    return false;
  }
  return samples.slice(0, BUSY_HINT_SAMPLE_BUDGET).every((black) => black);
}

import { claimCamera, unclaimCamera } from "./camera-claim.js";
import {
  BUSY_HINT_MAX_ATTEMPTS,
  BUSY_HINT_SAMPLE_BUDGET,
  looksBlackFrame,
  shouldHintBusyCamera,
} from "./camera-health.js";

/** The camera lifecycle states a consumer renders. */
export type CameraState = "idle" | "starting" | "live" | "denied" | "unavailable";

/** Why the last capture attempt produced nothing; null when it produced a photo. */
export type CaptureBlocked = "not-ready" | "black" | null;

// Positive list of the states where swapping cameras makes sense: the
// selector stays mounted so a device can be picked before opening; only the
// denied state hides it (permission is the problem, not the device).
const SELECTOR_STATES: readonly string[] = ["idle", "starting", "live", "unavailable"];

// Black-frame guard sampling: the preview is drawn to a small offscreen
// canvas — 64x48 is enough to judge "black", too small to cost anything.
const BUSY_GUARD_SAMPLE_WIDTH = 64;
const BUSY_GUARD_SAMPLE_HEIGHT = 48;
const BUSY_GUARD_FIRST_DELAY_MS = 400;
const BUSY_GUARD_RETRY_DELAY_MS = 350;

export interface CameraControllerOptions {
  /** Receives each captured photo; the controller releases the camera after. */
  onCaptured: (file: File) => void;
  /** The <video> preview element frames are read from, read at use time. */
  getVideo: () => HTMLVideoElement | null;
  /** While true, start is a no-op (the consumer's disabled state). */
  isDisabled?: () => boolean;
  /** localStorage key that persists the chosen device across sessions. */
  storageKey?: string;
  /** Label for devices that report none (before permission); i18n is the consumer's. */
  fallbackDeviceLabel?: (index: number) => string;
  /** getUserMedia seam; defaults to navigator.mediaDevices.getUserMedia. */
  getUserMedia?: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
  /** enumerateDevices seam; defaults to navigator.mediaDevices.enumerateDevices. */
  enumerateDevices?: () => Promise<MediaDeviceInfo[]>;
}

/**
 * N3.1 — live camera via getUserMedia, framework-free (moved from
 * inquerito-casa, Track L4). The camera is held only while wanted (owner:
 * "the app must not hold the camera hostage"): the stream opens on start and
 * is released the moment a photo is taken, the camera is closed, another
 * consumer claims it, or the controller is disposed. The CAPTURE itself is
 * judged too: a frame that is not ready, or one that draws black, is refused
 * instead of stored as a black picture.
 *
 * The consumer keeps the rendering: it binds getStream() to its <video>, maps
 * states and hints to its own texts, and mirrors values into its reactivity
 * through subscribe(). A thin composable wraps this controller; the rendered
 * contract (elements, data-actions, states) never lives here.
 */
export interface CameraController {
  getState(): CameraState;
  getStream(): MediaStream | null;
  getDevices(): MediaDeviceInfo[];
  getSelectedDeviceId(): string | null;
  selectorVisible(): boolean;
  busyHint(): boolean;
  captureBlocked(): CaptureBlocked;
  deviceLabel(device: MediaDeviceInfo, index: number): string;
  /** Listener fired after every state-affecting change; returns unsubscribe. */
  subscribe(listener: () => void): () => void;
  /** Mount work: availability check, enumeration, stored device. Never starts. */
  init(): Promise<void>;
  /** Opens the camera. allowFallback=false keeps an explicit device failure visible. */
  start(allowFallback?: boolean): Promise<void>;
  /** Releases the stream and returns to the closed state. Idempotent. */
  close(): void;
  /** Explicit device pick: restarts on it without silent fallback. */
  switchDevice(deviceId: string): Promise<void>;
  /** Captures a frame — refused while not ready or black, never stored blind otherwise. */
  capture(): void;
  /** Unmount work: close and drop every listener. */
  dispose(): void;
}

export function createCameraController(options: CameraControllerOptions): CameraController {
  const {
    onCaptured,
    getVideo,
    isDisabled = () => false,
    storageKey,
    fallbackDeviceLabel = (index: number) => `Camera ${index + 1}`,
  } = options;

  const getUserMedia =
    options.getUserMedia ??
    ((constraints: MediaStreamConstraints) => navigator.mediaDevices.getUserMedia(constraints));
  const enumerateDevicesImpl =
    options.enumerateDevices ?? (() => navigator.mediaDevices.enumerateDevices());

  let mediaStream: MediaStream | null = null;
  let state: CameraState = "idle";
  let devices: MediaDeviceInfo[] = [];
  let selectedDeviceId: string | null = null;
  let captureBlocked: CaptureBlocked = null;
  let busySamples: boolean[] = [];

  // Each start takes a ticket; closing, disposing or a newer start invalidates
  // it. getUserMedia resolves only after the permission prompt, and a stream
  // that arrives for a stale ticket is stopped on arrival — otherwise the
  // camera stays on with nothing showing it (the "hostage" the owner rejected).
  let startTicket = 0;

  // Each camera start starts a new guard generation; timers from an older one
  // become no-ops (stale token) instead of sampling a dead stream.
  let guardToken = 0;
  let guardTimer: ReturnType<typeof setTimeout> | null = null;

  const listeners = new Set<() => void>();

  function notify(): void {
    for (const listener of listeners) {
      listener();
    }
  }

  function hasGetUserMedia(): boolean {
    if (options.getUserMedia) {
      return true;
    }
    return typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
  }

  // --- devices ---------------------------------------------------------------

  function readStoredDevice(): string | null {
    if (!storageKey) {
      return null;
    }
    try {
      return localStorage.getItem(storageKey);
    } catch {
      return null; // storage unavailable (private window) — in-memory choice
    }
  }

  function storeDevice(deviceId: string): void {
    if (!storageKey) {
      return;
    }
    try {
      localStorage.setItem(storageKey, deviceId);
    } catch {
      // Storage unavailable — the choice stays in-memory.
    }
  }

  async function refreshDevices(): Promise<void> {
    try {
      const all = await enumerateDevicesImpl();
      devices = all.filter((device) => device.kind === "videoinput");
    } catch {
      // enumerateDevices rejected — fall back to the default-device behavior.
      devices = [];
    }
    notify();
  }

  /** Remembers a device both for this controller and across sessions. */
  function selectDevice(deviceId: string): void {
    selectedDeviceId = deviceId;
    storeDevice(deviceId);
    notify();
  }

  function deviceLabel(device: MediaDeviceInfo, index: number): string {
    return device.label || fallbackDeviceLabel(index);
  }

  // --- busy guard --------------------------------------------------------------

  function clearBusyGuard(): void {
    guardToken += 1;
    if (guardTimer !== null) {
      clearTimeout(guardTimer);
      guardTimer = null;
    }
    busySamples = [];
  }

  function sampleFrame(): boolean | null {
    const element = getVideo();
    if (!element || element.videoWidth === 0 || element.videoHeight === 0) {
      return null; // no frame painted yet — not evidence of black
    }
    const canvas = document.createElement("canvas");
    canvas.width = BUSY_GUARD_SAMPLE_WIDTH;
    canvas.height = BUSY_GUARD_SAMPLE_HEIGHT;
    const context = canvas.getContext("2d");
    if (!context) {
      return null; // canvas unavailable (jsdom, hardened browser) — guard silent
    }
    context.drawImage(element, 0, 0, canvas.width, canvas.height);
    return looksBlackFrame(context.getImageData(0, 0, canvas.width, canvas.height).data);
  }

  function beginBusyGuard(): void {
    const token = guardToken;
    let attempts = 0;
    const takeSample = (): void => {
      if (token !== guardToken || state !== "live") {
        return;
      }
      if (
        busySamples.length >= BUSY_HINT_SAMPLE_BUDGET ||
        attempts >= BUSY_HINT_MAX_ATTEMPTS
      ) {
        return;
      }
      attempts += 1;
      const black = sampleFrame();
      if (black === null) {
        // Nothing to judge yet — retry within the attempt cap.
        guardTimer = setTimeout(takeSample, BUSY_GUARD_RETRY_DELAY_MS);
        return;
      }
      busySamples.push(black);
      notify();
      if (black) {
        guardTimer = setTimeout(takeSample, BUSY_GUARD_RETRY_DELAY_MS);
      }
      // A healthy sample ends the guard: shouldHintBusyCamera can no longer fire.
    };
    guardTimer = setTimeout(takeSample, BUSY_GUARD_FIRST_DELAY_MS);
  }

  // --- stream lifecycle --------------------------------------------------------

  function stopStream(): void {
    mediaStream?.getTracks().forEach((track) => track.stop());
    mediaStream = null;
  }

  function close(): void {
    startTicket += 1;
    unclaimCamera(holder);
    stopStream();
    clearBusyGuard();
    captureBlocked = null;
    if (state === "live" || state === "starting") {
      state = "idle";
    }
    notify();
  }

  const holder = { release: () => close() };

  async function nextFrame(): Promise<void> {
    await new Promise<void>((resolve) => {
      const element = getVideo();
      if (!element) {
        resolve();
        return;
      }
      const onLoaded = (): void => {
        element.removeEventListener("loadeddata", onLoaded);
        resolve();
      };
      if (element.readyState >= 2) {
        resolve();
        return;
      }
      element.addEventListener("loadeddata", onLoaded);
    });
  }

  function videoConstraints(): MediaTrackConstraints {
    return selectedDeviceId
      ? { deviceId: { exact: selectedDeviceId } }
      : { facingMode: "environment" };
  }

  async function onCameraError(
    error: unknown,
    ticket: number,
    allowFallback: boolean,
  ): Promise<void> {
    if (ticket !== startTicket) {
      return; // a newer start, or a close, owns the state now
    }
    const name = error instanceof DOMException ? error.name : "";
    if (name === "NotAllowedError" || name === "PermissionDeniedError") {
      state = "denied";
      notify();
      return;
    }
    if (allowFallback && selectedDeviceId) {
      // The chosen device did not open (stale stored id, virtual camera shut
      // down, device held elsewhere). Fall back to the default camera instead
      // of leaving a dead camera. An explicit user switch never falls back —
      // it keeps the failure visible with the selector for a re-pick.
      selectedDeviceId = null;
      notify();
      await start();
      return;
    }
    state = "unavailable";
    notify();
  }

  async function start(allowFallback = true): Promise<void> {
    if (isDisabled()) {
      return;
    }
    clearBusyGuard();
    captureBlocked = null;
    state = "starting";
    startTicket += 1;
    const ticket = startTicket;
    notify();
    try {
      const media = await getUserMedia({ video: videoConstraints(), audio: false });
      if (ticket !== startTicket) {
        media.getTracks().forEach((track) => track.stop());
        return;
      }
      mediaStream = media;
      state = "live";
      notify();
      // Owning the claim releases whoever held the camera before us.
      claimCamera(holder);
      await nextFrame();
      if (ticket !== startTicket) {
        return; // closed while the first frame was on its way
      }
      // Labels populate only after permission; refresh the list and sync the
      // selection to the device the stream actually opened.
      await refreshDevices();
      const activeId = media.getVideoTracks()[0]?.getSettings().deviceId;
      if (activeId) {
        selectDevice(activeId);
      }
      beginBusyGuard();
    } catch (error) {
      await onCameraError(error, ticket, allowFallback);
    }
  }

  async function switchDevice(deviceId: string): Promise<void> {
    if (!deviceId || deviceId === selectedDeviceId) {
      return;
    }
    selectDevice(deviceId);
    // Silent unclaim first: the restart below must not close its own new
    // stream through the previous holder entry.
    unclaimCamera(holder);
    stopStream();
    // No silent fallback for an explicit pick: a failed switch keeps the
    // selector so the user can swap to another camera.
    await start(false);
  }

  // --- capture -----------------------------------------------------------------

  function emitCapture(canvas: HTMLCanvasElement): void {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          return;
        }
        onCaptured(new File([blob], `capture-${Date.now()}.jpg`, { type: "image/jpeg" }));
        // Photo taken — the camera goes back. Reopening is one tap; holding the
        // stream between photos is the "hostage" behavior the owner rejected.
        close();
      },
      "image/jpeg",
      0.9,
    );
  }

  function capture(): void {
    const element = getVideo();
    if (!element || !mediaStream || state !== "live") {
      return;
    }
    if (element.videoWidth === 0 || element.videoHeight === 0) {
      // The old code fell back to a 1600x1200 canvas here and JPEG-encoded an
      // empty (black) picture. No painted frame — no capture.
      captureBlocked = "not-ready";
      notify();
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = element.videoWidth;
    canvas.height = element.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) {
      // Hardened browser: pixels unreadable, so judge nothing and capture blind
      // (the pre-guard behavior) rather than block every photo.
      emitCapture(canvas);
      return;
    }
    context.drawImage(element, 0, 0, canvas.width, canvas.height);
    if (looksBlackFrame(context.getImageData(0, 0, canvas.width, canvas.height).data)) {
      captureBlocked = "black";
      notify();
      return;
    }
    emitCapture(canvas);
  }

  // --- mount / unmount -----------------------------------------------------------

  async function init(): Promise<void> {
    if (!hasGetUserMedia()) {
      state = "unavailable";
      notify();
      return;
    }
    await refreshDevices();
    const stored = readStoredDevice();
    if (stored) {
      // Honor the stored choice even when pre-permission enumeration cannot
      // confirm it — device ids can be empty or ephemeral before the first
      // grant. A stale id fails to open and falls back to the default camera.
      selectedDeviceId = stored;
      notify();
    }
    // The camera stays OFF until the consumer starts it: a form with several
    // image questions must not hold several live streams of the same camera.
  }

  function dispose(): void {
    close();
    listeners.clear();
  }

  return {
    getState: () => state,
    getStream: () => mediaStream,
    getDevices: () => devices,
    getSelectedDeviceId: () => selectedDeviceId,
    selectorVisible: () => devices.length > 1 && SELECTOR_STATES.includes(state),
    busyHint: () => shouldHintBusyCamera(busySamples),
    captureBlocked: () => captureBlocked,
    deviceLabel,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    init,
    start,
    close,
    switchDevice,
    capture,
    dispose,
  };
}

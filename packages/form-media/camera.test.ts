import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCameraController } from "./camera";
import type { CameraController, CameraControllerOptions } from "./camera";
import { claimCamera, unclaimCamera } from "./camera-claim";

// The controller is exercised through injected getUserMedia/enumerateDevices
// seams with the same fake devices/streams the app's component tests use.
// jsdom paints no video frames, so pixel judgement goes through canvas spies.

function fakeDevice(deviceId: string, label: string): MediaDeviceInfo {
  return {
    deviceId,
    label,
    kind: "videoinput",
    groupId: "group",
    toJSON: () => ({}),
  } as MediaDeviceInfo;
}

function fakeAudioDevice(deviceId: string): MediaDeviceInfo {
  return {
    deviceId,
    label: "Microphone",
    kind: "audioinput",
    groupId: "group",
    toJSON: () => ({}),
  } as MediaDeviceInfo;
}

function fakeStream(deviceId?: string): MediaStream {
  const stop = vi.fn();
  return {
    getTracks: () => [{ stop }],
    getVideoTracks: () => [{ getSettings: () => ({ deviceId }) }],
  } as unknown as MediaStream;
}

function deviceIdFrom(constraints: MediaStreamConstraints): string {
  const video = constraints.video as MediaTrackConstraints | undefined;
  const exact = video?.deviceId as { exact?: string } | undefined;
  return exact?.exact ?? "back";
}

function videoFrom(constraints: MediaStreamConstraints): MediaTrackConstraints {
  return constraints.video as MediaTrackConstraints;
}

interface MediaDevicesSeams {
  getUserMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
  enumerateDevices: () => Promise<MediaDeviceInfo[]>;
}

function mediaDevices(opts: {
  devices?: MediaDeviceInfo[];
  getUserMedia?: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
  enumerateError?: boolean;
}): MediaDevicesSeams {
  return {
    getUserMedia:
      opts.getUserMedia ??
      ((constraints: MediaStreamConstraints) =>
        Promise.resolve(fakeStream(deviceIdFrom(constraints)))),
    enumerateDevices: opts.enumerateError
      ? () => Promise.reject(new Error("enumerate failed"))
      : () => Promise.resolve(opts.devices ?? []),
  };
}

function fakeVideo(overrides: { videoWidth?: number; videoHeight?: number } = {}): HTMLVideoElement {
  return {
    videoWidth: 640,
    videoHeight: 480,
    readyState: 2,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    ...overrides,
  } as unknown as HTMLVideoElement;
}

/** Canvas spy whose getImageData answers a uniform channel value. */
function mockCanvasContext(channelFill: number): ReturnType<typeof vi.spyOn> {
  return vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage: vi.fn(),
    getImageData: () => ({ data: new Uint8ClampedArray(64 * 48 * 4).fill(channelFill) }),
  } as unknown as CanvasRenderingContext2D);
}

function mockToBlob(): void {
  Object.defineProperty(HTMLCanvasElement.prototype, "toBlob", {
    configurable: true,
    writable: true,
    value: (cb: BlobCallback) => cb(new Blob(["jpeg-bytes"], { type: "image/jpeg" })),
  });
}

describe("createCameraController", () => {
  const controllers: CameraController[] = [];
  let video: HTMLVideoElement | null = null;

  function makeController(overrides: Partial<CameraControllerOptions> = {}): {
    controller: CameraController;
    onCaptured: ReturnType<typeof vi.fn>;
    setVideo: (element: HTMLVideoElement | null) => void;
  } {
    const onCaptured = vi.fn();
    const controller = createCameraController({
      onCaptured,
      getVideo: () => video,
      ...overrides,
    });
    controllers.push(controller);
    return {
      controller,
      onCaptured,
      setVideo: (element) => {
        video = element;
      },
    };
  }

  beforeEach(() => {
    video = null;
    localStorage.clear();
  });

  afterEach(async () => {
    for (const controller of controllers) {
      controller.dispose();
    }
    controllers.length = 0;
    // Reset the module-level claim registry for the next test.
    const sacrificial = { release: () => {} };
    claimCamera(sacrificial);
    unclaimCamera(sacrificial);
    vi.restoreAllMocks();
    delete (HTMLCanvasElement.prototype as unknown as { toBlob?: unknown }).toBlob;
  });

  async function tick(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  it("reports unavailable when getUserMedia is not there", async () => {
    // No injected seams and jsdom ships no mediaDevices — the headless case.
    const { controller } = makeController();
    await controller.init();
    expect(controller.getState()).toBe("unavailable");
  });

  it("does not request the camera on init; start does", async () => {
    const seams = mediaDevices({ devices: [fakeDevice("back", "Back Camera")] });
    const getUserMedia = vi.spyOn(seams, "getUserMedia");
    const { controller } = makeController(seams);
    await controller.init();
    expect(getUserMedia).not.toHaveBeenCalled();

    await controller.start();
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(controller.getState()).toBe("live");
    expect(controller.getStream()).not.toBeNull();
  });

  it("start is a no-op while the consumer is disabled", async () => {
    const seams = mediaDevices({ devices: [fakeDevice("back", "Back Camera")] });
    const getUserMedia = vi.spyOn(seams, "getUserMedia");
    const { controller } = makeController({ ...seams, isDisabled: () => true });
    await controller.start();
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(controller.getState()).toBe("idle");
  });

  it("shows the denied state when the user blocks the camera", async () => {
    const { controller } = makeController({
      getUserMedia: () =>
        Promise.reject(new DOMException("Permission denied", "NotAllowedError")),
      enumerateDevices: () => Promise.resolve([fakeDevice("back", "Back Camera")]),
    });
    await controller.start();
    expect(controller.getState()).toBe("denied");
  });

  it("shows the unavailable state for non-permission failures", async () => {
    const { controller } = makeController({
      getUserMedia: () => Promise.reject(new DOMException("no device", "NotFoundError")),
      enumerateDevices: () => Promise.resolve([fakeDevice("back", "Back Camera")]),
    });
    await controller.start();
    expect(controller.getState()).toBe("unavailable");
  });

  it("releases the camera on close: tracks stop and the state goes idle", async () => {
    const { controller } = makeController(mediaDevices({}));
    await controller.start();
    const stream = controller.getStream();
    const track = stream!.getTracks()[0] as unknown as { stop: ReturnType<typeof vi.fn> };

    controller.close();
    expect(track.stop).toHaveBeenCalled();
    expect(controller.getStream()).toBeNull();
    expect(controller.getState()).toBe("idle");
  });

  it("lists only video inputs and falls back to numbered labels", async () => {
    const seams = mediaDevices({
      devices: [
        fakeDevice("front", "Front Camera"),
        fakeDevice("back", ""),
        fakeAudioDevice("mic"),
      ],
    });
    const { controller } = makeController(seams);
    await controller.init();
    const devices = controller.getDevices();
    expect(devices).toHaveLength(2);
    expect(devices.every((device) => device.kind === "videoinput")).toBe(true);

    expect(controller.deviceLabel(devices[0]!, 0)).toBe("Front Camera");
    expect(controller.deviceLabel(devices[1]!, 1)).toBe("Camera 2");
  });

  it("shows the selector only with several devices, never in the denied state", async () => {
    const several = mediaDevices({
      devices: [fakeDevice("front", "Front Camera"), fakeDevice("back", "Back Camera")],
    });
    const { controller } = makeController(several);
    await controller.init();
    expect(controller.selectorVisible()).toBe(true); // idle is a selector state

    const one = mediaDevices({ devices: [fakeDevice("back", "Back Camera")] });
    const { controller: single } = makeController(one);
    await single.init();
    expect(single.selectorVisible()).toBe(false);

    const { controller: denied } = makeController({
      getUserMedia: () =>
        Promise.reject(new DOMException("Permission denied", "NotAllowedError")),
      enumerateDevices: several.enumerateDevices,
    });
    await denied.start();
    expect(denied.selectorVisible()).toBe(false);
  });

  it("falls back to the default camera when enumeration rejects", async () => {
    const seams = mediaDevices({ enumerateError: true });
    const getUserMedia = vi.spyOn(seams, "getUserMedia");
    const { controller } = makeController(seams);
    await controller.init();
    expect(controller.getDevices()).toEqual([]);

    await controller.start();
    expect(videoFrom(getUserMedia.mock.calls[0]![0] as MediaStreamConstraints)).toEqual({
      facingMode: "environment",
    });
    expect(controller.selectorVisible()).toBe(false);
  });

  it("restarts on the new deviceId and stops old tracks when switching", async () => {
    const seams = mediaDevices({
      devices: [fakeDevice("front", "Front Camera"), fakeDevice("back", "Back Camera")],
    });
    const getUserMedia = vi.spyOn(seams, "getUserMedia");
    const { controller } = makeController(seams);
    await controller.start();

    const firstStream = controller.getStream();
    const firstTrack = firstStream!.getTracks()[0] as unknown as { stop: ReturnType<typeof vi.fn> };

    await controller.switchDevice("front");
    expect(firstTrack.stop).toHaveBeenCalled();
    expect(videoFrom(getUserMedia.mock.calls.at(-1)![0] as MediaStreamConstraints)).toEqual({
      deviceId: { exact: "front" },
    });
    expect(controller.getState()).toBe("live");
  });

  it("persists the chosen device and a new controller reuses it", async () => {
    const seams = mediaDevices({
      devices: [fakeDevice("front", "Front Camera"), fakeDevice("back", "Back Camera")],
    });
    const getUserMedia = vi.spyOn(seams, "getUserMedia");
    const first = makeController({ ...seams, storageKey: "test.cameraDevice" });
    await first.controller.init();
    await first.controller.start();
    await first.controller.switchDevice("front");
    expect(localStorage.getItem("test.cameraDevice")).toBe("front");

    const second = makeController({ ...seams, storageKey: "test.cameraDevice" });
    await second.controller.init();
    await second.controller.start();
    expect(videoFrom(getUserMedia.mock.calls.at(-1)![0] as MediaStreamConstraints)).toEqual({
      deviceId: { exact: "front" },
    });
  });

  it("honors a stored device that enumeration cannot confirm", async () => {
    localStorage.setItem("test.cameraDevice", "front");
    const seams = mediaDevices({
      devices: [fakeDevice("cam-x", "Cam X"), fakeDevice("cam-y", "Cam Y")],
    });
    const getUserMedia = vi.spyOn(seams, "getUserMedia");
    const { controller } = makeController({ ...seams, storageKey: "test.cameraDevice" });
    await controller.init();
    await controller.start();
    expect(videoFrom(getUserMedia.mock.calls[0]![0] as MediaStreamConstraints)).toEqual({
      deviceId: { exact: "front" },
    });
    expect(controller.getState()).toBe("live");
  });

  it("falls back to the default camera when the stored device no longer opens", async () => {
    localStorage.setItem("test.cameraDevice", "obs");
    const seams = mediaDevices({
      devices: [fakeDevice("front", "Front Camera"), fakeDevice("back", "Back Camera")],
      getUserMedia: (constraints) => {
        const exact = (constraints.video as MediaTrackConstraints).deviceId as
          | { exact?: string }
          | undefined;
        if (exact?.exact === "obs") {
          return Promise.reject(new DOMException("gone", "NotFoundError"));
        }
        return Promise.resolve(fakeStream(exact?.exact ?? "back"));
      },
    });
    const getUserMedia = vi.spyOn(seams, "getUserMedia");
    const { controller } = makeController({ ...seams, storageKey: "test.cameraDevice" });
    await controller.init();
    await controller.start();
    await tick();

    const calls = getUserMedia.mock.calls.map((call) =>
      videoFrom(call[0] as MediaStreamConstraints),
    );
    expect(calls).toEqual([{ deviceId: { exact: "obs" } }, { facingMode: "environment" }]);
    expect(controller.getState()).toBe("live");
    expect(controller.selectorVisible()).toBe(true);
  });

  it("keeps the selector and recovers when an explicit switch fails", async () => {
    const seams = mediaDevices({
      devices: [fakeDevice("front", "Front Camera"), fakeDevice("back", "Back Camera")],
      getUserMedia: (constraints) => {
        const exact = (constraints.video as MediaTrackConstraints).deviceId as
          | { exact?: string }
          | undefined;
        if (exact?.exact === "front") {
          return Promise.reject(new DOMException("busy", "NotReadableError"));
        }
        return Promise.resolve(fakeStream(exact?.exact ?? "back"));
      },
    });
    const getUserMedia = vi.spyOn(seams, "getUserMedia");
    const { controller } = makeController(seams);
    await controller.start();

    await controller.switchDevice("front");
    await tick();
    expect(controller.getState()).toBe("unavailable");
    expect(controller.selectorVisible()).toBe(true);

    await controller.switchDevice("back");
    await tick();
    expect(controller.getState()).toBe("live");
    expect(videoFrom(getUserMedia.mock.calls.at(-1)![0] as MediaStreamConstraints)).toEqual({
      deviceId: { exact: "back" },
    });
  });

  it("releases the first camera when a second controller claims it", async () => {
    const first = makeController(mediaDevices({}));
    await first.controller.start();
    const firstStream = first.controller.getStream();
    const firstTrack = firstStream!.getTracks()[0] as unknown as { stop: ReturnType<typeof vi.fn> };

    const second = makeController(mediaDevices({}));
    await second.controller.start();
    await tick();

    expect(firstTrack.stop).toHaveBeenCalled();
    expect(first.controller.getState()).toBe("idle");
    expect(second.controller.getState()).toBe("live");
  });

  describe("a stream that arrives late", () => {
    function deferredStreams() {
      const pending: Array<(stream: MediaStream) => void> = [];
      const stops: Array<ReturnType<typeof vi.fn>> = [];
      const getUserMedia = () =>
        new Promise<MediaStream>((resolve) => {
          pending.push(resolve);
        });
      const grant = (index: number): void => {
        const stop = vi.fn();
        stops[index] = stop;
        pending[index]!({
          getTracks: () => [{ stop }],
          getVideoTracks: () => [{ getSettings: () => ({}) }],
        } as unknown as MediaStream);
      };
      return { getUserMedia, grant, stops };
    }

    // The owner's rule is that the camera is never held hostage. A stream is
    // granted only after the permission prompt, and by then the consumer can
    // be gone (or another camera picked): a stream nobody wants any more must
    // be stopped on arrival, not kept alive. Like the app's click handler, the
    // start is not awaited while the prompt is up.

    it("is stopped when the controller closed while the prompt was up", async () => {
      const streams = deferredStreams();
      const { controller } = makeController({
        getUserMedia: streams.getUserMedia,
        enumerateDevices: () => Promise.resolve([]),
      });
      void controller.start();

      controller.close();
      streams.grant(0);
      await tick();

      expect(streams.stops[0]).toHaveBeenCalled();
      expect(controller.getState()).toBe("idle");
    });

    it("is stopped when another device was picked while it was starting", async () => {
      const streams = deferredStreams();
      const { controller } = makeController({
        getUserMedia: streams.getUserMedia,
        enumerateDevices: () =>
          Promise.resolve([
            fakeDevice("front", "Front Camera"),
            fakeDevice("back", "Back Camera"),
          ]),
      });
      void controller.start();
      void controller.switchDevice("front");
      await tick();

      streams.grant(0);
      streams.grant(1);
      await tick();

      expect(streams.stops[0]).toHaveBeenCalled();
      expect(streams.stops[1]).not.toHaveBeenCalled();
      expect(controller.getState()).toBe("live");
    });
  });

  describe("capture", () => {
    it("is a no-op when the camera is not live", async () => {
      const { controller, onCaptured } = makeController(mediaDevices({}));
      controller.capture();
      expect(onCaptured).not.toHaveBeenCalled();
    });

    it("refuses a capture when the camera has not painted a frame yet", async () => {
      const { controller, onCaptured, setVideo } = makeController(mediaDevices({}));
      setVideo(fakeVideo({ videoWidth: 0, videoHeight: 0 }));
      await controller.start();

      controller.capture();
      expect(onCaptured).not.toHaveBeenCalled();
      expect(controller.captureBlocked()).toBe("not-ready");
      expect(controller.getState()).toBe("live");
    });

    it("captures, emits the file and releases the camera on a healthy frame", async () => {
      const { controller, onCaptured, setVideo } = makeController(mediaDevices({}));
      setVideo(fakeVideo());
      await controller.start();
      const stream = controller.getStream();
      const track = stream!.getTracks()[0] as unknown as { stop: ReturnType<typeof vi.fn> };

      const getContext = mockCanvasContext(200);
      mockToBlob();

      controller.capture();

      expect(onCaptured).toHaveBeenCalledTimes(1);
      const file = onCaptured.mock.calls[0]![0] as File;
      expect(file.type).toBe("image/jpeg");
      // The camera goes back after the photo: no hostage stream.
      expect(track.stop).toHaveBeenCalled();
      expect(controller.getState()).toBe("idle");
      expect(controller.captureBlocked()).toBeNull();

      getContext.mockRestore();
    });

    it("refuses a black capture and keeps the camera live for a retry", async () => {
      const { controller, onCaptured, setVideo } = makeController(mediaDevices({}));
      setVideo(fakeVideo());
      await controller.start();
      const stream = controller.getStream();
      const track = stream!.getTracks()[0] as unknown as { stop: ReturnType<typeof vi.fn> };

      const getContext = mockCanvasContext(0);

      controller.capture();

      expect(onCaptured).not.toHaveBeenCalled();
      expect(controller.captureBlocked()).toBe("black");
      // Still live so the user can switch devices or retry — not closed.
      expect(controller.getState()).toBe("live");
      expect(track.stop).not.toHaveBeenCalled();

      getContext.mockRestore();
    });
  });

  describe("the busy guard", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    function makeLiveCamera() {
      return makeController({
        getUserMedia: () => Promise.resolve(fakeStream("back")),
        enumerateDevices: () => Promise.resolve([]),
      });
    }

    it("hints when every sample in the budget is black", async () => {
      vi.useFakeTimers();
      const made = makeLiveCamera();
      made.setVideo(fakeVideo());
      await made.controller.start();
      const getContext = mockCanvasContext(0);

      await vi.advanceTimersByTimeAsync(400); // first sample
      await vi.advanceTimersByTimeAsync(350 * 3); // samples 2..4

      expect(made.controller.busyHint()).toBe(true);
      getContext.mockRestore();
    });

    it("never hints once a sample shows a picture", async () => {
      vi.useFakeTimers();
      const made = makeLiveCamera();
      made.setVideo(fakeVideo());
      await made.controller.start();
      const getContext = mockCanvasContext(200);

      await vi.advanceTimersByTimeAsync(400);
      await vi.advanceTimersByTimeAsync(350 * 3);

      expect(made.controller.busyHint()).toBe(false);
      getContext.mockRestore();
    });

    it("stays silent when frames cannot be sampled", async () => {
      vi.useFakeTimers();
      const made = makeLiveCamera();
      made.setVideo(fakeVideo());
      await made.controller.start();
      // No canvas spy: jsdom's getContext answers null, so every attempt
      // samples nothing and the guard retires within the attempt cap.

      await vi.advanceTimersByTimeAsync(400);
      await vi.advanceTimersByTimeAsync(350 * 8);

      expect(made.controller.busyHint()).toBe(false);
    });

    it("stops sampling once the camera closes", async () => {
      vi.useFakeTimers();
      const made = makeLiveCamera();
      made.setVideo(fakeVideo());
      await made.controller.start();
      const getContext = mockCanvasContext(0);

      made.controller.close();
      await vi.advanceTimersByTimeAsync(400);
      await vi.advanceTimersByTimeAsync(350 * 8);

      expect(made.controller.busyHint()).toBe(false);
      getContext.mockRestore();
    });
  });

  it("notifies subscribers on state changes and unsubscribe stops them", async () => {
    const seams = mediaDevices({ devices: [fakeDevice("back", "Back Camera")] });
    const { controller } = makeController(seams);
    const listener = vi.fn();
    controller.subscribe(listener);

    await controller.start();
    expect(listener).toHaveBeenCalled();

    const callsAtUnsubscribe = listener.mock.calls.length;
    const unsubscribe = controller.subscribe(listener);
    unsubscribe();
    controller.close(); // would notify if still subscribed
    expect(listener.mock.calls.length).toBe(callsAtUnsubscribe);
  });
});

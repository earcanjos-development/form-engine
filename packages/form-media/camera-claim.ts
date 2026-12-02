// One camera stream app-wide. Whoever opened a stream last holds the claim; a
// new claim releases the previous holder, so two image questions can never
// hold two live streams of the same camera (the reported black-capture bug:
// many devices feed black frames to secondary consumers).

type CameraHolder = { release: () => void };

let activeHolder: CameraHolder | null = null;

export function claimCamera(holder: CameraHolder): void {
  activeHolder?.release();
  activeHolder = holder;
}

export function unclaimCamera(holder: CameraHolder): void {
  if (activeHolder === holder) {
    activeHolder = null;
  }
}

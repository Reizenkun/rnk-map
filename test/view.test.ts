import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Camera, lookBetween } from '../src/view/camera.ts';
import { Motion } from '../src/view/motion.ts';
import { PlayerGlide } from '../src/view/player.ts';
import { scaleAt, toScreen } from '../src/view/view.ts';

function cameraAt(x: number, y: number, zoom: number): Camera {
  const camera = new Camera();
  camera.resize(800, 600);
  camera.show({ x, y, zoom });
  return camera;
}

const near = (value: number, wanted: number, by = 1e-6): void =>
  assert.ok(Math.abs(value - wanted) < by, `${value} is not ${wanted}`);

test('a camera without a look shows the whole world, and a hidden map keeps its look', () => {
  const camera = new Camera();
  camera.resize(800, 600);
  const { x, y, zoom } = camera.look;
  assert.deepEqual([x, y], [250, 2200]);
  near(scaleAt(zoom) * 12400, 600);

  camera.show({ x: 100, y: -900, zoom: 5 });
  camera.resize(0, 0);
  camera.resize(400, 300);
  assert.deepEqual(camera.look, { x: 100, y: -900, zoom: 5 });
});

test('a look given before the map has a size stays', () => {
  const camera = new Camera();
  camera.show({ x: 100, y: -900, zoom: 5 });
  camera.resize(800, 600);

  assert.deepEqual(camera.look, { x: 100, y: -900, zoom: 5 });
});

test('north is up, a pixel and its place fit, and the middle stays in the world', () => {
  const camera = cameraAt(0, 0, 4);
  const { left, top } = toScreen(camera.view, 100, 50);
  assert.ok(left > 400 && top < 300);
  const place = camera.toWorld(left, top);
  near(place.x, 100);
  near(place.y, 50);

  camera.show({ x: 99_999, y: -99_999, zoom: 99 });
  assert.deepEqual(camera.look, { x: 4500, y: -4000, zoom: 7 });
});

test('a zoom around a pixel keeps the place under it', () => {
  const camera = cameraAt(200, -800, 4);
  const before = camera.toWorld(700, 100);
  camera.zoomAround(700, 100, 5.3);
  const after = camera.toWorld(700, 100);

  near(after.x, before.x);
  near(after.y, before.y);
});

test('fit shows all points inside its margin, and one place not too near', () => {
  const camera = cameraAt(0, 0, 4);
  const points = [
    { x: -1000, y: -500 },
    { x: 1500, y: 300 },
  ];
  camera.show(camera.fit(points));
  for (const { x, y } of points) {
    const { left, top } = toScreen(camera.view, x, y);
    assert.ok(left >= 71 && left <= 729 && top >= 71 && top <= 529);
  }
  assert.deepEqual(camera.fit([{ x: 10, y: 20 }]), { x: 10, y: 20, zoom: 5 });
  assert.deepEqual(camera.fit([]), camera.look);
});

test('a glide with a zoom moves the target straight to the middle and ends exactly there', () => {
  const [from, to] = [
    { x: 0, y: 0, zoom: 3 },
    { x: 800, y: 0, zoom: 5 },
  ];
  const offsets = [0, 0.25, 0.5, 0.75, 1].map((share) => {
    const look = lookBetween(from, to, share);
    return (to.x - look.x) * scaleAt(look.zoom);
  });

  assert.ok(offsets.every((offset, i) => i === 0 || offset < offsets[i - 1]));
  assert.deepEqual(lookBetween(from, to, 1), to);
});

/** Steps a motion with 60 frames in a second until it rests. Answers the count of frames. */
function rest(motion: Motion, player: { x: number; y: number } | null = null): number {
  let frames = 1;
  for (let ms = 0; frames < 1000 && motion.step(ms, player); ms += 16) frames += 1;
  return frames;
}

test('every move comes to rest: a glide, the wheel and the run after a drag', () => {
  const camera = cameraAt(0, 0, 4);
  const motion = new Motion(camera, () => false);

  motion.glideTo({ x: 500, y: 100, zoom: 5 });
  assert.ok(rest(motion) > 20);
  assert.deepEqual(camera.look, { x: 500, y: 100, zoom: 5 });

  // Two turns of the wheel add up, also while the first one still moves.
  motion.zoomBy(400, 300, 0.5);
  motion.step(0, null);
  motion.zoomBy(400, 300, 0.5);
  rest(motion);
  near(camera.look.zoom, 6);

  motion.run(1, 0);
  assert.ok(rest(motion) > 20);
  assert.ok(camera.look.x < 500);
});

test('a zoom out ends also when the map grows on the way and allows less', () => {
  const camera = cameraAt(0, 0, 4);
  const motion = new Motion(camera, () => false);
  motion.zoomBy(400, 300, -99);
  motion.step(0, null);
  camera.resize(1600, 1200);

  assert.ok(rest(motion) < 100);
  assert.equal(camera.look.zoom, camera.minZoom);
});

test('a move is one step when the user wants less motion', () => {
  const camera = cameraAt(0, 0, 4);
  const motion = new Motion(camera, () => true);

  motion.glideTo({ x: 500, y: 100, zoom: 5 });
  assert.equal(rest(motion), 1);
  assert.deepEqual(camera.look, { x: 500, y: 100, zoom: 5 });
});

test('the map follows the player with the zoom it was on its way to, and the wheel keeps them in the middle', () => {
  const camera = cameraAt(0, 0, 4);
  const motion = new Motion(camera, () => false);

  motion.glideTo({ x: 500, y: 100, zoom: 5 });
  motion.follow(true);
  rest(motion, { x: -300, y: 40 });
  assert.deepEqual(camera.look, { x: -300, y: 40, zoom: 5 });

  motion.zoomBy(10, 10, 1);
  rest(motion, { x: -290, y: 40 });
  near(camera.look.x, -290);
  near(camera.look.zoom, 6);
});

test('the arrow glides between two positions the short way round, and jumps after a pause or a teleport', () => {
  const player = new PlayerGlide();
  player.move({ x: 0, y: 0, heading: 350 }, 1000);
  assert.equal(player.step(1000), false);

  player.move({ x: 10, y: 0, heading: 10 }, 1100);
  assert.equal(player.step(1150), true);
  assert.deepEqual(player.pose, { x: 5, y: 0, heading: 360 });
  assert.equal(player.step(1200), false);
  assert.deepEqual([player.pose?.x, player.pose?.heading], [10, 370]);

  player.move({ x: 15, y: 0, heading: 10 }, 9000);
  player.step(9001);
  assert.equal(player.pose?.x, 15);
  player.move({ x: 3000, y: 0, heading: 10 }, 9100);
  player.step(9101);
  assert.equal(player.pose?.x, 3000);
});

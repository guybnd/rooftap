import { describe, expect, it } from 'vitest';
import { cubicBezierEase } from '../../tokens';
import { DROP_BIN } from './drop-strip';
import { FOLDER_FLIGHT, FOLDER_REST_MS } from './folder-drag';
import { carryFrame, FOLDER_PHASE, folderFrame, flyTo, IN_FOLDER, makeFolderStage, openPicture, poseOn, quickDropAt, setFolderStage, startBack, startBin, startHome, type CarryScene, type FolderFrameEvent, type FolderStage } from './folder-drag-frames';

// The frames both apps run (HOUP-1129 to HOUP-1131), here on plain boxes at 60
// frames a second.

const FRAME = 1000 / 60;
const ease = (p: number) => cubicBezierEase(...FOLDER_FLIGHT.bezier, p);
const card = (id: string, x: number) => ({ id, x, y: 200, w: 240, h: 60 });
const scene: CarryScene = { page: [card('p:tax', 300), card('p:car', 560)], dock: null, inner: false, mouse: true };

function pile(count: number): FolderStage {
  const stage = makeFolderStage((value) => ({ value }));
  setFolderStage(stage, Array.from({ length: count }, (_, i) => poseOn({ x: 300, y: 400 + 60 * i, w: 800, h: 60 })));
  stage.screen.value = { width: 1440, height: 900, lift: 0 };
  stage.lift.value = 1;
  return stage;
}
/** Runs frames until the phase ends, and says what happened on the way. */
function play(stage: FolderStage, most = 600): FolderFrameEvent[] {
  const said: FolderFrameEvent[] = [];
  for (let i = 0; i < most && stage.phase.value !== FOLDER_PHASE.rest; i++) {
    const event = folderFrame(stage, scene, ease, FRAME);
    if (event) said.push(event);
  }
  return said;
}

describe('carrying', () => {
  it('says once what came under the mouse, and once that it rested there', () => {
    const stage = pile(1);
    stage.phase.value = FOLDER_PHASE.carry;
    const said: FolderFrameEvent[] = [];
    const frames = (ms: number) => {
      for (let t = 0; t < ms; t += FRAME) said.push(carryFrame(stage, scene, FRAME));
    };
    stage.x.value = 400;
    stage.y.value = 230;
    frames(FOLDER_REST_MS + 200);
    expect(stage.over.value).toBe('p:tax');
    stage.x.value = 1200;
    stage.y.value = 700;
    frames(FOLDER_REST_MS + 200);
    expect(stage.over.value).toBeNull();
    expect(said.filter(Boolean)).toEqual(['over', 'rest', 'over']);
  });

  it('the card follows the mouse and gets there', () => {
    const stage = pile(1);
    stage.x.value = 900;
    stage.y.value = 700;
    for (let i = 0; i < 60; i++) carryFrame(stage, scene, FRAME);
    const { x, y } = stage.poses.value[0];
    for (let i = 0; i < 10; i++) carryFrame(stage, scene, FRAME);
    expect(Math.hypot(stage.poses.value[0].x - x, stage.poses.value[0].y - y)).toBeLessThan(0.5);
  });
});

describe('letting go', () => {
  const pictures = [openPicture('p:tax', { x: 310, y: 212, w: 38, h: 31 })];

  it('over a folder, each file lands on its own and the last one ends it', () => {
    const stage = pile(3);
    flyTo(stage, 'p:tax', pictures, [], false);
    expect(stage.taking.value).toBe('p:tax');
    expect(play(stage)).toEqual(['landed', 'landed', 'in']);
    expect(stage.poses.value.every((p) => p.paper === IN_FOLDER)).toBe(true);
    expect(stage.drops.value).toEqual([1, 1, 1]);
  });

  it('over a folder the page no longer shows, the files go home', () => {
    const stage = pile(1);
    flyTo(stage, 'p:gone', pictures, [], false);
    expect(play(stage)).toEqual(['home']);
  });

  it('home is the row it came from, straight and at full size', () => {
    const stage = pile(2);
    stage.x.value = 900;
    stage.y.value = 100;
    for (let i = 0; i < 20; i++) carryFrame(stage, scene, FRAME);
    startHome(stage);
    expect(play(stage)).toEqual(['home']);
    stage.poses.value.forEach((pose, i) => {
      expect(pose.x).toBeCloseTo(stage.homes.value[i].x, 0);
      expect(pose.y).toBeCloseTo(stage.homes.value[i].y, 0);
      expect(pose.scale).toBeCloseTo(1, 2);
      expect(pose.lean).toBeCloseTo(0, 2);
    });
  });

  it('Undo starts at the folder and ends on the rows', () => {
    const stage = pile(2);
    startBack(stage, 'p:tax', pictures[0]);
    expect(Math.abs(stage.poses.value[0].x - stage.homes.value[0].x)).toBeGreaterThan(100);
    expect(play(stage)).toEqual(['back']);
    stage.poses.value.forEach((pose, i) => {
      expect(pose.x).toBeCloseTo(stage.homes.value[i].x, 1);
      expect(pose.y).toBeCloseTo(stage.homes.value[i].y, 1);
    });
  });

  it('a busy moment does not skip the flight', () => {
    const stage = pile(1);
    flyTo(stage, 'p:tax', pictures, [], false);
    expect(folderFrame(stage, scene, ease, 5000)).toBeNull();
    expect(stage.clock.value).toBeLessThan(40);
  });
});

describe('the places at the top (HOUP-1136)', () => {
  const strip = [{ id: 's:bin', x: 280, y: 12, w: 90, h: 64 }];

  it('win over a folder behind them, and have nothing to look into', () => {
    const stage = pile(1);
    stage.phase.value = FOLDER_PHASE.carry;
    const top = { ...scene, page: [{ id: 'p:tax', x: 0, y: 0, w: 900, h: 300 }], strip };
    // Picked up right under the strip: it is not over the bin until it has been somewhere else.
    stage.x.value = 320;
    stage.y.value = 40;
    carryFrame(stage, top, FRAME);
    expect(stage.over.value).toBe('p:tax');
    stage.x.value = 1200;
    stage.y.value = 700;
    carryFrame(stage, top, FRAME);
    stage.x.value = 320;
    stage.y.value = 40;
    const said: FolderFrameEvent[] = [];
    for (let t = 0; t < FOLDER_REST_MS + 200; t += FRAME) said.push(carryFrame(stage, top, FRAME));
    expect(stage.over.value).toBe('s:bin');
    expect(said.filter(Boolean)).toEqual(['over']);
  });

  it('the pile shrinks into the bin from the size it had over it, and is gone', () => {
    const stage = pile(2);
    stage.poses.value = stage.poses.value.map((pose) => ({ ...pose, scale: 0.74 }));
    startBin(stage, strip[0]);
    folderFrame(stage, scene, ease, FRAME);
    expect(stage.poses.value[0].scale).toBeLessThanOrEqual(0.74);
    expect(stage.poses.value[0].scale).toBeGreaterThan(0.7);
    expect(play(stage)).toEqual(['binned']);
    for (const pose of stage.poses.value) {
      expect(pose).toMatchObject({ x: 325, y: 44, fade: 0 });
      expect(pose.scale).toBeCloseTo(1 - DROP_BIN.shrink);
    }
  });
});

describe('a drop before the first frame', () => {
  const { page } = scene;

  it('lands on the folder where the hand let go', () => {
    expect(quickDropAt({ x: 400, y: 230 }, { page, docked: false, mouse: true }, 900)).toBe('p:tax');
    expect(quickDropAt({ x: 400, y: 600 }, { page, docked: false, mouse: true }, 900)).toBeNull();
    // A finger points a little above its middle.
    expect(quickDropAt({ x: 400, y: 270 }, { page, docked: false, mouse: false }, 900)).toBe('p:tax');
    expect(quickDropAt({ x: 400, y: 270 }, { page, docked: false, mouse: true }, 900)).toBeNull();
  });

  it('never lands on what is behind the dock', () => {
    const low = [{ id: 'p:low', x: 0, y: 820, w: 400, h: 60 }];
    expect(quickDropAt({ x: 200, y: 860 }, { page: low, docked: false, mouse: true }, 900)).toBe('p:low');
    expect(quickDropAt({ x: 200, y: 860 }, { page: low, docked: true, mouse: true }, 900)).toBeNull();
  });
});

// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { carryStage, carryStore } from "@/lib/carry-stage";

vi.mock("@/components/theme-provider", () => ({ useTheme: () => ({ theme: "pop-day" }) }));

import { DRAG_HANDLE, dragItem, dragTarget, dropPlace, holdTarget, CarryArea, flyInto, flyBackOut, LASSO_AREA, useCarriedClass, useRowsClose, type CarrySource } from "./carry";
import { DROP_ACTIONS, lookInside } from "@homeup/core";
import { X } from "./icons";
import { docFace, folderTarget, FolderPlaceLine, FolderPlacePicture } from "./folder-motion";

// The web's drag (HOUP-1131): press and move with no hold, several files, the
// box round files, shift and ctrl, and folders into folders. The numbers are
// core's and are tested there; here is what a mouse does to the page.

/** Where the test page's parts are, by their data attribute's value. */
const BOXES: Record<string, [number, number, number, number]> = {
  a: [300, 400, 800, 60],
  b: [300, 460, 800, 60],
  c: [300, 520, 800, 60],
  "p:tax": [300, 200, 240, 60],
  "p:car": [560, 200, 240, 60],
  "t:home": [0, 100, 240, 36],
  "folder:tax": [300, 200, 240, 60],
};

let root: Root;
let ticked: Set<string>;
let opened: string | null;
let source: { [K in keyof CarrySource]: ReturnType<typeof vi.fn<CarrySource[K]>> };
const click = vi.fn();
let listed: string[];

function Row({ id }: { id: string }) {
  return (
    <div {...dragItem(id)} className={useCarriedClass(id)} onClick={() => click(id)}>
      <span id={`name-${id}`}>{id}</span>
      <button id={`more-${id}`}>More</button>
    </div>
  );
}
function Folder({ id, holds }: { id: string; holds: number }) {
  return (
    <div {...dragTarget(`folder:${id}`)} {...dropPlace("p", id)} {...holdTarget(id)}>
      <button id={`card-${id}`} {...DRAG_HANDLE} onClick={() => click(`folder:${id}`)}>
        <FolderPlacePicture place={`p:${id}`} icon="tax" colour="lemon" size={38} filled={holds > 0} />
        <FolderPlaceLine place={`p:${id}`} line={`${holds} files`} />
      </button>
    </div>
  );
}
const draw = (holds = 0) =>
  act(async () =>
    root.render(
      <CarryArea source={source}>
        <div {...dropPlace("t", "home")}>
          <span data-target-picture />
        </div>
        <main {...LASSO_AREA}>
          <p id="empty">Files</p>
          <Folder id="tax" holds={holds} />
          <Folder id="car" holds={0} />
          {listed.map((id) => (
            <Row key={id} id={id} />
          ))}
        </main>
      </CarryArea>
    )
  );

const at = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const send = (type: string, el: EventTarget, x: number, y: number, more: object = {}) =>
  act(async () => {
    const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: type === "pointerup" ? 0 : 1, ...more });
    Object.defineProperty(e, "pointerType", { value: (more as { pointerType?: string }).pointerType ?? "mouse" });
    el.dispatchEvent(e);
  });
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const carried = () => carryStore.session()?.items.map((f) => f.key) ?? null;

/** Presses on `from`, moves to a place and rests there a moment. */
async function dragTo(from: string, x: number, y: number) {
  await send("pointerdown", at(from), 400, 430);
  await send("pointermove", window, 420, 430);
  await send("pointermove", window, x, y);
  await wait(100);
}

beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance", "setTimeout", "clearTimeout"] });
  vi.stubGlobal("innerHeight", 900);
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const el = this.closest<HTMLElement>("[data-drop-place], [data-drag-item]");
    const [x, y, w, h] = (el && BOXES[el.dataset.dropPlace ?? el.dataset.dragItem ?? ""]) ?? [0, 0, 1200, 900];
    return this.hasAttribute("data-target-picture") ? new DOMRect(x + 10, y + 12, 38, 31) : new DOMRect(x, y, w, h);
  });
  ticked = new Set();
  opened = null;
  listed = ["a", "b", "c"];
  click.mockReset();
  source = {
    held: vi.fn((key: string) => (ticked.has(key) ? [key, ...[...ticked].filter((k) => k !== key)] : [key])),
    item: vi.fn((key: string) => docFace(key.startsWith("folder:") ? { key, title: key, folder: { icon: "tax", colour: "lemon", filled: false } } : { key, title: key, Icon: () => null, hue: "slate" })),
    look: vi.fn((id: string) =>
      id === "tax"
        ? { target: folderTarget({ id, icon: "tax", colour: "lemon", filled: true }), key: `folder:${id}`, items: [docFace({ key: "x", title: "Tax return", Icon: () => null, hue: "slate" })], line: "1 document" }
        : { target: folderTarget({ id, icon: "car", colour: "pink", filled: false }), key: `folder:${id}`, items: [], line: "Empty" }
    ),
    canDrop: vi.fn((keys: readonly string[], into: string | null) => keys[0] !== `folder:${into}`),
    onDrop: vi.fn(),
    onOpen: vi.fn(),
    tiles: vi.fn((keys: string[]) => (keys[0].startsWith("folder:") ? [] : [DROP_ACTIONS.share, DROP_ACTIONS.bin].map((t) => ({ ...t, Icon: X })))),
    onTile: vi.fn(),
    ticked: vi.fn(() => ticked),
    open: vi.fn(() => opened),
    onTick: vi.fn((keys: string[]) => void (ticked = new Set(keys))),
  };
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await draw();
});
afterEach(async () => {
  await wait(2000);
  await act(async () => root.unmount());
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("a filed row", () => {
  type Ran = { el: HTMLElement; frames: Record<string, string[]>; how: KeyframeAnimationOptions };
  const ran: Ran[] = [];
  const boxes: Record<string, number> = {};
  let rows: ReturnType<typeof useRowsClose>;
  function List({ ids }: { ids: string[] }) {
    rows = useRowsClose();
    return (
      <div ref={rows.root}>
        <div data-slot="list-group">
          {ids.map((id) => (
            <p key={id} {...dragItem(id)}>
              {id}
            </p>
          ))}
        </div>
      </div>
    );
  }
  const list = (ids: string[]) => {
    ids.forEach((id, i) => (boxes[id] = i * 60));
    return act(async () => root.render(<List ids={ids} />));
  };
  beforeEach(() => {
    ran.length = 0;
    (Element.prototype as { animate: unknown }).animate = function (this: HTMLElement, frames: Ran["frames"], how: Ran["how"]) {
      ran.push({ el: this, frames, how });
      return { finished: new Promise(() => {}) };
    };
    vi.mocked(Element.prototype.getBoundingClientRect).mockImplementation(function (this: Element) {
      const id = (this as HTMLElement).dataset?.dragItem;
      return new DOMRect(0, id ? boxes[id] : 0, 300, id ? 60 : 400);
    });
  });
  afterEach(() => {
    act(() => carryStore.setSession(null));
    delete (Element.prototype as { animate?: unknown }).animate;
  });

  it("fades and closes where it was, one after the other, and the rows and the card's foot come up with it", async () => {
    await list(["a", "b", "c", "d"]);
    // `b` was pressed, `a` was ticked too.
    act(() => carryStore.setSession({ id: 1, items: [{ key: "b" }, { key: "a" }] as never, dock: null, page: [], strip: null, sectionId: undefined }));
    rows.before();
    await list(["c", "d"]);
    const closing = ran.filter((r) => r.frames.clipPath);
    expect(closing.map((r) => [r.el.textContent, r.frames.opacity, r.how.duration, r.how.delay])).toEqual([
      ["b", ["0.28", "0"], 280, 0],
      ["a", ["0.28", "0"], 280, 95],
    ]);
    // The second row down also comes up as the first closes.
    expect(ran.filter((r) => r.el === closing[0].el && r.frames.translate).map((r) => [r.frames.translate[1], r.how.delay])).toEqual([["0px -60px", 95]]);
    const c = document.querySelector('[data-drag-item="c"]');
    expect(ran.filter((r) => r.el === c).map((r) => [r.frames.translate[0], r.how.delay])).toEqual([["0px 60px", 0], ["0px 60px", 95]]);
    expect(ran.filter((r) => r.frames.paddingBottom).map((r) => [r.el.dataset.slot, r.frames.paddingBottom[0]])).toEqual([["list-group", "60px"], ["list-group", "60px"]]);
    // What fades is a picture: no second row to press or read.
    expect(closing[0].el.getAttribute("aria-hidden")).toBe("true");
    expect(document.querySelectorAll('[data-drag-item="b"]')).toHaveLength(0);
  });

  it("does not fade a row that left for another reason", async () => {
    await list(["a", "b", "c"]);
    rows.before();
    await list(["b", "c"]);
    expect(ran.some((r) => r.frames.clipPath)).toBe(false);
    expect(ran.length).toBeGreaterThan(0);
  });
});

describe("dragging with a mouse", () => {
  it("a press that moves lifts the file, and letting go over a card files it once it is in", async () => {
    const landed = vi.fn();
    source.onDrop.mockImplementation((_keys, _into, done) => void done.then(landed));
    await dragTo("#name-a", 400, 230);
    expect(carried()).toEqual(["a"]);
    expect(at('[data-drag-item="a"]').className).toContain("opacity");
    expect(carryStore.session()!.items[0].box).toMatchObject({ y: 400 });
    expect(document.querySelector("[data-open]")).not.toBeNull();
    await send("pointerup", window, 400, 230);
    expect(source.onDrop).toHaveBeenCalledWith(["a"], "tax", expect.any(Promise));
    expect(landed).not.toHaveBeenCalled();
    await wait(900);
    expect(landed).toHaveBeenCalledOnce();
    await wait(500);
    expect(carried()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("a mouse that is faster than the first frame still files it where it let go", async () => {
    await send("pointerdown", at('[data-drag-item="a"]'), 400, 430);
    await send("pointermove", window, 420, 430);
    await send("pointermove", window, 400, 230);
    await send("pointerup", window, 400, 230);
    expect(source.onDrop).toHaveBeenCalledWith(["a"], "tax", expect.any(Promise));
  });

  it("a small move is still a click, a drag is not one", async () => {
    await send("pointerdown", at("#name-a"), 400, 430);
    await send("pointermove", window, 405, 432);
    expect(carried()).toBeNull();
    await send("pointerup", window, 405, 432);
    await send("click", at("#name-a"), 405, 432);
    expect(click).toHaveBeenCalledWith("a");
    click.mockReset();
    await dragTo("#name-a", 700, 700);
    await send("pointerup", window, 700, 700);
    await send("click", at("#name-a"), 700, 700);
    expect(click).not.toHaveBeenCalled();
  });

  it("let go over no folder, or stopped with Escape, it goes home and nothing is filed", async () => {
    await dragTo("#name-a", 900, 700);
    await send("pointerup", window, 900, 700);
    await wait(800);
    expect(carried()).toBeNull();
    await dragTo("#name-a", 400, 230);
    await act(async () => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
    await send("pointerup", window, 400, 230);
    await wait(800);
    expect(carried()).toBeNull();
    expect(source.onDrop).not.toHaveBeenCalled();
    expect(at('[data-drag-item="a"]').className).toBe("");
  });

  it("a drag stopped with Escape opens nothing when the button goes up later, and the next click counts", async () => {
    await dragTo("#name-a", 420, 434);
    await act(async () => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
    await wait(600);
    await send("pointerup", window, 420, 434);
    await send("click", at("#name-a"), 420, 434);
    expect(click).not.toHaveBeenCalled();
    await wait(50);
    await send("pointerdown", at("#name-a"), 420, 434);
    await send("pointerup", at("#name-a"), 420, 434);
    await send("click", at("#name-a"), 420, 434);
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("a card that shifts under a file in hand takes it where it is now", async () => {
    const was = BOXES["p:car"];
    await dragTo("#name-a", 650, 260);
    await wait(800);
    try {
      BOXES["p:car"] = [560, 480, 240, 60];
      await draw(1);
      await send("pointermove", window, 650, 510);
      await wait(100);
      await send("pointerup", window, 650, 510);
    } finally {
      BOXES["p:car"] = was;
    }
    expect(source.onDrop).toHaveBeenCalledWith(["a"], "car", expect.any(Promise));
  });

  it("a ticked file carries every ticked one", async () => {
    ticked = new Set(["a", "c"]);
    await dragTo("#name-c", 650, 230);
    expect(carried()).toEqual(["c", "a"]);
    await send("pointerup", window, 650, 230);
    expect(source.onDrop).toHaveBeenCalledWith(["c", "a"], "car", expect.any(Promise));
  });

  it("a folder is dragged by its own button, and never into itself", async () => {
    await dragTo("#card-tax", 400, 230);
    expect(carried()).toEqual(["folder:tax"]);
    await send("pointermove", window, 120, 118);
    await wait(100);
    await send("pointerup", window, 120, 118);
    expect(source.onDrop).toHaveBeenCalledWith(["folder:tax"], "home", expect.any(Promise));
  });

  it("another button on the row, a finger and the right button lift nothing", async () => {
    await dragTo("#more-a", 400, 230);
    expect(carried()).toBeNull();
    await send("pointerup", window, 400, 230);
    for (const more of [{ pointerType: "touch" }, { button: 2 }]) {
      await send("pointerdown", at("#name-a"), 400, 430, more);
      await send("pointermove", window, 400, 230, more);
      expect(carried()).toBeNull();
      await send("pointerup", window, 400, 230, more);
    }
  });
});

describe("ticking with a mouse", () => {
  it("a box drawn from empty space ticks every file it touches", async () => {
    await send("pointerdown", at("#empty"), 290, 380);
    await send("pointermove", window, 330, 440);
    await wait(20);
    expect([...ticked]).toEqual(["a"]);
    await send("pointermove", window, 330, 500);
    await wait(20);
    expect([...ticked]).toEqual(["a", "b"]);
    expect(document.querySelector(".carry-lasso")).not.toBeNull();
    await send("pointerup", window, 330, 500);
    expect(document.querySelector(".carry-lasso")).toBeNull();
    expect([...ticked]).toEqual(["a", "b"]);
  });

  it("the box goes when the page does", async () => {
    await send("pointerdown", at("#empty"), 290, 380);
    await send("pointermove", window, 330, 440);
    await wait(20);
    expect(document.querySelector(".carry-lasso")).not.toBeNull();
    await act(async () => root.render(null));
    expect(document.querySelector(".carry-lasso")).toBeNull();
  });

  it("ctrl ticks the open file along, never one that was closed again", async () => {
    await send("click", at("#name-a"), 0, 0);
    await send("click", at("#name-b"), 0, 0, { ctrlKey: true });
    expect([...ticked]).toEqual(["b"]);
    ticked = new Set();
    opened = "a";
    await send("click", at("#name-b"), 0, 0, { ctrlKey: true });
    expect([...ticked]).toEqual(["a", "b"]);
  });

  it("shift ticks from the last file clicked, ctrl adds and takes off", async () => {
    await send("click", at("#name-a"), 0, 0);
    await send("click", at("#name-c"), 0, 0, { shiftKey: true });
    expect([...ticked]).toEqual(["a", "b", "c"]);
    await send("click", at("#name-b"), 0, 0, { ctrlKey: true });
    expect([...ticked]).toEqual(["a", "c"]);
    // The row's own click ran only for the plain one.
    expect(click).toHaveBeenCalledTimes(1);
  });
});

describe("a move from a menu", () => {
  it("flies when the row and the folder are in view, and the new count waits until it is in", async () => {
    let landed = false;
    await act(async () => void flyInto(["a"], "tax")!.then(() => (landed = true)));
    listed = ["b", "c"];
    await draw(1);
    await wait(200);
    expect(at("#card-tax").textContent).toContain("0 files");
    await wait(900);
    expect(landed).toBe(true);
    await wait(700);
    expect(at("#card-tax").textContent).toContain("1 files");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not fly to a folder that is out of view, or with motion off", async () => {
    expect(flyInto(["a"], "elsewhere")).toBeNull();
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    expect(flyInto(["a"], "tax")).toBeNull();
  });

  it("Undo keeps the row empty until its file is back", async () => {
    await act(async () => flyBackOut(["a"], "tax"));
    expect(at('[data-drag-item="a"]').className).toBe("opacity-0");
    await wait(1000);
    expect(at('[data-drag-item="a"]').className).toBe("");
    await wait(500);
    expect(carried()).toBeNull();
  });
});

describe("the places at the top (HOUP-1136)", () => {
  const tile = (id: string) => carryStore.session()!.strip!.places.find((p) => p.id === `s:${id}`)!;
  const words = () => document.body.textContent ?? "";
  const over = (id: string) => ({ x: tile(id).x + tile(id).w / 2, y: 40 });

  it("come down with a file in hand, and a folder brings none", async () => {
    expect(words()).not.toContain("Bin");
    await dragTo("#name-a", 700, 700);
    expect(words()).toContain("Share");
    expect(words()).toContain("Bin");
    await send("pointerup", window, 700, 700);
    await wait(1500);
    expect(words()).not.toContain("Bin");
    await dragTo("#card-tax", 700, 700);
    expect(carryStore.session()?.strip).toBeNull();
    await send("pointerup", window, 700, 700);
    await wait(1500);
  });

  it("a file let go over Bin shrinks into it, one over Share goes home first", async () => {
    for (const id of ["bin", "share"]) {
      await dragTo("#name-a", 700, 700);
      const { x, y } = over(id);
      await send("pointermove", window, x, y);
      await wait(60);
      await send("pointerup", window, x, y);
      expect(source.onTile).toHaveBeenLastCalledWith(["a"], id, expect.any(Promise));
      let home = false;
      void source.onTile.mock.lastCall![2].then(() => (home = true));
      await wait(200);
      expect(home).toBe(false);
      await wait(id === "bin" ? 120 : 700);
      expect(home).toBe(true);
      await wait(600);
      expect(carried()).toBeNull();
    }
    expect(source.onDrop).not.toHaveBeenCalled();
  });
});

describe("a folder that is held (HOUP-1135)", () => {
  const shown = () => document.querySelector("[data-look-inside]")?.textContent ?? null;
  const press = (pointerType: string) => send("pointerdown", at("#card-tax"), 400, 230, { pointerType });

  const fan = () => lookInside.session()!.fan.to;
  const fileCard = () => document.querySelector<HTMLElement>("[data-peek-card='0']")!;
  /** Held and let go in place: what is inside waits. */
  const openTax = async (pointerType = "mouse") => {
    await press(pointerType);
    await wait(450);
    await send("pointerup", window, 400, 230, { pointerType });
    await send("click", at("#card-tax"), 400, 230);
    expect(lookInside.session()).toMatchObject({ waits: true, away: null });
    await wait(100);
  };

  it("shows what is inside, by finger or mouse, keeps it when the press ends, and is not opened by it", async () => {
    for (const pointerType of ["touch", "mouse"]) {
      await press(pointerType);
      await wait(300);
      expect(shown()).toBeNull();
      await wait(150);
      expect(shown()).toBe("Tax return");
      await send("pointerup", window, 400, 230, { pointerType });
      await send("click", at("#card-tax"), 400, 230);
      await wait(700);
      expect(shown()).toBe("Tax return");
      // A click beside it folds it back in.
      await send("click", document.querySelector("[data-look-inside]")!, 900, 700);
      expect(lookInside.session()?.away).toBe("back");
      await wait(700);
      expect(shown()).toBeNull();
    }
    expect(click).not.toHaveBeenCalled();
    expect(source.onOpen).not.toHaveBeenCalled();
    // A plain click still opens it.
    await press("mouse");
    await send("pointerup", window, 400, 230);
    await send("click", at("#card-tax"), 400, 230);
    expect(click).toHaveBeenCalledWith("folder:tax");
  });

  it("opens the file the press ends on, and never takes the folder along", async () => {
    for (const pointerType of ["touch", "mouse"]) {
      await press(pointerType);
      await wait(450);
      const { x, y } = fan()[0];
      await send("pointermove", window, x, y, { pointerType });
      expect(fileCard().hasAttribute("data-under")).toBe(true);
      expect(carried()).toBeNull();
      await send("pointerup", window, x, y, { pointerType });
      expect(source.onOpen).toHaveBeenLastCalledWith("x");
      expect(lookInside.session()?.away).toBe("back");
      await wait(700);
    }
    expect(source.onOpen).toHaveBeenCalledTimes(2);
  });

  it("a click opens a file or the folder, and Escape closes it", async () => {
    await openTax("touch");
    await act(async () => fileCard().click());
    expect(source.onOpen).toHaveBeenLastCalledWith("x");
    await wait(700);
    await openTax();
    await act(async () => document.querySelector<HTMLElement>("[data-look-inside] [data-drag-item='folder:tax']")!.click());
    expect(source.onOpen).toHaveBeenLastCalledWith("folder:tax");
    await wait(700);
    await openTax();
    await act(async () => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true })));
    expect(lookInside.session()?.away).toBe("back");
  });

  it("a file is dragged out into another folder, or back into its own when it is let go over nothing", async () => {
    await openTax();
    await send("pointerdown", fileCard(), 400, 160);
    await send("pointermove", window, 420, 180);
    expect(lookInside.session()).toMatchObject({ away: "back", out: "x" });
    expect(carried()).toEqual(["x"]);
    await wait(700);
    await send("pointermove", window, 600, 230);
    await wait(100);
    await send("pointerup", window, 600, 230);
    expect(source.onDrop).toHaveBeenCalledWith(["x"], "car", expect.any(Promise));
    await wait(1500);
    await openTax();
    await send("pointerdown", fileCard(), 400, 160);
    await send("pointermove", window, 700, 700);
    await wait(100);
    await send("pointerup", window, 700, 700);
    expect(carryStage.taking.value).toBe("p:tax");
    await wait(1500);
    expect(carried()).toBeNull();
    expect(source.onDrop).toHaveBeenCalledTimes(1);
  });

  it("a finger drags a file out too", async () => {
    await openTax("touch");
    await send("pointerdown", fileCard(), 400, 160, { pointerType: "touch" });
    await send("pointermove", window, 600, 240, { pointerType: "touch" });
    await wait(100);
    expect(carried()).toEqual(["x"]);
    await send("pointerup", window, 600, 240, { pointerType: "touch" });
    expect(source.onDrop).toHaveBeenCalledWith(["x"], "car", expect.any(Promise));
  });

  it("a target that cannot be carried stays, and a drag on it is no click", async () => {
    source.item = vi.fn(() => null);
    await openTax();
    const card = document.querySelector<HTMLElement>("[data-look-inside] [data-drag-item='folder:tax']")!;
    await send("pointerdown", card, 400, 230);
    await send("pointermove", window, 440, 230);
    expect(document.documentElement.hasAttribute("data-dragging")).toBe(false);
    await send("pointerup", window, 440, 230);
    await send("click", card, 440, 230);
    expect(source.onOpen).not.toHaveBeenCalled();
    expect(lookInside.session()?.waits).toBe(true);
  });

  it("has the keys while it waits, and goes when the page moves on", async () => {
    at("#card-tax").tabIndex = 0;
    at("#card-tax").focus();
    await openTax();
    expect(document.activeElement).toBe(document.querySelector("[data-look-inside]"));
    source = { ...source };
    await act(async () => at("[data-hold-target='tax']").removeAttribute("data-hold-target"));
    await draw();
    expect(lookInside.session()).toBeNull();
  });

  it("Escape with the button still down closes it, and is not the page's", async () => {
    await press("mouse");
    await wait(450);
    const key = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    await act(async () => void window.dispatchEvent(key));
    expect(key.defaultPrevented).toBe(true);
    expect(lookInside.session()?.away).toBe("back");
    await send("pointerup", window, 400, 230);
  });

  it("says when a folder has nothing in it", async () => {
    await send("pointerdown", at("#card-car"), 600, 230);
    await wait(450);
    expect(shown()).toBe("Empty");
    await send("pointerup", window, 600, 230);
  });

  it("is dragged with it open or shut, and stays shut when a finger scrolls", async () => {
    await press("mouse");
    await send("pointermove", window, 420, 260);
    expect(carried()).toEqual(["folder:tax"]);
    await send("pointerup", window, 700, 700);
    await wait(1500);
    await openTax();
    await send("pointerdown", document.querySelector("[data-look-inside] [data-drag-item='folder:tax']")!, 400, 230);
    await send("pointermove", window, 420, 260);
    expect(lookInside.session()?.away).toBe("taken");
    expect(carried()).toEqual(["folder:tax"]);
    await send("pointerup", window, 700, 700);
    await wait(1500);
    await press("touch");
    await send("pointermove", window, 400, 260, { pointerType: "touch" });
    await wait(600);
    expect(shown()).toBeNull();
  });
});

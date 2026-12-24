// @vitest-environment jsdom
// The shared parts on a page that is not Documents (HOUP-1196): plants that are
// carried into rooms. The page brings its things, its targets, its tiles and
// its pictures; the parts bring the drag, the drop places, the look inside, the
// picker and the Undo list. Nothing here is a file or a folder.
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CarryFace, CarryTarget } from "@homeup/core";

vi.mock("@/components/theme-provider", () => ({ useTheme: () => ({ theme: "pop-day" }) }));

import { CarryArea, dragItem, dragTarget, dropPlace, holdTarget, useCarriedClass, type CarrySource } from "./carry";
import { X } from "./icons";
import { ColourPicker, IconPicker } from "./look-picker";
import { OpeningPicture, PICTURE_BOX, SheetOfPaper, TargetLine, TargetPicture } from "./opening-picture";
import { UndoListSheet } from "./undo-list-sheet";

const BOXES: Record<string, [number, number, number, number]> = { fern: [300, 400, 800, 60], cactus: [300, 460, 800, 60], "p:porch": [300, 200, 240, 60], "p:attic": [560, 200, 240, 60] };

const plant = (key: string): CarryFace => ({ key, title: `The ${key}`, lead: <i>leaf</i>, sheet: (size) => <SheetOfPaper {...size} fill="green" line="black">{key}</SheetOfPaper> });
const door = (open: boolean, place: string, size = 40) => <OpeningPicture place={place} size={size} height={size} behind={<i>frame</i>} front={<i>door</i>} open={open} />;
const room = (id: string): CarryTarget => ({ id, picture: ({ place, size, open = false }) => door(open, place, size) });

const Plant = ({ id }: { id: string }) => (
  <p id={id} {...dragItem(id)} className={useCarriedClass(id)}>
    {id}
  </p>
);
const Room = ({ id, holds }: { id: string; holds: number }) => (
  <div id={id} {...dragTarget(`room ${id}`)} {...dropPlace("p", id)} {...holdTarget(id)}>
    <span {...PICTURE_BOX}>
      <TargetPicture place={`p:${id}`} shows={holds}>
        {({ moving, open }) => (moving ? door(open, `p:${id}`) : <i>shut</i>)}
      </TargetPicture>
    </span>
    <TargetLine place={`p:${id}`} line={`${holds} plants`} />
  </div>
);

let root: Root;
const source = {
  held: (key: string) => [key],
  item: (key: string) => plant(key),
  look: (id: string) => ({ target: room(id), key: `room ${id}`, items: [plant("moss")], line: "1 plant" }),
  canDrop: (keys: readonly string[], into: string | null) => keys[0] !== `room ${into}`,
  onDrop: vi.fn(),
  onOpen: vi.fn(),
  tiles: () => [{ id: "water", label: "Water it", colour: "blue" as const, Icon: X }],
  onTile: vi.fn(),
  ticked: () => new Set<string>(),
  open: () => null,
  onTick: vi.fn(),
} satisfies CarrySource;

const draw = (node: ReactNode) => act(async () => root.render(node));
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const send = (type: string, el: EventTarget, x: number, y: number) =>
  act(async () => {
    const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: type === "pointerup" ? 0 : 1 });
    Object.defineProperty(e, "pointerType", { value: "mouse" });
    el.dispatchEvent(e);
  });
const at = (id: string) => document.getElementById(id)!;
const words = () => document.body.textContent ?? "";

beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance", "setTimeout", "clearTimeout"] });
  vi.stubGlobal("innerHeight", 900);
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const el = this.closest<HTMLElement>("[data-drop-place], [data-drag-item]");
    return new DOMRect(...((el && BOXES[el.dataset.dropPlace ?? el.dataset.dragItem ?? ""]) ?? [0, 0, 1200, 900]));
  });
  source.onDrop.mockReset();
  source.onTile.mockReset();
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(async () => {
  await wait(2000);
  await act(async () => root.unmount());
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("plants carried into rooms", () => {
  beforeEach(() =>
    draw(
      <CarryArea source={source}>
        <Room id="porch" holds={2} />
        <Room id="attic" holds={0} />
        <Plant id="fern" />
        <Plant id="cactus" />
      </CarryArea>
    )
  );

  it("a plant is lifted, opens the room under it and goes in", async () => {
    await send("pointerdown", at("fern"), 400, 430);
    await send("pointermove", window, 420, 430);
    await send("pointermove", window, 400, 230);
    await wait(100);
    expect(words()).toContain("The fern");
    expect(at("porch").querySelector("[data-open]")).not.toBeNull();
    expect(at("porch").textContent).toContain("door");
    await send("pointerup", window, 400, 230);
    expect(source.onDrop).toHaveBeenCalledWith(["fern"], "porch", expect.any(Promise));
    await wait(2000);
    expect(words()).not.toContain("The fern");
  });

  it("the page's own tile comes down, and a drop on it is the page's to do", async () => {
    await send("pointerdown", at("fern"), 400, 430);
    await send("pointermove", window, 700, 700);
    await wait(100);
    expect(words()).toContain("Water it");
    await send("pointermove", window, 600, 40);
    await wait(60);
    await send("pointerup", window, 600, 40);
    expect(source.onTile).toHaveBeenCalledWith(["fern"], "water", expect.any(Promise));
  });

  it("a room that is held shows what is in it, and is never ticked", async () => {
    await send("pointerdown", at("porch"), 400, 230);
    await wait(450);
    expect(document.querySelector("[data-look-inside]")?.textContent).toContain("The moss");
    await send("pointerup", window, 400, 230);
    await act(async () => void at("attic").dispatchEvent(new MouseEvent("click", { bubbles: true, ctrlKey: true })));
    await wait(200);
    await act(async () => void at("attic").dispatchEvent(new MouseEvent("click", { bubbles: true, ctrlKey: true })));
    expect(source.onTick).not.toHaveBeenCalled();
  });
});

describe("the picker and the Undo list", () => {
  it("picks from the page's own pictures, and one of the ten colours", async () => {
    const icon = vi.fn();
    const colour = vi.fn();
    await draw(
      <>
        <IconPicker icons={[{ id: "leaf", label: "Leaf" }, { id: "pot", label: "Pot" }]} draw={(id) => <i>{id}</i>} picked="leaf" colour="mint" onPick={icon} />
        <ColourPicker picked="mint" onPick={colour} />
      </>
    );
    const button = (name: string) => document.querySelector<HTMLButtonElement>(`[aria-label="${name}"]`)!;
    expect(button("Leaf").getAttribute("aria-checked")).toBe("true");
    await act(async () => button("Pot").click());
    expect(icon).toHaveBeenCalledWith("pot");
    await act(async () => document.querySelectorAll<HTMLButtonElement>('[aria-label="Colour"] button')[0].click());
    expect(colour).toHaveBeenCalledOnce();
  });

  it("lists any change with an Undo each, and goes on with the rest", async () => {
    const undo = vi.fn();
    const more = vi.fn();
    const row = { id: "fern", title: "Fern", meta: "Moved to Porch", lead: <i>leaf</i>, undone: false };
    await draw(<UndoListSheet open title="Moved 2 plants" rows={[row, { ...row, id: "moss", title: "Moss", undone: true }]} onUndo={undo} onClose={vi.fn()} more={{ label: "Move 3 more", run: more }} />);
    const button = (name: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === name)!;
    expect(words()).toContain("Moved to Porch");
    expect(button("Undone").disabled).toBe(true);
    await act(async () => button("Undo").click());
    expect(undo).toHaveBeenCalledWith("fern");
    await act(async () => button("Move 3 more").click());
    expect(more).toHaveBeenCalledOnce();
  });
});

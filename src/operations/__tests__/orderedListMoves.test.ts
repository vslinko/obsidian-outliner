import { makeEditor, makeRoot, makeSettings } from "../../__mocks__";
import { MoveListDown } from "../MoveListDown";
import { MoveListToDifferentPosition } from "../MoveListToDifferentPosition";
import { MoveListUp } from "../MoveListUp";

type Mode = "start-from-1" | "keep-first-number" | "disabled";

function setup(mode: Mode, text: string, line: number) {
  return makeRoot({
    editor: makeEditor({ text, cursor: { line, ch: 4 } }),
    settings: Object.assign(makeSettings(), { orderedListRenumbering: mode }),
  });
}

function down(mode: Mode, text: string, line: number) {
  const root = setup(mode, text, line);
  new MoveListDown(root).perform();
  return root.print();
}

function up(mode: Mode, text: string, line: number) {
  const root = setup(mode, text, line);
  new MoveListUp(root).perform();
  return root.print();
}

function drag(
  mode: Mode,
  text: string,
  from: number,
  to: number,
  where: "before" | "after" | "inside",
) {
  const root = setup(mode, text, from);
  new MoveListToDifferentPosition(
    root,
    root.getListUnderLine(from),
    root.getListUnderLine(to),
    where,
    "  ",
  ).perform();
  return root.print();
}

describe("moving ordered list items", () => {
  describe("keep-first-number", () => {
    test("MoveListDown keeps the start when the first item moves", () => {
      expect(down("keep-first-number", "1. a\n2. b\n3. c", 0)).toBe(
        "1. b\n2. a\n3. c",
      );
    });

    test("MoveListUp keeps the start when the second item moves to the top", () => {
      expect(up("keep-first-number", "5. a\n6. b", 1)).toBe("5. b\n6. a");
    });

    test("dragging the first item keeps the start", () => {
      expect(drag("keep-first-number", "1. a\n2. b\n3. c", 0, 2, "after")).toBe(
        "1. b\n2. c\n3. a",
      );
    });

    test("dragging an item to the top keeps the start", () => {
      expect(drag("keep-first-number", "5. a\n6. b", 1, 0, "before")).toBe(
        "5. b\n6. a",
      );
    });

    test("keeps the start of a nested level when its first item moves", () => {
      expect(down("keep-first-number", "1. p\n  4. a\n  5. b", 1)).toBe(
        "1. p\n  4. b\n  5. a",
      );
    });

    test("dragging inside an empty level uses the moved item's number", () => {
      expect(
        drag(
          "keep-first-number",
          "9. source\n10. next\n- target",
          0,
          2,
          "inside",
        ),
      ).toBe("9. next\n- target\n  9. source");
    });

    test("dragging between parents preserves both levels' different starts", () => {
      expect(
        drag(
          "keep-first-number",
          "- source\n  9. first\n  10. next\n- target\n  4. existing\n  5. tail",
          1,
          3,
          "inside",
        ),
      ).toBe(
        "- source\n  9. next\n- target\n  4. first\n  5. existing\n  6. tail",
      );
    });
  });

  test("start-from-1 renumbers from 1 after a move", () => {
    expect(up("start-from-1", "5. a\n6. b", 1)).toBe("1. b\n2. a");
  });

  test("disabled does not renumber after a move", () => {
    expect(up("disabled", "5. a\n6. b", 1)).toBe("6. b\n5. a");
    expect(down("disabled", "1. a\n2. b\n3. c", 0)).toBe("2. b\n1. a\n3. c");
  });
});

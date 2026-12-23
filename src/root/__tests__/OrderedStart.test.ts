import { List } from "..";

import { makeEditor, makeRoot, makeSettings } from "../../__mocks__";

function makeOrderedRoot(text = "7. one\n8. two") {
  return makeRoot({
    editor: makeEditor({ text, cursor: { line: 0, ch: 3 } }),
    settings: Object.assign(makeSettings(), {
      orderedListRenumbering: "keep-first-number",
    }),
  });
}

describe("lazy ordered-list starts", () => {
  test("parsing leaves the start unresolved until its first read", () => {
    const root = makeOrderedRoot();
    root.getChildren()[0].replateBullet("9.");
    expect(root.getOrderedStart()).toBe(9);
  });

  test("reading a level does not resolve its children's starts", () => {
    const root = makeOrderedRoot("7. parent\n  4. child");
    expect(root.getOrderedStart()).toBe(7);
    const parent = root.getChildren()[0];
    parent.getChildren()[0].replateBullet("9.");
    expect(parent.getOrderedStart()).toBe(9);
  });

  test("the first read is cached", () => {
    const root = makeOrderedRoot();
    expect(root.getOrderedStart()).toBe(7);
    root.getChildren()[0].replateBullet("9.");
    expect(root.getOrderedStart()).toBe(7);
  });

  test("null is a cached result, not an unresolved start", () => {
    const root = makeOrderedRoot("- plain");
    expect(root.getOrderedStart()).toBeNull();
    root
      .getRootList()
      .addAfterAll(new List(root, "", "7.", "", " ", "new", false));
    expect(root.getOrderedStart()).toBeNull();
  });

  test("clones resolve an unread start independently", () => {
    const root = makeOrderedRoot();
    const clone = root.clone();
    root.getChildren()[0].replateBullet("9.");
    clone.getChildren()[0].replateBullet("11.");
    expect(root.getOrderedStart()).toBe(9);
    expect(clone.getOrderedStart()).toBe(11);
  });

  test("clones preserve a resolved start", () => {
    const root = makeOrderedRoot();
    expect(root.getOrderedStart()).toBe(7);
    root.getChildren()[0].replateBullet("9.");
    expect(root.clone().getOrderedStart()).toBe(7);
  });

  test("an explicit new-level start wins over lazy calculation and survives cloning", () => {
    const root = makeOrderedRoot();
    root.getRootList().setOrderedStart(1);
    expect(root.getOrderedStart()).toBe(1);
    expect(root.clone().getOrderedStart()).toBe(1);
  });

  test.each(["removeChild", "addBeforeAll", "addBefore", "addAfter"] as const)(
    "%s preserves the receiving level's original start before reordering",
    (method) => {
      const root = makeOrderedRoot("- plain\n7. one\n8. two");
      const parent = root.getRootList();
      const [plain, first] = parent.getChildren();
      const inserted = new List(root, "", "4.", "", " ", "inserted", false);
      switch (method) {
        case "removeChild":
          parent.removeChild(first);
          break;
        case "addBeforeAll":
          parent.addBeforeAll(inserted);
          break;
        case "addBefore":
          parent.addBefore(first, inserted);
          break;
        case "addAfter":
          parent.addAfter(plain, inserted);
          break;
      }
      expect(root.getOrderedStart()).toBe(7);
    },
  );
});

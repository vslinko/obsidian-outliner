import { List, Root } from "..";

function makeTree() {
  const position = { line: 0, ch: 0 };
  const root = new Root(position, position, [
    { anchor: position, head: position },
  ]);
  const makeList = (folded = false) =>
    new List(root, "", "-", "", " ", "item", folded);
  return { root, makeList };
}

test("last-descendant lookup preserves leaf and final-sibling behavior", () => {
  const { root, makeList } = makeTree();
  const first = makeList();
  root.getRootList().addAfterAll(first);
  expect(first.getContentEndIncludingChildren()).toEqual({ line: 0, ch: 6 });

  const skipped = makeList();
  const last = makeList();
  first.addAfterAll(skipped);
  first.addAfterAll(last);
  expect(first.getContentEndIncludingChildren()).toEqual({ line: 2, ch: 6 });
});

test("top fold root includes self and selects the outermost folded ancestor", () => {
  const { makeList } = makeTree();
  const outer = makeList(true);
  const inner = makeList(true);
  const leaf = makeList();
  outer.addAfterAll(inner);
  inner.addAfterAll(leaf);
  expect(outer.getTopFoldRoot()).toBe(outer);
  expect(inner.getTopFoldRoot()).toBe(outer);
  expect(leaf.getTopFoldRoot()).toBe(outer);
  expect(makeList().getTopFoldRoot()).toBeNull();
});

test("last-descendant and top-fold-root walks remain iterative in deep trees", () => {
  const { makeList } = makeTree();
  const head = makeList(true);
  let leaf = head;
  for (let i = 0; i < 20_000; i++) {
    const child = makeList(i === 10_000);
    leaf.addAfterAll(child);
    leaf = child;
  }
  // Isolate the walk from the separate recursive content-range calculation.
  const end = { line: 20_000, ch: 6 };
  jest.spyOn(leaf, "getLastLineContentEnd").mockReturnValue(end);
  expect(head.getContentEndIncludingChildren()).toBe(end);
  expect(leaf.getTopFoldRoot()).toBe(head);
});

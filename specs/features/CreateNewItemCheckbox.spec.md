# Enter at the start of an uppercase checked item keeps typing in the new unchecked item above

- setting: `betterEnter=true`
- applyState:

```md
- [X] |Task
```

- keydown: `Enter`
- assertState:

```md
- [ ] |
- [X] Task
```

- insertText: `New task`
- assertState:

```md
- [ ] New task|
- [X] Task
```

# Enter at the start of a lowercase checked item preserves its original state below

- applyState:

```md
- [x] |Task
```

- keydown: `Enter`
- assertState:

```md
- [ ] |
- [x] Task
```

# Enter at the start of a cancelled item preserves its original state below

- applyState:

```md
- [-] |Task
```

- keydown: `Enter`
- assertState:

```md
- [ ] |
- [-] Task
```

# Enter at the start of a custom-state item preserves its original state below

- applyState:

```md
- [!] |Task
```

- keydown: `Enter`
- assertState:

```md
- [ ] |
- [!] Task
```

# Enter at the start of an unchecked item also keeps typing in the new item above

- applyState:

```md
- [ ] |Task
```

- keydown: `Enter`
- assertState:

```md
- [ ] |
- [ ] Task
```

- insertText: `New task`
- assertState:

```md
- [ ] New task|
- [ ] Task
```

# Enter after one text character keeps the checked state above and typing below

- applyState:

```md
- [X] T|ask
```

- keydown: `Enter`
- assertState:

```md
- [X] T
- [ ] |ask
```

- insertText: `New `
- assertState:

```md
- [X] T
- [ ] New |ask
```

# Enter after one extra space preserves both original spaces and types in the lower item

- applyState:

```md
- [X]  |Task
```

- keydown: `Enter`
- assertState:

```md
- [ ] 
- [X]  |Task
```

- insertText: `New `
- assertState:

```md
- [ ] 
- [X]  New |Task
```

# Enter at content start does not trim a space to the right of the cursor

- applyState:

```md
- [X] | Task
```

- keydown: `Enter`
- assertState:

```md
- [ ] |
- [X]  Task
```

- insertText: `New task`
- assertState:

```md
- [ ] New task|
- [X]  Task
```

# Enter after several extra spaces preserves their exact count below

- applyState:

```md
- [!]   |Task
```

- keydown: `Enter`
- assertState:

```md
- [ ] 
- [!]   |Task
```

# Enter after an extra tab treats it as content rather than a checkbox separator

- applyState:

```md
- [x] 	|Task
```

- keydown: `Enter`
- assertState:

```md
- [ ] 
- [x] 	|Task
```

# Enter at the start of nested alternate-bullet content preserves its marker and indent

- applyState:

```md
- Parent
  + [X] |Task
```

- keydown: `Enter`
- assertState:

```md
- Parent
  + [ ] |
  + [X] Task
```

# Enter at the start of a numbered checkbox renumbers items and keeps typing above

- applyState:

```md
1. [!] |Task
2. Next
```

- keydown: `Enter`
- assertState:

```md
1. [ ] |
2. [!] Task
3. Next
```

- insertText: `New task`
- assertState:

```md
1. [ ] New task|
2. [!] Task
3. Next
```

# Enter in the middle of numbered checkbox content preserves the upper state

- applyState:

```md
1. [x] T|ask
2. Next
```

- keydown: `Enter`
- assertState:

```md
1. [x] T
2. [ ] |ask
3. Next
```

# Enter at content start leaves notes and children attached to the original checkbox

- applyState:

```md
- [X] |Task
  note
  - Child
- Tail
```

- keydown: `Enter`
- assertState:

```md
- [ ] |
- [X] Task
  note
  - Child
- Tail
```

# Enter in the middle of checkbox content leaves children with the lower text

- applyState:

```md
- [!] T|ask
  - Child
```

- keydown: `Enter`
- assertState:

```md
- [!] T
- [ ] |ask
  - Child
```

# Enter at content end still creates an unchecked first child when children exist

- applyState:

```md
- [X] Task|
  - Child
```

- keydown: `Enter`
- assertState:

```md
- [X] Task
  - [ ] |
  - Child
```

# Enter at the start of a continuation note does not move the original checkbox or note structure

- applyState:

```md
- [X] 
  |first second
```

- keydown: `Enter`
- assertState:

```md
- [X] 
  
- [ ] |first second
```

# Enter in the middle of a continuation note preserves its left text and types below

- applyState:

```md
- [X] 
  first |second
```

- keydown: `Enter`
- assertState:

```md
- [X] 
  first 
- [ ] |second
```

- insertText: `New `
- assertState:

```md
- [X] 
  first 
- [ ] New |second
```

# Enter at the end of a continuation note preserves all original lines

- applyState:

```md
- [X] 
  first second|
```

- keydown: `Enter`
- assertState:

```md
- [X] 
  first second
- [ ] |
```

# Enter at plain bullet content start also keeps typing in the new item above

- applyState:

```md
- |Task
```

- keydown: `Enter`
- assertState:

```md
- |
- Task
```

- insertText: `New item`
- assertState:

```md
- New item|
- Task
```

# Enter after an extra plain bullet space uses normal splitting without checkbox whitespace transfer

- applyState:

```md
-  |Task
```

- keydown: `Enter`
- assertState:

```md
-  
- |Task
```

- insertText: `New `
- assertState:

```md
-  
- New |Task
```

# Enter removes selected initial text instead of inserting before the unchanged checkbox item

- applyState:

```md
- [X] |T|ask
```

- keydown: `Enter`
- assertState:

```md
- [X] 
- [ ] |ask
```

- insertText: `New `
- assertState:

```md
- [X] 
- [ ] New |ask
```

# Enter after one plain bullet content character keeps typing below

- applyState:

```md
- T|ask
```

- keydown: `Enter`
- assertState:

```md
- T
- |ask
```

- insertText: `New `
- assertState:

```md
- T
- New |ask
```

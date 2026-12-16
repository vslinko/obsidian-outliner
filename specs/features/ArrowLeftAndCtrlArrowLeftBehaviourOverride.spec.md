# cursor should be moved to previous line after arrowleft

- applyState:

```md
- one
- |two
```

- keydown: `ArrowLeft`
- assertState:

```md
- one|
- two
```

# cursor should be moved to previous line when previous item have notes

- applyState:

```md
- one
  note
  - |two
```

- keydown: `ArrowLeft`
- assertState:

```md
- one
  note|
  - two
```

# cursor should be moved to previous note line

- applyState:

```md
- one
  |note
```

- keydown: `ArrowLeft`
- assertState:

```md
- one|
  note
```

# cursor should be moved to previous line after arrowleft when line have checkbox

- applyState:

```md
- [ ] one
- [ ] |two
```

- keydown: `ArrowLeft`
- assertState:

```md
- [ ] one|
- [ ] two
```

# cursor should be moved from note line to checkbox item line

- applyState:

```md
- [ ] one
  |note
```

- keydown: `ArrowLeft`
- assertState:

```md
- [ ] one|
  note
```

# cursor should be moved from note line to checked item line

- applyState:

```md
- [x] one
  |note
```

- keydown: `ArrowLeft`
- assertState:

```md
- [x] one|
  note
```

# cursor should leave the first item of a list after arrowleft when a paragraph is above

- applyState:

```md
Paragraph
- |one
- two
```

- keydown: `ArrowLeft`
- assertState:

```md
Paragraph|
- one
- two
```

# cursor should leave the first item of a list after arrowleft when an empty line is above

- applyState:

```md
Paragraph

- |one
- two
```

- keydown: `ArrowLeft`
- assertState:

```md
Paragraph
|
- one
- two
```

# cursor should leave the first checkbox item of a list after arrowleft

- applyState:

```md
Paragraph
- [ ] |one
```

- keydown: `ArrowLeft`
- assertState:

```md
Paragraph|
- [ ] one
```

# cursor should leave the first item of a list after ctrl-arrowleft when a paragraph is above

- platform: `linux`
- applyState:

```md
Paragraph
- |one
```

- keydown: `Ctrl-ArrowLeft`
- assertState:

```md
Paragraph|
- one
```

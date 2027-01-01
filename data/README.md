# Map files

This folder holds `ground.bin`, `labels.json` and `roads.bin` on your computer. Git ignores them, because they are not part of the source code: see [NOTICE.md](../NOTICE.md). Cayo Perico is in the same three files from release 1.3.0 on.

```sh
npm run data                  # from the release of this version
npm run data -- rnk-map.zip   # from a release that you have already
```

The postal codes, `postals.json`, are in the repository.

A file `names.<code>.json` in this folder adds a language: see [docs/language.md](../docs/language.md).

# Share card and icons

`make.mjs` photographs the running site at dusk and sets the wordmark over it, then draws the icons from the W. The results are committed; nothing here runs at deploy time.

```bash
npm i --no-save playwright   # it drives your installed Google Chrome
npm run dev                  # in another terminal
node tools/share/make.mjs    # or pass the URL, if the port is not 3000
```

It writes `src/app/opengraph-image.jpg`, `icon.svg`, `favicon.ico`, `apple-icon.png`, and the `public/icon-*.png` files the manifest uses. If the picture changes, update `src/app/opengraph-image.alt.txt` too.

`wordmark.svg` and `glyph.svg` are traced from `public/wassuh_logo.png` and `public/wassuh_mini.png`.

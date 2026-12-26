# Hotdrops

The site at intervolz.com/wassuh. Start with `README.md`.

## Just send it, and "gg"

This is a non-serious repo. The default is to send it: when the work is done and the checks pass, commit and push
straight to `master`. No PR, no asking first.

When Maxwell says "gg", do the entire thing until it is live, without stopping to ask in between:

1. Run the checks, commit, push `master`. That alone does not change the live site.
2. `npm run build`, then replace `public/wassuh/` in the `intervolzdotcom` repo with the contents of `out/`.
   Do it in a fresh worktree of that repo cut from `origin/master`, because the main checkout is often behind
   or in use. Commit as `Redeploy wassuh: <what changed>` and push its `master`. Vercel publishes it.
3. Open https://intervolz.com/wassuh/ and check that the change is there.

Then say it's live, with the link. If a check or a deploy fails, fix it and carry on; stop only when it needs
something you can't do yourself, such as a login.

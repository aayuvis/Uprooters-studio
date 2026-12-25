# Uprooters Studio

Puts videos on the Uprooters Club YouTube channel, one a day, and shows how they do. A plain web page with no server: the owner signs in with Google, and the sign-in stays in the browser's memory until the page closes.

- `videos.json`: the list, with titles, descriptions and whether each needs YouTube's AI label. Add a video here, with a cover `<id>.jpg`. The film itself is `watch/clip/<id>.mp4` in the app (uprootersclub.com).
- Never put a client secret, key or password here: this repository is public.
- Test: `npx playwright test` (Google is played by the test; the films come from the live app).
- Live from the `gh-pages` branch by GitHub Pages (`git push origin main:gh-pages`): https://aayuvis.github.io/Uprooters-studio/

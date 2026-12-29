# Uprooters Studio

Puts videos on the Uprooters Club YouTube channel, one a day, and shows how they do. A plain web page with no server: the owner signs in with Google, and the sign-in stays in the browser's memory until the page closes.

- `videos.json`: the list, with titles, descriptions and whether each needs YouTube's AI label. Add a video here, with a cover `<id>.jpg`. The film itself is `public/watch/clip/<id>.mp4` in the app's repository, handed out by Cloudflare R2 (`MEDIA` in studio.js).
- `record.js`: the Record tab. An idea opens the owner's own Claude with our house style; the answer is pasted back, edited, read off the screen and recorded (upright, 1080 by 1920, our end card added). The take stays in the browser until it is posted.
- `site.js`: the website’s numbers (Analytics) and what gets used (Usage), from the app’s own server. Switched on once with `usage.sql`, a copy of `supabase/migrations/0003_usage.sql` in the app’s repository; the code it makes stays in the browser.
- Changed a script or the style sheet? Change the `?v=` date on all four in `index.html`, or a browser may run the new page with the old script.
- Never put a client secret, key or password here: this repository is public.
- Test: `npx playwright test` (Google is played by the test; the films come from the live app).
- Live from the `gh-pages` branch by GitHub Pages (`git push origin main:gh-pages`): https://aayuvis.github.io/Uprooters-studio/

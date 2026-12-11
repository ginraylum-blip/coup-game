# Team Coup

Play **Coup in teams** with friends in the browser: one person creates a room, everyone else opens the invite link (or types the 4-letter code), picks Team Sun or Team Moon, and starts lying.

- **4, 5 or 6 players** with the team variants:
  - **4 players (2 v 2):** 2 cards each. The 7 leftover cards split into a reserve pile of 4 and a court deck of 3. The first time you lose a card you draw a replacement from the reserve (host can switch to "anyone draws until the pile runs out").
  - **5 players (3 v 2):** the team of 2 starts with 3 cards each.
  - **6 players (3 v 3):** classic.
  - You can only target, challenge and block the other team. Last team standing wins.
- **Bots** at four levels: Novice 800, Regular 1200, Shark 1600 (counts revealed cards), Mastermind 2000 (also remembers everyone's claims).
- **Nordic faces** toggle: each of the three copies of a character has its own portrait, so a card proven and shuffled back can be tracked.
- **Pixel-art scenes** for taxes, steals, assassinations, blocks, bluffs called out and characters falling. Open `/?pixdemo` to watch them all.
- **Time limits** (host picks, default Unlimited): one for challenging/blocking, one for your own turn. When time runs out you allow, take Income, or keep your hand.
- **Someone dropped out?** The host can let a bot play their seat so the game never stalls. When they come back, they get the seat back.
- **Take the hit** (team rule, on by default): when your challenge fails, a teammate can lose a card instead of you.
- **Boss your bots in chat:** teammate bots follow orders like "Viktor challenge", "don't call it", "block", "let it go", "take the hit", "tax" or "coup Mo". They wait a few extra seconds when a human teammate is around, so there's time to type.
- **Phone-first layout:** compact seats, and your controls stick to the bottom of the screen when it's your move.
- **Room chat:** one public chat for everyone in the room (both teams and spectators), with speech bubbles over seats during a game.
- **No accounts, no cheating:** the server deals and only sends each player their own hand.
- Installable on phones: Share → _Add to Home Screen_.

## How it works

```
public/index.html     page structure
public/style.css      all styles
public/js/art.js      card data, icons and the Nordic portraits
public/js/app.js      networking, rendering, regular animations, chat
public/js/pixel.js    pixel-art scenes (visit /?pixdemo to watch them all)
public/js/main.js     click handling and startup
public/_headers       security headers (CSP etc.)
src/engine.js         rules engine + bots, pure functions over a JSON state
src/room.js           one Cloudflare Durable Object per room: lobby, game, chat, bots, timers
src/worker.js         serves public/, routes /api/*, per-IP rate limits
test/                 engine.test.mjs plays thousands of bot games as a sanity check
```

Each room is a [Durable Object](https://developers.cloudflare.com/durable-objects/) that holds the authoritative game state and talks to players over WebSockets. Rooms with nobody in them are deleted after a day.

## Security

- The server is the only one who knows the cards. Each player is sent their own hand and nothing else, and every move is checked against the rules before it counts.
- Each player gets a random secret token stored in their browser, so nobody can act as someone else.
- Taking over a disconnected player's seat needs the host's approval.
- Per-IP rate limits on creating rooms (6 a minute) and looking them up (40 a minute), so room codes can't be scanned and the free quota can't be burned.
- Sockets that flood messages get dropped; messages over 2 KB are ignored; rooms cap at 24 people.
- Names and chat are stripped of control and invisible characters and always rendered as text, never HTML.
- A strict Content-Security-Policy (`public/_headers`) blocks injected scripts and framing.

Found something? Open an issue.

## Deploy your own (free)

You need a free Cloudflare account and Node 18+.

```sh
git clone https://github.com/<you>/team-coup.git
cd team-coup
npm install
npx wrangler login     # opens a browser to sign in to Cloudflare
npm run deploy         # prints your URL, e.g. https://team-coup.<you>.workers.dev
```

That URL is the game. Share it with friends.

The Workers Free plan covers casual play comfortably (100,000 requests a day, Durable Objects included).

## Develop

```sh
npm run dev    # http://localhost:8787 with a local Durable Object
npm test       # rules engine + bot fuzz test
npm run format # prettier
```

Ideas welcome: more bot personalities, Reformation (Inquisitor, allegiances), sound effects, chat.

## Credits

Coup was designed by Rikki Tahta and is published by Indie Boards & Cards / La Mame Games. This is an unofficial fan project for playing with friends, not affiliated with or endorsed by them. All artwork here (card icons, portraits, pixel scenes) is original and drawn in code. If you enjoy it, buy the physical game.

Code is MIT licensed.

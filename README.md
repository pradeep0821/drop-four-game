# Drop Four – Connect Four for 2 to 4 players

Static site, no build step, no server of your own.

## Play modes
- **On one device:** pass-and-play for 2 to 4 players.
- **Online:** one player creates a room and shares the code or invite link. Others join and the host starts the game. Connections are peer-to-peer (WebRTC) through PeerJS's free matchmaking service.

## Deploy on Vercel
1. Push this folder to GitHub.
2. On vercel.com: Add New → Project → import the repo.
3. Framework Preset: **Other**. Leave build settings empty. Deploy.

## Notes
- The host's browser keeps the game state, so if the host closes the tab the game ends.
- Some strict school or office networks block WebRTC. Use "Play on this device" there.

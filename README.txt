QUIZBLITZ — ONLINE MULTIPLAYER QUIZ GAME

WHAT IS INCLUDED
- 30 questions stored in public/questions.json
- Host creates a private 6-digit room PIN
- Players join from their own phones/computers
- 15-second question timer
- Correct answers earn 500–1000 points; faster answers earn more
- Live leaderboard and final standings
- Up to 50 players in a room

REQUIREMENTS
- Node.js (LTS recommended)
- Internet connection for Google Fonts and online multiplayer hosting

RUN ON YOUR COMPUTER
1. Extract the QuizBlitz folder.
2. Open the folder in VS Code.
3. Open Terminal > New Terminal.
4. Run: npm install
5. Run: npm start
6. Open http://localhost:3000 in your browser.

HOW TO PLAY LOCALLY
1. On one browser, click Create a game.
2. Share the 6-digit PIN with players.
3. Players click Join with PIN and enter their names.
4. Host clicks Start game.
5. Each player answers on their own device/browser.

MAKE IT AVAILABLE ONLINE
To let people on different networks join, deploy this Node.js project to a host that supports persistent Node.js processes and WebSockets (for example, Render or Railway).
- Push the project to a Git repository.
- Create a Web Service from that repository.
- Build command: npm install
- Start command: npm start
- The service must allow WebSocket connections.
- Share the deployed HTTPS website URL and the room PIN with players.

IMPORTANT
- Do not open index.html directly as a file. Start the Node server with npm start.
- The room data is held in server memory. If the server restarts, active rooms end.
- This starter project does not include accounts, persistent score history, or moderation tools.

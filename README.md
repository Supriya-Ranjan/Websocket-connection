# Video Call

A one-to-one video calling app. Two people enter the same room code and talk
directly from browser to browser.

Video and audio travel over WebRTC. The server only introduces the two browsers
to each other, using Socket.IO.

**Live demo:** https://video-call-app-view.onrender.com

The first connection may take up to a minute if the server has been idle.

## Features

- One-to-one video and audio calls, joined with a room code
- Mute, camera on/off and leave controls
- Choose the camera, microphone and speaker during a call, remembered for next time
- Shows when the other person is muted or has their camera off
- Falls back to audio only when there is no usable camera
- Reconnects when someone refreshes or rejoins
- Limits each room to two people

## Tech stack

- **Client:** React 18, React Router 7, Socket.IO client (Create React App)
- **Server:** Node.js, Express 5, Socket.IO

## Getting started

You need Node.js 20 or later.

```bash
git clone git@github.com:Supriya-Ranjan/Websocket-connection.git
cd Websocket-connection
```

Start the server:

```bash
cd server
npm install
npm run dev
```

In a second terminal, start the client from the project root:

```bash
cd client
npm install
npm start
```

Open http://localhost:3000.

### Try a call on one computer

1. Enter an email and a room code, then allow camera and microphone access.
2. Open a second tab and enter a different email with the same room code.
3. Mute one of the tabs to avoid an echo.

## Configuration

The defaults work for local development. To change them, copy the example files:

```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```

| File | Variable | Default | Purpose |
| --- | --- | --- | --- |
| `server/.env` | `PORT` | `8000` | Port the server listens on |
| `server/.env` | `CLIENT_URL` | any origin | The only web address allowed to connect |
| `client/.env` | `REACT_APP_SOCKET_URL` | `http://localhost:8000` | Address of the server |

Restart the server or client after changing its `.env` file.

## Scripts

| Folder | Command | What it does |
| --- | --- | --- |
| `server` | `npm run dev` | Starts the server and restarts it on code changes |
| `server` | `npm start` | Starts the server |
| `client` | `npm start` | Starts the development client |
| `client` | `npm test` | Runs the tests |
| `client` | `npm run build` | Creates a production build in `client/build` |

## How a call connects

1. Each browser opens the camera and microphone, then sends `join-room`.
2. When the second person joins, the server sends `user-joined` to the first.
3. The first browser sends an offer (`call-user`), and the second replies with an
   answer (`call-accepted`).
4. Both exchange `ice-candidate` messages to find a network path.
5. Video and audio then flow directly between the browsers.

`media-state` messages carry mic and camera changes. `user-left` tells the
remaining person that the call has ended.

## Project structure

```
client/src/
  pages/home.jsx         Join form
  pages/Room.jsx         Call page
  providers/Socket.jsx   Shared Socket.IO connection
  providers/Peer.jsx     Call logic (WebRTC and signalling)
  hooks/useDevices.js    Lists and switches cameras, microphones and speakers
  components/            Device settings panel and icons
  utils/                 Email format check and saved device choices
server/
  index.js               Signalling server, with a health check at /health
```

## Troubleshooting

- **`EADDRINUSE` on port 8000:** another process is using the port. Find it with
  `lsof -nP -iTCP:8000 -sTCP:LISTEN` on macOS or Linux and stop it.
- **CORS error in the browser:** the address you opened must match `CLIENT_URL`
  exactly, including the port. This often happens when the client starts on 3001
  because 3000 is taken.
- **Camera or microphone won't open:** check the browser's site permissions.
  Browsers only allow access on `localhost` or over HTTPS.

## Known limitations

- The speaker picker only appears in browsers that support choosing one.
- Someone who joins without a camera has to rejoin to start using one.
- There is no login. Anyone with the room code can join, and emails are only
  checked for format.
- Only STUN servers are configured, so calls between some networks will need a
  TURN server.
- Using the app from another device requires hosting it over HTTPS.

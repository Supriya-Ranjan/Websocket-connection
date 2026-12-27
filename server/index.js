require("dotenv").config({
  path: require("path").join(__dirname, ".env"),
  quiet: true,
});
const express = require("express");
const bodyParser = require("body-parser");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: process.env.CLIENT_URL || "*" },
});

// Middleware
app.use(bodyParser.json());

// Calls are one-to-one, so everything a socket sends goes to the only other
// person in its room.
const MAX_ROOM_SIZE = 2;

// Keep in sync with client/src/utils/email.js
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const leaveRoom = (socket) => {
  const { roomId, emailId } = socket.data;
  if (!roomId) return;
  socket.data = {};
  socket.leave(roomId);
  socket.to(roomId).emit("user-left", { emailId });
};

io.on("connection", (socket) => {
  console.log("New Connection");

  const sendToOtherUser = (event, payload) => {
    if (socket.data.roomId) socket.to(socket.data.roomId).emit(event, payload);
  };

  socket.on("join-room", (data) => {
    const { roomId, emailId } = data || {};
    if (typeof roomId !== "string" || typeof emailId !== "string") return;
    if (!roomId || !EMAIL_PATTERN.test(emailId)) return;

    leaveRoom(socket);
    const roomSize = io.sockets.adapter.rooms.get(roomId)?.size || 0;
    if (roomSize >= MAX_ROOM_SIZE) {
      socket.emit("room-full", { roomId });
      return;
    }

    console.log("User", emailId, "joined Room", roomId);
    socket.data = { roomId, emailId };
    socket.join(roomId);
    socket.emit("joined-room", { roomId });
    sendToOtherUser("user-joined", { emailId });
  });

  socket.on("call-user", (data) => {
    sendToOtherUser("incoming-call", {
      from: socket.data.emailId,
      offer: data?.offer,
    });
  });

  socket.on("call-accepted", (data) => {
    sendToOtherUser("call-accepted", { ans: data?.ans });
  });

  socket.on("ice-candidate", (data) => {
    sendToOtherUser("ice-candidate", { candidate: data?.candidate });
  });

  socket.on("media-state", (data) => {
    sendToOtherUser("media-state", {
      micOn: Boolean(data?.micOn),
      cameraOn: Boolean(data?.cameraOn),
    });
  });

  socket.on("leave-room", () => leaveRoom(socket));
  socket.on("disconnecting", () => leaveRoom(socket));
});

app.get("/health", (req, res) => res.send("ok"));

const PORT = process.env.PORT || 8000;
server.listen(PORT, () => console.log(`Server running at PORT ${PORT}`));

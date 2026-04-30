import express from "express";
import http from "http";
import { Server } from "socket.io";

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static("public"));

const rooms = {};

io.on("connection", (socket) => {
  socket.on("join-room", ({ roomId, userName }) => {
    socket.join(roomId);

    if (!rooms[roomId]) {
      rooms[roomId] = [];
    }

    rooms[roomId].push({
      socketId: socket.id,
      userName
    });

    socket.emit(
      "existing-users",
      rooms[roomId].filter((user) => user.socketId !== socket.id)
    );

    io.to(roomId).emit("participants-update", rooms[roomId]);

    socket.to(roomId).emit("user-joined", {
      socketId: socket.id,
      userName
    });
  });

  socket.on("offer", ({ target, offer }) => {
    io.to(target).emit("offer", {
      from: socket.id,
      offer
    });
  });

  socket.on("answer", ({ target, answer }) => {
    io.to(target).emit("answer", {
      from: socket.id,
      answer
    });
  });

  socket.on("ice-candidate", ({ target, candidate }) => {
    io.to(target).emit("ice-candidate", {
      from: socket.id,
      candidate
    });
  });

  socket.on("chat-message", ({ roomId, userName, message }) => {
    io.to(roomId).emit("chat-message", {
      userName,
      message,
      time: new Date().toLocaleTimeString()
    });
  });

  socket.on("disconnect", () => {
    for (const roomId in rooms) {
      const room = rooms[roomId];
      const updatedRoom = room.filter((user) => user.socketId !== socket.id);

      if (updatedRoom.length !== room.length) {
        rooms[roomId] = updatedRoom;

        io.to(roomId).emit("participants-update", rooms[roomId]);
        io.to(roomId).emit("user-left", { socketId: socket.id });

        if (rooms[roomId].length === 0) {
          delete rooms[roomId];
        }

        break;
      }
    }
  });
});

const PORT = 3000;
server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
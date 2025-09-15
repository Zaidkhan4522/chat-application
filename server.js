const path = require('path');
const http = require('http');
const express = require('express');
const socketio = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = socketio(server);

app.use(express.static(path.join(__dirname, 'public')));

// In-memory store (replace with DB for production)
const rooms = {}; // roomName -> {adminId, users: {socketId: username}, locked: bool, messages: [{id,from,username,text,time,private,toId}]}

io.on('connection', socket => {
  console.log('New WS connection', socket.id);

  socket.on('joinRoom', ({username, room}) => {
    socket.username = username;
    socket.room = room;

    if(!rooms[room]) {
      rooms[room] = { adminId: socket.id, users: {}, locked: false, messages: [] };
    }

    const roomObj = rooms[room];

    if(roomObj.locked && roomObj.adminId !== socket.id){
      socket.emit('roomLocked');
      return;
    }

    roomObj.users[socket.id] = username;
    socket.join(room);

    // send recent history (last 50)
    const history = roomObj.messages.slice(-50);
    socket.emit('messageHistory', history);

    // broadcast join system message
    const joinMsg = { id: Date.now()+Math.random(), from: 'system', username:'System', text: `${username} joined the room`, time: Date.now(), system: true };
    roomObj.messages.push(joinMsg);
    io.to(room).emit('systemMessage', joinMsg);
    io.to(room).emit('roomUsers', { users: Object.keys(roomObj.users).map(id=>({id, username: roomObj.users[id]})), adminId: roomObj.adminId, locked: roomObj.locked });
  });

  socket.on('chatMessage', ({text}) => {
    const room = socket.room;
    if(!room || !rooms[room]) return;
    const msg = { id: Date.now()+Math.random(), from: socket.id, username: socket.username, text, time: Date.now() };
    rooms[room].messages.push(msg);
    io.to(room).emit('message', msg);
  });

  socket.on('privateMessage', ({toId, text}) => {
    const room = socket.room;
    if(!room || !rooms[room]) return;
    const msg = { id: Date.now()+Math.random(), from: socket.id, username: socket.username, text, time: Date.now(), private: true, toId };
    rooms[room].messages.push(msg);
    // to sender and receiver only
    socket.emit('privateMessage', msg);
    io.to(toId).emit('privateMessage', msg);
  });

  socket.on('typing', ({typing}) => {
    if(socket.room) io.to(socket.room).emit('typing', {id: socket.id, username: socket.username, typing});
  });

  socket.on('removeUser', ({room, userId}) => {
    if(!rooms[room]) return;
    if(rooms[room].adminId !== socket.id) return;
    if(rooms[room].users[userId]){
      io.to(userId).emit('removedFromRoom', {room});
      io.sockets.sockets.get(userId)?.leave(room);
      delete rooms[room].users[userId];
      const sys = { id: Date.now()+Math.random(), from: 'system', username:'System', text: `${rooms[room].users[userId] || 'A user'} was removed by admin`, time: Date.now(), system: true };
      rooms[room].messages.push(sys);
      io.to(room).emit('roomUsers', { users: Object.keys(rooms[room].users).map(id=>({id, username: rooms[room].users[id]})), adminId: rooms[room].adminId, locked: rooms[room].locked });
    }
  });

  socket.on('clearChat', ({room}) => {
    if(!rooms[room]) return;
    if(rooms[room].adminId !== socket.id) return;
    rooms[room].messages = [];
    io.to(room).emit('chatCleared');
  });

  socket.on('lockRoom', ({room, lock}) => {
    if(!rooms[room]) return;
    if(rooms[room].adminId !== socket.id) return;
    rooms[room].locked = !!lock;
    io.to(room).emit('roomLockedState', rooms[room].locked);
  });

  socket.on('disconnect', () => {
    const room = socket.room;
    if(room && rooms[room]){
      const username = rooms[room].users[socket.id];
      delete rooms[room].users[socket.id];
      // system message
      const leaveMsg = { id: Date.now()+Math.random(), from: 'system', username:'System', text: `${username || 'A user'} left the room`, time: Date.now(), system: true };
      rooms[room].messages.push(leaveMsg);
      io.to(room).emit('systemMessage', leaveMsg);
      io.to(room).emit('roomUsers', { users: Object.keys(rooms[room].users).map(id=>({id, username: rooms[room].users[id]})), adminId: rooms[room].adminId, locked: rooms[room].locked });
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('Server running on port', PORT));

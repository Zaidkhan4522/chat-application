// client.js - modern UI interactions
const socket = io();
"scripts": {
  "build": "react-scripts build"
}

// Simple prompt for username & room (replace with proper UI in production)
let username = sessionStorage.getItem('username') || prompt('Enter your name') || ('User'+Math.floor(Math.random()*1000));
let room = sessionStorage.getItem('room') || prompt('Enter room name') || 'General';
sessionStorage.setItem('username', username);
sessionStorage.setItem('room', room);

document.getElementById('room-name').innerText = room;

socket.emit('joinRoom', {username, room});

const msgForm = document.getElementById('msg-form');
const msgInput = document.getElementById('msg');
const messages = document.getElementById('messages');
const usersList = document.getElementById('users');
const typingDiv = document.getElementById('typing');
const roomControls = document.getElementById('room-controls');

let users = [];
let adminId = null;
let typingTimeout = null;

// Helpers
function timeString(ts){
  const d = new Date(ts);
  return d.toLocaleTimeString();
}
function addMessage(msg, opts={}){
  const el = document.createElement('div');
  el.className = 'msg' + (msg.system? ' system':'' ) + (msg.private? ' private':'' ) + (opts.me? ' me':'');
  el.innerHTML = '<div class="meta"><span class="user">'+(msg.username||'')+'</span><span class="time">'+timeString(msg.time)+'</span></div><div class="text">'+escapeHtml(msg.text)+'</div>';
  messages.appendChild(el);
  messages.scrollTop = messages.scrollHeight;
}
function escapeHtml(s){ return String(s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":"&#39;"})[c]); }

// Events
socket.on('messageHistory', history => {
  history.forEach(h => addMessage(h));
});

socket.on('message', msg => addMessage(msg));
socket.on('systemMessage', msg => addMessage(msg, {system:true}));
socket.on('privateMessage', msg => {
  // show privately (only if sender or recipient)
  addMessage(msg, {private:true});
});
socket.on('roomUsers', ({users: ulist, adminId: aId, locked}) => {
  users = ulist;
  adminId = aId;
  renderUsers();
  renderRoomControls(locked);
});

socket.on('chatCleared', () => {
  messages.innerHTML = '';
  const notice = {username:'System', text:'Chat cleared by admin', time: Date.now(), system:true};
  addMessage(notice);
});

socket.on('roomLocked', () => {
  alert('Room is locked. Cannot join.');
});

socket.on('roomLockedState', locked => {
  renderRoomControls(locked);
});

socket.on('removedFromRoom', ({room}) => {
  alert('You were removed from room: ' + room);
  window.location.href = '/';
});

socket.on('typing', ({id, username, typing}) => {
  if(typing){
    typingDiv.innerText = username + ' is typing...';
  } else {
    typingDiv.innerText = '';
  }
});

// UI actions
msgForm.addEventListener('submit', e => {
  e.preventDefault();
  const text = msgInput.value.trim();
  if(!text) return;
  if(text.startsWith('/pm ')){ // /pm <username> message
    const parts = text.split(' ');
    const toName = parts[1];
    const msgText = parts.slice(2).join(' ');
    const to = users.find(u=>u.username===toName);
    if(to){
      socket.emit('privateMessage', {toId: to.id, text: msgText});
      addMessage({username: '(to '+toName+') '+username, text: msgText, time: Date.now(), private:true}, {me:true});
    } else {
      alert('User not found: ' + toName);
    }
  } else {
    socket.emit('chatMessage', {text});
  }
  msgInput.value = '';
  socket.emit('typing', {typing:false});
});

msgInput.addEventListener('input', () => {
  socket.emit('typing', {typing:true});
  clearTimeout(typingTimeout);
  typingTimeout = setTimeout(()=> socket.emit('typing', {typing:false}), 800);
});

// render users
function renderUsers(){
  usersList.innerHTML = '';
  users.forEach(u=>{
    const li = document.createElement('li');
    li.innerText = u.username + (u.id===adminId? ' (admin)':'');
    if(adminId===socket.id && u.id !== socket.id){
      const btn = document.createElement('button');
      btn.innerText = 'Kick';
      btn.onclick = ()=> {
        if(confirm('Remove '+u.username+'?')){
          socket.emit('removeUser', {room, userId: u.id});
        }
      };
      li.appendChild(btn);
      const pm = document.createElement('button');
      pm.innerText = 'PM';
      pm.onclick = ()=> {
        const text = prompt('Enter private message to '+u.username);
        if(text) socket.emit('privateMessage', {toId: u.id, text});
      };
      li.appendChild(pm);
    } else {
      const pm = document.createElement('button');
      pm.innerText = 'PM';
      pm.onclick = ()=> {
        const text = prompt('Enter private message to '+u.username);
        if(text) socket.emit('privateMessage', {toId: u.id, text});
      };
      li.appendChild(pm);
    }
    usersList.appendChild(li);
  });
}

// room controls (lock, clear)
function renderRoomControls(locked){
  roomControls.innerHTML = '';
  if(adminId===socket.id){
    const lockBtn = document.createElement('button');
    lockBtn.innerText = locked? 'Unlock Room':'Lock Room';
    lockBtn.onclick = ()=> {
      socket.emit('lockRoom', {room, lock: !locked});
    };
    const clearBtn = document.createElement('button');
    clearBtn.innerText = 'Clear Chat';
    clearBtn.onclick = ()=> {
      if(confirm('Clear chat for everyone?')) socket.emit('clearChat', {room});
    };
    roomControls.appendChild(lockBtn);
    roomControls.appendChild(clearBtn);
  } else {
    const state = document.createElement('div');
    state.innerText = locked? 'Room is locked':'';
    roomControls.appendChild(state);
  }
}

// Emoji button simple insert
document.getElementById('emoji-btn').addEventListener('click', ()=> {
  msgInput.value += '😊';
  msgInput.focus();
});

const socket = io();

const userNameInput = document.getElementById("userName");
const roomIdInput = document.getElementById("roomId");
const createRoomBtn = document.getElementById("createRoomBtn");
const joinRoomBtn = document.getElementById("joinRoomBtn");
const copyLinkBtn = document.getElementById("copyLinkBtn");
const startCameraBtn = document.getElementById("startCameraBtn");
const shareBtn = document.getElementById("shareBtn");
const toggleMicBtn = document.getElementById("toggleMicBtn");
const toggleCamBtn = document.getElementById("toggleCamBtn");
const leaveBtn = document.getElementById("leaveBtn");
const localVideo = document.getElementById("localVideo");
const remoteVideo = document.getElementById("remoteVideo");
const participantsList = document.getElementById("participantsList");
const chatMessages = document.getElementById("chatMessages");
const chatInput = document.getElementById("chatInput");
const sendChatBtn = document.getElementById("sendChatBtn");

let roomId = "";
let userName = "";
let localStream = null;
let screenStream = null;
let peerConnection = null;
let remoteSocketId = null;
let isMicEnabled = true;
let isCamEnabled = true;

const rtcConfig = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" }
  ]
};

function generateRoomId() {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

function updateParticipants(users) {
  participantsList.innerHTML = "";
  users.forEach((user) => {
    const li = document.createElement("li");
    li.textContent = user.userName + (user.socketId === socket.id ? " (You)" : "");
    participantsList.appendChild(li);
  });
}

function addChatMessage({ userName, message, time }) {
  const div = document.createElement("div");
  div.className = "chat-message";
  div.innerHTML = `<strong>${userName}</strong> <small>${time}</small><br>${message}`;
  chatMessages.appendChild(div);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

async function startCamera() {
  try {
    localStream = await navigator.mediaDevices.getUserMedia({
      video: true,
      audio: true
    });
    localVideo.srcObject = localStream;
  } catch (error) {
    alert("Could not access camera or mic");
    console.error(error);
  }
}

async function createPeerConnection(targetSocketId) {
  remoteSocketId = targetSocketId;
  peerConnection = new RTCPeerConnection(rtcConfig);

  peerConnection.onicecandidate = (event) => {
    if (event.candidate) {
      socket.emit("ice-candidate", {
        target: remoteSocketId,
        candidate: event.candidate
      });
    }
  };

  peerConnection.ontrack = (event) => {
    remoteVideo.srcObject = event.streams[0];
  };

  const activeStream = screenStream || localStream;
  if (activeStream) {
    activeStream.getTracks().forEach((track) => {
      peerConnection.addTrack(track, activeStream);
    });
  }
}

async function makeOffer(targetSocketId) {
  await createPeerConnection(targetSocketId);
  const offer = await peerConnection.createOffer();
  await peerConnection.setLocalDescription(offer);

  socket.emit("offer", {
    target: targetSocketId,
    offer
  });
}

async function startScreenShare() {
  try {
    screenStream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: true
    });

    localVideo.srcObject = screenStream;

    if (peerConnection) {
      const screenTrack = screenStream.getVideoTracks()[0];
      const sender = peerConnection.getSenders().find((s) => s.track && s.track.kind === "video");

      if (sender) {
        await sender.replaceTrack(screenTrack);
      }
    }

    const [track] = screenStream.getVideoTracks();
    track.onended = async () => {
      if (localStream) {
        localVideo.srcObject = localStream;

        if (peerConnection) {
          const camTrack = localStream.getVideoTracks()[0];
          const sender = peerConnection.getSenders().find((s) => s.track && s.track.kind === "video");

          if (sender && camTrack) {
            await sender.replaceTrack(camTrack);
          }
        }
      }

      screenStream = null;
    };
  } catch (error) {
    console.error("Error starting screen share:", error);
  }
}

createRoomBtn.addEventListener("click", () => {
  roomIdInput.value = generateRoomId();
});

joinRoomBtn.addEventListener("click", async () => {
  roomId = roomIdInput.value.trim();
  userName = userNameInput.value.trim();

  if (!roomId || !userName) {
    alert("Enter name and room ID");
    return;
  }

  if (!localStream) {
    await startCamera();
  }

  socket.emit("join-room", { roomId, userName });
});

copyLinkBtn.addEventListener("click", () => {
  const room = roomIdInput.value.trim();
  if (!room) {
    alert("Enter room ID first");
    return;
  }

  const link = `${window.location.origin}?room=${room}`;
  navigator.clipboard.writeText(link);
  alert("Room link copied");
});

shareBtn.addEventListener("click", startScreenShare);
startCameraBtn.addEventListener("click", startCamera);

toggleMicBtn.addEventListener("click", () => {
  if (!localStream) return;
  isMicEnabled = !isMicEnabled;
  localStream.getAudioTracks().forEach((track) => {
    track.enabled = isMicEnabled;
  });
  toggleMicBtn.textContent = isMicEnabled ? "Mute Mic" : "Unmute Mic";
});

toggleCamBtn.addEventListener("click", () => {
  if (!localStream) return;
  isCamEnabled = !isCamEnabled;
  localStream.getVideoTracks().forEach((track) => {
    track.enabled = isCamEnabled;
  });
  toggleCamBtn.textContent = isCamEnabled ? "Stop Camera" : "Start Camera";
});

leaveBtn.addEventListener("click", () => {
  window.location.reload();
});

sendChatBtn.addEventListener("click", () => {
  const message = chatInput.value.trim();
  if (!message || !roomId || !userName) return;

  socket.emit("chat-message", {
    roomId,
    userName,
    message
  });

  chatInput.value = "";
});

chatInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    sendChatBtn.click();
  }
});

socket.on("existing-users", async (users) => {
  if (users.length > 0) {
    await makeOffer(users[0].socketId);
  }
});

socket.on("user-joined", async ({ socketId }) => {
  if (!peerConnection) {
    await makeOffer(socketId);
  }
});

socket.on("offer", async ({ from, offer }) => {
  await createPeerConnection(from);
  await peerConnection.setRemoteDescription(new RTCSessionDescription(offer));
  const answer = await peerConnection.createAnswer();
  await peerConnection.setLocalDescription(answer);

  socket.emit("answer", {
    target: from,
    answer
  });
});

socket.on("answer", async ({ answer }) => {
  if (!peerConnection) return;
  await peerConnection.setRemoteDescription(new RTCSessionDescription(answer));
});

socket.on("ice-candidate", async ({ candidate }) => {
  if (!peerConnection) return;
  try {
    await peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
  } catch (error) {
    console.error(error);
  }
});

socket.on("chat-message", addChatMessage);
socket.on("participants-update", updateParticipants);

socket.on("user-left", ({ socketId }) => {
  if (remoteSocketId === socketId) {
    remoteVideo.srcObject = null;
    if (peerConnection) {
      peerConnection.close();
      peerConnection = null;
    }
  }
});

window.addEventListener("load", () => {
  const params = new URLSearchParams(window.location.search);
  const room = params.get("room");
  if (room) {
    roomIdInput.value = room;
  }
});
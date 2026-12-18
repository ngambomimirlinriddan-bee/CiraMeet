
const socket = io();

// Informations du participant
const username = sessionStorage.getItem("ciraUsername");
const room = sessionStorage.getItem("ciraRoom");

// Éléments HTML
const welcomeTitle = document.getElementById("welcomeTitle");
const roomName = document.getElementById("roomName");
const roomCodeCopy = document.getElementById("roomCodeCopy");
const selfName = document.getElementById("selfName");
const videoAvatar = document.getElementById("videoAvatar");
const localVideo = document.getElementById("localVideo");
const cameraIndicator = document.getElementById("cameraIndicator");

const message = document.getElementById("message");
const sideMessage = document.getElementById("sideMessage");
const participantCount = document.getElementById("participantCount");
const sideCount = document.getElementById("sideCount");
const participantList = document.getElementById("participantList");
const participantTiles = document.getElementById("participantTiles");

const micBtn = document.getElementById("micBtn");
const cameraBtn = document.getElementById("cameraBtn");
const shareBtn = document.getElementById("shareBtn");
const stopShareBtn = document.getElementById("stopShareBtn");
const leaveBtn = document.getElementById("leaveBtn");
const moreBtn = document.getElementById("moreBtn");
const copyRoomBtn = document.getElementById("copyRoomBtn");

const screenSharePanel = document.getElementById("screenSharePanel");
const screenVideo = document.getElementById("screenVideo");

// Gestion de l'enregistrement
const recordBtn = document.getElementById("recordBtn");
const recordLabel = document.getElementById("recordLabel");
const pauseRecordBtn = document.getElementById("pauseRecordBtn");
const stopRecordBtn = document.getElementById("stopRecordBtn");

let mediaRecorder = null;
let recordedChunks = [];
let recordingStream = null;

const recordingStatus = document.getElementById("recordingStatus");
const recordingTimer = document.getElementById("recordingTimer");

let recordingSeconds = 0;
let recordingInterval = null;

// Éléments de la discussion publique
const chatMessages = document.getElementById("chatMessages");
const chatForm = document.getElementById("chatForm");
const chatInput = document.getElementById("chatInput");

const handBtn = document.getElementById("handBtn");
const handLabel = document.getElementById("handLabel");
const sharedNotes = document.getElementById("sharedNotes");
const notesStatus = document.getElementById("notesStatus");

// Envoyer les notes lorsqu'on écrit
sharedNotes.addEventListener("input", () => {
  socket.emit("notes-update", sharedNotes.value);
  notesStatus.textContent = "Synchronisation en cours...";
});

// Recevoir les notes partagées
socket.on("notes-content", (content) => {
  if (sharedNotes.value !== content) {
    sharedNotes.value = content;
  }

  notesStatus.textContent = "Notes synchronisées";
});

let handRaised = false;


// Variables de communication
let localStream = null;
let screenStream = null;
let peer = null;
let peerId = null;
let roomJoined = false;
let micEnabled = false;
let cameraEnabled = false;
let currentRole = "participant";

const calls = new Map();
const remoteStreams = new Map();

// Vérifier les informations de réunion
if (!username || !room) {
  window.location.replace("/");
} else {
  welcomeTitle.textContent = `Bienvenue, ${username} !`;
  roomName.textContent = room;
  roomCodeCopy.textContent = room;
  selfName.textContent = username;
  videoAvatar.textContent = username.charAt(0).toUpperCase();
}

function showMessage(text, color = "") {
  message.textContent = text;
  message.style.color = color || "";
}

function updateControl(button, enabled, label, activeText, inactiveText) {
  button.classList.toggle("is-active", enabled);
  button.classList.toggle("is-off", !enabled);
  button.setAttribute("aria-pressed", String(enabled));
  button.title = enabled ? activeText : inactiveText;
  button.setAttribute("aria-label", button.title);
  label.textContent = enabled ? activeText : inactiveText;
}


// ======================================
// ÉLÉMENTS DE LA DISCUSSION PRIVÉE
// ======================================

const privateRecipient = document.getElementById("privateRecipient");
const privateChatMessages = document.getElementById("privateChatMessages");
const privateChatForm = document.getElementById("privateChatForm");
const privateChatInput = document.getElementById("privateChatInput");
const privateSendBtn = document.getElementById("privateSendBtn");
const privateChatStatus = document.getElementById("privateChatStatus");

// Participant avec lequel on discute actuellement
let selectedPrivateRecipientId = "";

// Historique des conversations privées
const privateConversations = new Map();

// ======================================
// GESTION DES CONVERSATIONS PRIVÉES
// ======================================

// Afficher les messages d'une conversation
function renderPrivateConversation(recipientId) {
  privateChatMessages.replaceChildren();

  const messages = privateConversations.get(recipientId) || [];

  if (messages.length === 0) {
    const empty = document.createElement("p");
    empty.className = "chat-empty";
    empty.textContent = "Aucun message pour le moment.";
    privateChatMessages.appendChild(empty);
    return;
  }

  messages.forEach(data => {
    const messageBox = document.createElement("div");
    messageBox.className = "private-chat-message";

    if (data.senderId === socket.id) {
      messageBox.classList.add("own-message");
    }

    const header = document.createElement("div");
    header.className = "chat-message-header";

    const sender = document.createElement("span");
    sender.className = "chat-sender";
    sender.textContent = data.senderId === socket.id
      ? "Vous"
      : data.senderName;

    const time = document.createElement("span");
    time.className = "chat-time";

    const date = new Date(data.timestamp);
    time.textContent = isNaN(date.getTime())
      ? ""
      : date.toLocaleTimeString("fr-FR", {
          hour: "2-digit",
          minute: "2-digit"
        });

    const content = document.createElement("p");
    content.textContent = data.message;

    header.append(sender, time);
    messageBox.append(header, content);
    privateChatMessages.appendChild(messageBox);
  });

  privateChatMessages.scrollTop = privateChatMessages.scrollHeight;
}

// Sélectionner un participant
privateRecipient.addEventListener("change", () => {
  selectedPrivateRecipientId = privateRecipient.value;

  const hasRecipient = Boolean(selectedPrivateRecipientId);

  privateChatInput.disabled = !hasRecipient;
  privateSendBtn.disabled = !hasRecipient;

  if (!hasRecipient) {
    privateChatStatus.textContent = "Aucune conversation sélectionnée.";
    privateChatMessages.replaceChildren();

    const empty = document.createElement("p");
    empty.className = "chat-empty";
    empty.textContent = "Sélectionnez un participant pour commencer.";
    privateChatMessages.appendChild(empty);
    return;
  }

  const selectedOption =
    privateRecipient.options[privateRecipient.selectedIndex];

  privateChatStatus.textContent =
    "Conversation avec " + selectedOption.textContent;

  renderPrivateConversation(selectedPrivateRecipientId);
});

// Recevoir un message privé
socket.on("private-message", (data) => {
  const counterpartId = data.senderId === socket.id
    ? data.receiverId
    : data.senderId;

  if (!privateConversations.has(counterpartId)) {
    privateConversations.set(counterpartId, []);
  }

  privateConversations.get(counterpartId).push(data);

  if (selectedPrivateRecipientId === counterpartId) {
    renderPrivateConversation(counterpartId);
  }
});

// Afficher les erreurs de messages privés
socket.on("private-message-error", (error) => {
  privateChatStatus.textContent = error;
});

// Envoyer un message privé
privateChatForm.addEventListener("submit", (event) => {
  event.preventDefault();

  const message = privateChatInput.value.trim();

  if (!selectedPrivateRecipientId) {
    privateChatStatus.textContent =
      "Veuillez sélectionner un participant.";
    return;
  }

  if (!message) return;

  if (!socket.connected) {
    privateChatStatus.textContent =
      "Connexion au serveur interrompue.";
    return;
  }

  socket.emit("private-message", {
    targetId: selectedPrivateRecipientId,
    message: message
  });

  privateChatInput.value = "";
  privateChatInput.focus();
});



// Récupérer la caméra et le microphone
async function ensureLocalStream() {
  if (localStream) return localStream;

  try {
    localStream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: true
    });

    localStream.getAudioTracks().forEach(track => {
      track.enabled = micEnabled;
    });

    localStream.getVideoTracks().forEach(track => {
      track.enabled = cameraEnabled;
    });

    localVideo.srcObject = localStream;
    refreshMediaDisplay();

    return localStream;
  } catch (error) {
    console.error("Erreur caméra/micro :", error);
    showMessage(
      "Impossible d'accéder à la caméra ou au microphone. Vérifiez les autorisations.",
      "#ff718d"
    );
    return null;
  }
}

// Affichage des commandes caméra et microphone
function refreshMediaDisplay() {
  const videoTrack = localStream?.getVideoTracks()[0];
  const audioTrack = localStream?.getAudioTracks()[0];

  if (videoTrack) videoTrack.enabled = cameraEnabled;
  if (audioTrack) audioTrack.enabled = micEnabled;

  localVideo.hidden = !cameraEnabled;
  videoAvatar.hidden = cameraEnabled;

  cameraIndicator.textContent = cameraEnabled
    ? "Caméra activée"
    : "Caméra désactivée";

  updateControl(
    cameraBtn,
    cameraEnabled,
    document.getElementById("cameraLabel"),
    "Caméra active",
    "Caméra"
  );

  updateControl(
    micBtn,
    micEnabled,
    document.getElementById("micLabel"),
    "Micro actif",
    "Micro coupé"
  );
}


// Créer le carreau d'un participant
function createParticipantTile(remotePeerId, remoteUsername = "Participant") {
  let tile = document.getElementById(`participant-${remotePeerId}`);

  if (!tile) {
    tile = document.createElement("article");
    tile.className = "participant-tile";
    tile.id = `participant-${remotePeerId}`;

    const avatar = document.createElement("div");
    avatar.className = "video-avatar";
    avatar.textContent = remoteUsername.charAt(0).toUpperCase();

    const video = document.createElement("video");
    video.autoplay = true;
    video.playsInline = true;
    video.className = "remote-video";
    video.hidden = true;

    const label = document.createElement("div");
    label.className = "video-label";
    label.textContent = remoteUsername;

    tile.append(avatar, video, label);
    participantTiles.appendChild(tile);
  }

  const label = tile.querySelector(".video-label");
  const avatar = tile.querySelector(".video-avatar");

  if (label) label.textContent = remoteUsername;
  if (avatar) avatar.textContent = remoteUsername.charAt(0).toUpperCase();

  return tile;
}

// Afficher la vidéo d'un participant distant
function displayRemoteVideo(remotePeerId, stream, remoteUsername = "Participant") {
  const tile = createParticipantTile(remotePeerId, remoteUsername);
  const video = tile.querySelector("video");
  const avatar = tile.querySelector(".video-avatar");

  video.srcObject = stream;
  video.hidden = false;

  video.play().catch(error => {
    console.warn("Lecture vidéo distante :", error);
  });

  if (avatar) avatar.hidden = true;
}


// ======================================
// ENREGISTREMENT LOCAL DE LA RÉUNION
// ======================================

let recordingCanvas = null;
let recordingContext = null;
let recordingAnimation = null;
let recordingAudioContext = null;
let recordingAudioDestination = null;

const recordingVideos = new Map();
const connectedAudioStreams = new Set();
const audioSources = [];

function getRecordingVideo(key, stream) {
  let video = recordingVideos.get(key);

  if (!video) {
    video = document.createElement("video");
    video.autoplay = true;
    video.muted = true;
    video.playsInline = true;
    recordingVideos.set(key, video);
  }

  if (video.srcObject !== stream) {
    video.srcObject = stream;
    video.play().catch(error => {
      console.warn("Lecture du flux pour l'enregistrement :", error);
    });
  }

  return video;
}

function connectRecordingAudio(stream) {
  if (!recordingAudioContext || !recordingAudioDestination) return;
  if (!stream || connectedAudioStreams.has(stream)) return;

  const audioTracks = stream.getAudioTracks();

  if (audioTracks.length === 0) return;

  const audioStream = new MediaStream(audioTracks);
  const source = recordingAudioContext.createMediaStreamSource(audioStream);

  source.connect(recordingAudioDestination);

  audioSources.push(source);
  connectedAudioStreams.add(stream);
}

function drawRecordingFrame() {
  if (!recordingContext || !recordingCanvas) return;

  const sources = [];

  // Vidéo locale : écran partagé en priorité, sinon caméra
  const localVideoStream = screenStream || localStream;

  if (localVideoStream?.getVideoTracks().length) {
    sources.push({
      key: "local",
      name: `${username} (Vous)`,
      stream: localVideoStream
    });
  }

  // Vidéos des autres participants
  for (const [remotePeerId, stream] of remoteStreams.entries()) {
    if (stream?.getVideoTracks().length) {
      const participant = document.querySelector(
        `#participantList li[data-peer-id="${remotePeerId}"]`
      );

      const remoteUsername = participant?.querySelector(
        ".participant-details span"
      )?.textContent || "Participant";

      sources.push({
        key: remotePeerId,
        name: remoteUsername,
        stream
      });
    }
  }

  // Préparer le fond
  const width = recordingCanvas.width;
  const height = recordingCanvas.height;

  recordingContext.fillStyle = "#151923";
  recordingContext.fillRect(0, 0, width, height);

  // Calculer la disposition des vidéos
  const columns = Math.ceil(Math.sqrt(sources.length || 1));
  const rows = Math.ceil((sources.length || 1) / columns);

  const tileWidth = width / columns;
  const tileHeight = height / rows;

  sources.forEach((source, index) => {
    const video = getRecordingVideo(source.key, source.stream);

    const x = (index % columns) * tileWidth;
    const y = Math.floor(index / columns) * tileHeight;

    if (video.readyState >= 2) {
      recordingContext.drawImage(
        video,
        x,
        y,
        tileWidth,
        tileHeight
      );
    }

    // Nom du participant
    recordingContext.fillStyle = "rgba(0, 0, 0, 0.65)";
    recordingContext.fillRect(x + 10, y + tileHeight - 42, 220, 30);

    recordingContext.fillStyle = "#ffffff";
    recordingContext.font = "18px Arial";
    recordingContext.fillText(
      source.name,
      x + 20,
      y + tileHeight - 22
    );
  });

  // Ajouter les pistes audio disponibles
  connectRecordingAudio(localStream);

  for (const stream of remoteStreams.values()) {
    connectRecordingAudio(stream);
  }

  recordingAnimation = requestAnimationFrame(drawRecordingFrame);
}


// Démarrer l'enregistrement
async function startMeetingRecording() {
  if (mediaRecorder?.state === "recording") return;

  if (!localStream) {
    showMessage("Active d'abord ta caméra ou ton microphone.", "#ff718d");
    return;
  }

  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
    showMessage("L'enregistrement n'est pas pris en charge par ce navigateur.", "#ff718d");
    return;
  }

  try {
    recordedChunks = [];
    recordingVideos.clear();
    connectedAudioStreams.clear();
    audioSources.length = 0;

    recordingCanvas = document.createElement("canvas");
    recordingCanvas.width = 1280;
    recordingCanvas.height = 720;

    recordingContext = recordingCanvas.getContext("2d");

    recordingAudioContext = new (
      window.AudioContext || window.webkitAudioContext
    )();

    await recordingAudioContext.resume();

    recordingAudioDestination = recordingAudioContext.createMediaStreamDestination();

    // Préparer les flux vidéo et audio
    drawRecordingFrame();

    const videoStream = recordingCanvas.captureStream(25);

    const recordingTracks = [
      ...videoStream.getVideoTracks(),
      ...recordingAudioDestination.stream.getAudioTracks()
    ];

    recordingStream = new MediaStream(recordingTracks);

    // Choisir un format compatible
    const mimeTypes = [
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm"
    ];

    const mimeType = mimeTypes.find(type =>
      MediaRecorder.isTypeSupported(type)
    );

    mediaRecorder = new MediaRecorder(
      recordingStream,
      mimeType ? { mimeType } : undefined
    );

    mediaRecorder.ondataavailable = event => {
      if (event.data && event.data.size > 0) {
        recordedChunks.push(event.data);
      }
    };

    mediaRecorder.onstop = async () => {
      clearInterval(recordingInterval);
      recordingInterval = null;
      recordingStatus.hidden = true;
      const blob = new Blob(recordedChunks, {
        type: mediaRecorder.mimeType || "video/webm"
      });

      if (blob.size > 0) {
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");

        link.href = url;
        link.download = `CiraMeet-${room}-${Date.now()}.webm`;

        document.body.appendChild(link);
        link.click();
        link.remove();

        setTimeout(() => URL.revokeObjectURL(url), 60000);

        showMessage("Enregistrement terminé. Téléchargement lancé.");
      }

      // Nettoyer les ressources
      cancelAnimationFrame(recordingAnimation);

      recordingStream?.getTracks().forEach(track => track.stop());
      recordingStream = null;

      audioSources.forEach(source => source.disconnect());
      audioSources.length = 0;

      connectedAudioStreams.clear();

      if (recordingAudioContext) {
        await recordingAudioContext.close();
      }

      recordingAudioContext = null;
      recordingAudioDestination = null;

      recordingVideos.clear();

      recordBtn.disabled = false;
      pauseRecordBtn.disabled = true;
      stopRecordBtn.disabled = true;

      pauseRecordBtn.textContent = "Pause";
      recordLabel.textContent = "Enregistrer";
      recordBtn.title = "Démarrer l'enregistrement";
      recordBtn.setAttribute("aria-label", "Démarrer l'enregistrement");
    };

    mediaRecorder.start(1000);
    recordBtn.title = "Enregistrement en cours";
    recordBtn.setAttribute("aria-label", "Enregistrement en cours");
    recordingSeconds = 0;
recordingTimer.textContent = "00:00";
recordingStatus.hidden = false;

recordingInterval = setInterval(() => {
  if (mediaRecorder?.state !== "recording") return;

  recordingSeconds++;

  const minutes = String(
    Math.floor(recordingSeconds / 60)
  ).padStart(2, "0");

  const seconds = String(
    recordingSeconds % 60
  ).padStart(2, "0");

  recordingTimer.textContent = `${minutes}:${seconds}`;
}, 1000);

    recordBtn.disabled = true;
    pauseRecordBtn.disabled = false;
    stopRecordBtn.disabled = false;

    recordLabel.textContent = "Enregistrement en cours";

    showMessage("L'enregistrement de la réunion a commencé.");
  } catch (error) {
    console.error("Erreur d'enregistrement :", error);
    showMessage("Impossible de démarrer l'enregistrement.", "#ff718d");
  }
}


// Mettre en pause ou reprendre
function toggleRecordingPause() {
  recordingStatus.classList.add("is-paused");
  if (!mediaRecorder) return;

  if (mediaRecorder.state === "recording") {
    mediaRecorder.pause();
    pauseRecordBtn.textContent = "Reprendre";
    showMessage("Enregistrement mis en pause.");

  } else if (mediaRecorder.state === "paused") {
    mediaRecorder.resume();
    pauseRecordBtn.textContent = "Pause";
    showMessage("Enregistrement repris.");
    recordingStatus.classList.remove("is-paused");
  }
}


// Arrêter l'enregistrement
function stopMeetingRecording() {
  if (
    mediaRecorder &&
    mediaRecorder.state !== "inactive"
  ) {
    mediaRecorder.stop();
  }
}


// Relier les boutons HTML
recordBtn?.addEventListener("click", startMeetingRecording);

pauseRecordBtn?.addEventListener("click", toggleRecordingPause);

stopRecordBtn?.addEventListener("click", stopMeetingRecording);



// Nettoyer une connexion
function removeCall(remotePeerId) {
  const call = calls.get(remotePeerId);

  if (call) {
    call.close();
    calls.delete(remotePeerId);
  }

  remoteStreams.delete(remotePeerId);
  document.getElementById(`participant-${remotePeerId}`)?.remove();
}

// Recevoir le flux d'un appel PeerJS

function handleCall(call) {
  const remotePeerId = call.peer;

  console.log("HANDLE CALL :", remotePeerId);

  // Éviter plusieurs appels vers le même participant
  if (calls.has(remotePeerId)) {
    console.warn("Appel déjà existant :", remotePeerId);
    call.close();
    return;
  }

  calls.set(remotePeerId, call);

  call.on("stream", remoteStream => {
    console.log("FLUX DISTANT REÇU :", remotePeerId);

    remoteStreams.set(remotePeerId, remoteStream);

    const participant = document.querySelector(
      `#participantList li[data-peer-id="${remotePeerId}"]`
    );

    const remoteUsername = participant?.querySelector(
      ".participant-details span"
    )?.textContent || "Participant";

    displayRemoteVideo(remotePeerId, remoteStream, remoteUsername);
  });

  call.on("close", () => {
    console.warn("APPEL FERMÉ :", remotePeerId);
    removeCall(remotePeerId);
  });

  call.on("error", error => {
    console.error("ERREUR PEERJS :", error);
    removeCall(remotePeerId);
  });

  const pc = call.peerConnection;

  if (pc) {
    pc.addEventListener("iceconnectionstatechange", () => {
      console.log("ICE STATE :", pc.iceConnectionState);
    });

    pc.addEventListener("connectionstatechange", () => {
      console.log("CONNECTION STATE :", pc.connectionState);
    });

    pc.addEventListener("icecandidateerror", event => {
      console.error("ICE CANDIDATE ERROR :", event);
    });
  }

  console.log("Réponse à l'appel :", remotePeerId);
  call.answer(getPeerStream());
}


// Appeler un participant
function callParticipant(remotePeerId) {
  if (!peer || !localStream || !remotePeerId) return;

  if (remotePeerId === peerId || calls.has(remotePeerId)) return;

  console.log("Appel PeerJS vers :", remotePeerId);

  const call = peer.call(remotePeerId, getPeerStream());

  if (call) {
    handleCall(call);
  }
}

// Initialiser PeerJS
function initializePeer() {
  if (peer) return;

  peer = new Peer(undefined, {
    host: window.location.hostname,
    port: window.location.port || (window.location.protocol === "https:" ? 443 : 80),
    path: "/peerjs",
    secure: window.location.protocol === "https:"
  });

  peer.on("open", id => {
    peerId = id;
    console.log("Identifiant PeerJS :", peerId);
    announcePeer();
  });

  peer.on("call", call => {
    console.log("Appel entrant de :", call.peer);
    handleCall(call);
  });

  peer.on("error", error => {
    console.error("Erreur PeerJS :", error);
    showMessage("Erreur de connexion PeerJS : " + error.type, "#ff718d");
  });

  peer.on("disconnected", () => {
    console.warn("PeerJS déconnecté du serveur.");
    showMessage("Connexion PeerJS interrompue.", "#ff718d");
  });
}

// Annoncer son identifiant PeerJS aux participants
function announcePeer() {
  if (peerId && roomJoined && socket.connected) {
    socket.emit("peer-ready", peerId);
  }
}

// Connexion Socket.IO

socket.on("connect", async () => {
  if (!username || !room) return;

  showMessage("Connexion au serveur...");

  // Rejoindre la salle sans attendre la caméra
  socket.emit("join-room", { username, room });

  // Préparer ensuite la caméra et le microphone
  const stream = await ensureLocalStream();

  if (stream) {
    initializePeer();
  }
});


socket.on("disconnect", () => {
  roomJoined = false;
  showMessage("Connexion au serveur interrompue.", "#ff718d");
});

socket.on("room-joined", data => {
  roomJoined = true;

  showMessage(`Bienvenue ${data.username} ! Vous avez rejoint ${data.room}.`);
  sideMessage.textContent = "Vous êtes dans cette salle de réunion.";

  announcePeer();

  currentRole = data.role || "participant";
});

// Participants déjà présents
socket.on("existing-users", users => {
  console.log("Participants déjà présents :", users);

  users.forEach(user => {
    if (user.peerId && socket.id.localeCompare(user.id) > 0) {
      callParticipant(user.peerId);
    }
  });
});


async function replaceVideoTrackForAllPeers(newTrack) {
  const operations = [];

  for (const call of calls.values()) {
    const pc = call.peerConnection;
    if (!pc) continue;

    const sender = pc.getSenders().find(
      sender => sender.track?.kind === "video"
    );

    if (sender) {
      operations.push(sender.replaceTrack(newTrack));
    }
  }

  const results = await Promise.allSettled(operations);

  results.forEach(result => {
    if (result.status === "rejected") {
      console.error("Erreur remplacement vidéo :", result.reason);
    }
  });
}


// Un nouveau participant a annoncé son identifiant PeerJS
socket.on("peer-user-ready", user => {
  console.log("Nouvel identifiant PeerJS :", user);

  if (socket.id.localeCompare(user.id) > 0) {
    callParticipant(user.peerId);
  }
});
// Un participant quitte la salle
socket.on("peer-user-left", user => {
  const participant = document.querySelector(
    `#participantList li[data-socket-id="${user.id}"]`
  );

  const remotePeerId = participant?.dataset.peerId;

  if (remotePeerId) {
    removeCall(remotePeerId);
  }
});

// Erreurs de salle
socket.on("room-error", error => {
  showMessage(error, "#ff718d");
});


// Recevoir les messages de la discussion publique
socket.on("chat-message", data => {
  if (!chatMessages) return;

  // Supprimer le message d'attente
  const emptyMessage = chatMessages.querySelector(".chat-empty");
  emptyMessage?.remove();

  const messageElement = document.createElement("div");
  messageElement.className = "chat-message";

  if (data.id === socket.id) {
    messageElement.classList.add("own-message");
  }

  const header = document.createElement("div");
  header.className = "chat-message-header";

  const sender = document.createElement("strong");
  sender.textContent = data.username;

  const time = document.createElement("small");
  time.textContent = new Date(data.timestamp).toLocaleTimeString(
    "fr-FR",
    { hour: "2-digit", minute: "2-digit" }
  );

  const content = document.createElement("p");
  content.textContent = data.message;

  header.append(sender, time);
  messageElement.append(header, content);
  chatMessages.appendChild(messageElement);

  // Afficher automatiquement le dernier message
  chatMessages.scrollTop = chatMessages.scrollHeight;
});


// Recevoir les notifications de main levée

function updateHandIndicator(socketId, raised) {
  const participant = participantList.querySelector(
    `li[data-socket-id="${socketId}"]`
  );

  const indicator = participant?.querySelector(".hand-indicator");

  if (indicator) {
    indicator.hidden = !raised;
  }
}


socket.on("hand-status", data => {
  // Actualiser l'icône dans la liste des participants
  updateHandIndicator(data.id, data.raised);

  // Notification uniquement pour les autres participants
  if (data.id !== socket.id) {
    if (data.raised) {
      showMessage(`✋ ${data.username} souhaite prendre la parole.`, "#5965f2");
    } else {
      showMessage(`${data.username} a baissé la main.`);
    }
  }
});



// Actualiser la liste des participants
socket.on("room-users", users => {
  participantCount.textContent = users.length;
  sideCount.textContent = users.length;

// Actualiser la liste des destinataires privés
if (privateRecipient) {
  const previousRecipient = selectedPrivateRecipientId;

  privateRecipient.replaceChildren();

  const defaultOption = document.createElement("option");
  defaultOption.value = "";
  defaultOption.textContent = "Sélectionner un participant...";
  privateRecipient.appendChild(defaultOption);

  users.forEach(user => {
    if (user.id === socket.id) return;

    const option = document.createElement("option");
    option.value = user.id;
    option.textContent = user.username;

    privateRecipient.appendChild(option);
  });

  // Conserver le destinataire s'il est toujours présent
  const recipientStillPresent = users.some(
    user => user.id === previousRecipient && user.id !== socket.id
  );

  if (recipientStillPresent) {
    privateRecipient.value = previousRecipient;
  } else {
    privateRecipient.value = "";
    selectedPrivateRecipientId = "";
  }
}

  participantList.replaceChildren();

  const currentPeerIds = new Set();

  users.forEach(user => {
    const item = document.createElement("li");
    item.dataset.socketId = user.id;

    if (user.peerId) {
      item.dataset.peerId = user.peerId;

      if (user.id !== socket.id) {
        currentPeerIds.add(user.peerId);
      }
    }

    const avatar = document.createElement("span");
    avatar.className = "mini-avatar";
    avatar.textContent = user.username.charAt(0).toUpperCase();

    const details = document.createElement("span");
    details.className = "participant-details";

    
const nameLine = document.createElement("span");
nameLine.textContent = user.id === socket.id
  ? `${user.username} (Vous)`
  : user.username;

// Icône de main levée
const handIndicator = document.createElement("span");
handIndicator.className = "hand-indicator";
handIndicator.textContent = " ✋";
handIndicator.hidden = !user.handRaised;

nameLine.appendChild(handIndicator);


   // Afficher le rôle du participant
const roleBadge = document.createElement("span");
roleBadge.className = "role-badge";

if (user.role === "moderator") {
  roleBadge.textContent = "👑 Modérateur";
  roleBadge.classList.add("moderator-badge");

} else if (user.role === "presenter") {
  roleBadge.textContent = "🎤 Présentateur";
  roleBadge.classList.add("presenter-badge");

} else {
  roleBadge.textContent = "Participant";
  roleBadge.classList.add("participant-badge");
}

const status = document.createElement("small");
status.textContent = "Connecté";

details.append(nameLine, roleBadge, status);
item.append(avatar, details);
participantList.appendChild(item);

// Boutons de gestion visibles uniquement par le modérateur
if (currentRole === "moderator" && user.id !== socket.id) {
  const roleButton = document.createElement("button");

  roleButton.className = "presenter-action-btn";

  if (user.role === "presenter") {
    roleButton.textContent = "Retirer le droit";

    roleButton.addEventListener("click", () => {
      socket.emit("revoke-presenter", user.id);
    });

  } else {
    roleButton.textContent = "Donner le droit";

    roleButton.addEventListener("click", () => {
      socket.emit("grant-presenter", user.id);
    });
  }

  item.appendChild(roleButton);
}
    if (user.id !== socket.id && user.peerId) {
      const stream = remoteStreams.get(user.peerId);

      if (stream) {
        displayRemoteVideo(user.peerId, stream, user.username);
      }
    }
  });

  // Nettoyer les appels des participants qui ont quitté
  for (const remotePeerId of calls.keys()) {
    if (!currentPeerIds.has(remotePeerId)) {
      removeCall(remotePeerId);
    }
  }
});

// Bouton caméra
cameraBtn.addEventListener("click", async () => {
  if (!localStream && !(await ensureLocalStream())) return;

  cameraEnabled = !cameraEnabled;
  refreshMediaDisplay();

  showMessage(cameraEnabled ? "Caméra activée." : "Caméra désactivée.");
});


function getPeerStream() {
  if (!localStream) return null;

  const audioTracks = localStream.getAudioTracks();

  // Priorité à l'écran partagé, sinon caméra
  const videoTrack = screenStream?.getVideoTracks()[0]
    || localStream.getVideoTracks()[0];

  return new MediaStream([
    ...audioTracks,
    ...(videoTrack ? [videoTrack] : [])
  ]);
}


// Bouton microphone
micBtn.addEventListener("click", async () => {
  if (!localStream && !(await ensureLocalStream())) return;

  micEnabled = !micEnabled;
  refreshMediaDisplay();

  showMessage(micEnabled ? "Microphone activé." : "Microphone coupé.");
});



// Lever ou baisser la main
handBtn?.addEventListener("click", () => {
  if (!socket.connected || !roomJoined) {
    showMessage("Vous n'êtes pas encore connecté à la réunion.", "#ff718d");
    return;
  }

  handRaised = !handRaised;

  socket.emit("hand-raise", handRaised);

  handBtn.classList.toggle("is-active", handRaised);
  handBtn.setAttribute("aria-pressed", String(handRaised));

  handLabel.textContent = handRaised ? "Baisser la main" : "Lever la main";

  handBtn.title = handRaised ? "Baisser la main" : "Lever la main";
});

// Arrêter le partage d'écran

async function stopScreenShare() {
  if (!screenStream) return;

  // Récupérer la piste de la caméra
  const cameraTrack = localStream?.getVideoTracks()[0];

  // Restaurer la caméra chez les autres participants
  if (cameraTrack) {
    await replaceVideoTrackForAllPeers(cameraTrack);
  }

  // Arrêter le partage d'écran
  screenStream.getTracks().forEach(track => track.stop());
  screenStream = null;

  // Nettoyer l'affichage local
  screenVideo.srcObject = null;
  screenSharePanel.hidden = true;

  shareBtn.classList.remove("is-active");
  document.getElementById("shareLabel").textContent = "Partager";

  showMessage("Partage d'écran arrêté. Retour à la caméra.");
}


// Partage d'écran : aperçu local pour cette étape


shareBtn.addEventListener("click", async () => {

  // Première vérification côté interface
  if (
    currentRole !== "moderator" &&
    currentRole !== "presenter"
  ) {
    showMessage(
      "Seul le modérateur ou un présentateur peut partager son écran.",
      "#ff718d"
    );
    return;
  }

  if (!navigator.mediaDevices?.getDisplayMedia) {
    showMessage("Le partage d'écran n'est pas disponible.", "#ff718d");
    return;
  }

  if (!localStream && !(await ensureLocalStream())) {
    showMessage("Active d'abord ta caméra ou ton microphone.", "#ff718d");
    return;
  }

  if (screenStream) {
    showMessage("Un partage d'écran est déjà en cours.");
    return;
  }

  try {
    // Demander d'abord l'écran au navigateur
    screenStream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: false
    });

    const screenTrack = screenStream.getVideoTracks()[0];

    // Demander l'autorisation réelle au serveur
    socket.emit("request-screen-share", async (response) => {

      if (!response?.authorized) {
        screenStream?.getTracks().forEach(track => track.stop());
        screenStream = null;

        showMessage(
          response?.message || "Partage d'écran refusé.",
          "#ff718d"
        );
        return;
      }

      // Vérifier que la piste est toujours active
      if (screenTrack.readyState !== "live") {
        screenStream = null;
        return;
      }

      // Envoyer l'écran aux autres participants
      await replaceVideoTrackForAllPeers(screenTrack);

      // Afficher l'aperçu local
      screenVideo.srcObject = screenStream;
      screenSharePanel.hidden = false;

      shareBtn.classList.add("is-active");
      document.getElementById("shareLabel").textContent = "Partage actif";

      showMessage("Votre écran est maintenant partagé.");

      // Détecter l'arrêt depuis le navigateur
      screenTrack.addEventListener("ended", () => {
        if (screenStream) {
          stopScreenShare();
        }
      }, { once: true });

    });

  } catch (error) {
    console.error("Erreur de partage :", error);

    screenStream?.getTracks().forEach(track => track.stop());
    screenStream = null;

    showMessage(
      "Partage d'écran annulé ou impossible.",
      "#ff718d"
    );
  }
});


// Quitter la réunion
leaveBtn.addEventListener("click", () => {
  if (screenStream) {
    screenStream.getTracks().forEach(track => track.stop());
  }

  if (localStream) {
    localStream.getTracks().forEach(track => track.stop());
  }

  for (const call of calls.values()) {
    call.close();
  }

  calls.clear();
  remoteStreams.clear();

  if (peer) peer.destroy();

  sessionStorage.removeItem("ciraUsername");
  sessionStorage.removeItem("ciraRoom");

  socket.disconnect();
  window.location.href = "/";
});

// Informations de réunion
moreBtn.addEventListener("click", () => {
  showMessage(`Code de réunion : ${room}`);
});

// Copier le code
copyRoomBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(room);
    showMessage("Code de réunion copié !");
  } catch {
    showMessage(`Code de réunion : ${room}`);
  }
});

// Nettoyage en quittant la page
window.addEventListener("beforeunload", () => {
  localStream?.getTracks().forEach(track => track.stop());
  screenStream?.getTracks().forEach(track => track.stop());

  if (peer) peer.destroy();
});


// Envoyer un message dans la discussion publique
chatForm?.addEventListener("submit", event => {
  event.preventDefault();

  const text = chatInput.value.trim();

  if (!text) return;

  if (!socket.connected || !roomJoined) {
    showMessage("Vous n'êtes pas connecté à la réunion.", "#ff718d");
    return;
  }

  socket.emit("chat-message", text);

  chatInput.value = "";
  chatInput.focus();
});


// ===============================
// GESTION DES SONDAGES
// ===============================

const pollForm = document.getElementById("pollForm");
const pollQuestion = document.getElementById("pollQuestion");
const pollOptions = document.getElementById("pollOptions");
const addPollOption = document.getElementById("addPollOption");

const pollCreateArea = document.getElementById("pollCreateArea");
const pollDisplayArea = document.getElementById("pollDisplayArea");
const displayPollQuestion = document.getElementById("displayPollQuestion");
const pollVoteOptions = document.getElementById("pollVoteOptions");
const pollResults = document.getElementById("pollResults");

let currentPoll = null;
let hasVoted = false;


// Ajouter une proposition au sondage
addPollOption.addEventListener("click", () => {
  const currentOptions = pollOptions.querySelectorAll(".poll-option");

  if (currentOptions.length >= 6) {
    showMessage("Maximum 6 propositions autorisées.", "#ff718d");
    return;
  }

  const newOption = document.createElement("input");

  newOption.type = "text";
  newOption.className = "poll-option";
  newOption.placeholder = `Proposition ${currentOptions.length + 1}`;
  newOption.maxLength = 100;
  newOption.required = true;

  pollOptions.appendChild(newOption);
});

// Créer et envoyer un sondage
pollForm.addEventListener("submit", (event) => {
  event.preventDefault();

  const question = pollQuestion.value.trim();

  const options = [...pollOptions.querySelectorAll(".poll-option")]
    .map(input => input.value.trim())
    .filter(option => option !== "");

  if (!question) {
    showMessage("Veuillez saisir une question.", "#ff718d");
    return;
  }

  if (options.length < 2) {
    showMessage("Il faut au moins deux propositions.", "#ff718d");
    return;
  }

  if (!socket.connected || !roomJoined) {
    showMessage("Vous n'êtes pas connecté à une réunion.", "#ff718d");
    return;
  }

  socket.emit("create-poll", {
    question,
    options
  });

  pollForm.reset();

  pollOptions.innerHTML = `
    <input type="text" class="poll-option"
           placeholder="Proposition 1" maxlength="100" required>

    <input type="text" class="poll-option"
           placeholder="Proposition 2" maxlength="100" required>
  `;
});


// Réception et affichage d'un nouveau sondage
socket.on("new-poll", (poll) => {
  currentPoll = poll;
  hasVoted = false;

  pollCreateArea.hidden = true;
  pollDisplayArea.hidden = false;

  displayPollQuestion.textContent = poll.question;
  pollVoteOptions.replaceChildren();

  poll.options.forEach((option, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "poll-vote-option";
    button.textContent = option;

    button.addEventListener("click", () => {
      if (hasVoted) {
        showMessage("Vous avez déjà voté.", "#ff718d");
        return;
      }

      socket.emit("vote-poll", {
        pollId: currentPoll.id,
        optionIndex: index
      });

      hasVoted = true;

      pollVoteOptions.querySelectorAll("button")
        .forEach(btn => btn.disabled = true);

      pollResults.textContent = "Vote envoyé !";
    });

    pollVoteOptions.appendChild(button);
  });

  pollResults.textContent = "Aucun vote pour le moment.";
  showMessage("Un nouveau sondage a été créé !");
});

// Réception des résultats du sondage
socket.on("poll-results", (data) => {
  if (!currentPoll || data.pollId !== currentPoll.id) return;

  const totalVotes = data.totalVotes;

  pollResults.textContent = `Nombre total de votes : ${totalVotes}`;

  data.votes.forEach((votes, index) => {
    const percentage = totalVotes > 0
      ? Math.round((votes / totalVotes) * 100)
      : 0;

    const option = pollVoteOptions.children[index];

    if (!option) return;

    let result = option.querySelector(".poll-result");

    if (!result) {
      result = document.createElement("div");
      result.className = "poll-result";
      option.appendChild(result);
    }

    result.textContent = `${votes} vote(s) — ${percentage}%`;
  });
});

// Gestion des erreurs de vote
socket.on("poll-error", (errorMessage) => {
  showMessage(errorMessage, "#ff718d");
});


socket.on("presenter-updated", async (data) => {
  if (data.id === socket.id) {
    currentRole = data.role;

    // Si le droit est retiré pendant un partage,
    // arrêter automatiquement le partage
   if (
  currentRole === "participant" &&
  screenStream
) {
  await stopScreenShare();
}
  }

  showMessage(
    `${data.username} : rôle mis à jour (${data.role}).`
  );
});
socket.on("moderator-changed", (data) => {
  if (data.id === socket.id) {
    currentRole = "moderator";
    showMessage("Tu es maintenant le modérateur de cette réunion !");
  }
});

socket.on("presenter-error", (message) => {
  showMessage(message, "#ff718d");
});
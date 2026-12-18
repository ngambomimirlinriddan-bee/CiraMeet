
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const { ExpressPeerServer } = require("peer");
const path = require("path");

const app = express();
const server = http.createServer(app);
// Stockage temporaire des sondages par salle
const activePolls = new Map();
// Stockage temporaire des notes par salle
const roomNotes = new Map();
// Stockage du modérateur de chaque salle
const roomModerators = new Map();

const io = new Server(server, {
  cors: {
    origin: true,
    methods: ["GET", "POST"]
  },
  pingInterval: 25000,
  pingTimeout: 60000
});

const PORT = process.env.PORT || 3000;

// Fichiers de l'interface
app.use(express.static(path.join(__dirname, "public")));

// Serveur de signalisation PeerJS
const peerServer = ExpressPeerServer(server, {
  debug: true
});

app.use("/peerjs", peerServer);

// Mise à jour de la liste des participants
function updateRoomUsers(room) {
  const socketIds = io.sockets.adapter.rooms.get(room);

  const users = [];

  if (socketIds) {
    for (const socketId of socketIds) {
      const participant = io.sockets.sockets.get(socketId);

      if (participant && participant.data.username) {
        users.push({
          id: socketId,
          username: participant.data.username,
          peerId: participant.data.peerId || null,
          handRaised: Boolean(participant.data.handRaised),
         role: participant.data.role || "participant"
          });
      }
    }
  }

  io.to(room).emit("room-users", users);

  return users;
}

// Stockage des sondages actifs par salle


// Connexion des utilisateurs
io.on("connection", (socket) => {
  console.log("Utilisateur connecté :", socket.id);

  // Rejoindre une salle
  socket.on("join-room", async (data) => {
    try {
      const username = String(data?.username || "").trim();
      const room = String(data?.room || "").trim();

      if (
        !username ||
        !room ||
        username.length > 30 ||
        room.length > 40
      ) {
        socket.emit("room-error", "Nom ou code de réunion invalide.");
        return;
      }

      // Quitter l'ancienne salle si nécessaire
const previousRoom = socket.data.room;

if (previousRoom) {
  socket.to(previousRoom).emit("peer-user-left", {
    id: socket.id
  });

  await socket.leave(previousRoom);
  socket.data.room = null;

  promoteNextModerator(previousRoom, socket.id);
  updateRoomUsers(previousRoom);

}


        // Vérifier que la salle possède un modérateur valide
              promoteNextModerator(room);

          // Récupérer les participants déjà présents
      
          const existingUsers = [
        ...(io.sockets.adapter.rooms.get(room) || [])
      ]
        .map((id) => {
          const participant = io.sockets.sockets.get(id);

          if (!participant || !participant.data.username) {
            return null;
          }

          return {
              id,
              username: participant.data.username,
              peerId: participant.data.peerId || null,
               handRaised: Boolean(participant.data.handRaised),
                role: participant.data.role || "participant"
                };
        })
        .filter(Boolean);

      // Enregistrer les informations
     socket.data.username = username;
     socket.data.room = room;
     socket.data.handRaised = false;
     socket.data.peerId = null;

      // Déterminer le rôle du participant
      if (!roomModerators.has(room)) {
      socket.data.role = "moderator";
      roomModerators.set(room, socket.id);
      } else {
         socket.data.role = "participant";
    }

await socket.join(room);

      // Envoyer les notes déjà existantes au participant
      const savedNotes = roomNotes.get(room) || "";
        socket.emit("notes-content", savedNotes);

      console.log(`${username} a rejoint la salle ${room}`);

      socket.emit("room-joined", {
       username,
      room,
      role: socket.data.role
      });

      socket.emit("existing-users", existingUsers);

      updateRoomUsers(room);

    } catch (error) {
      console.error("Erreur lors de l'entrée dans la salle :", error);
      socket.emit("room-error", "Impossible de rejoindre la salle.");
    }
  });

  // Enregistrement de l'identifiant PeerJS
  socket.on("peer-ready", (peerId) => {
    if (
      !socket.data.room ||
      typeof peerId !== "string" ||
      !peerId.trim() ||
      peerId.length > 200
    ) {
      return;
    }

    socket.data.peerId = peerId.trim();

    socket.to(socket.data.room).emit("peer-user-ready", {
      id: socket.id,
      username: socket.data.username,
      peerId: socket.data.peerId
    });

    updateRoomUsers(socket.data.room);
  });

  // Discussion publique
  socket.on("chat-message", (message) => {
    const room = socket.data.room;

    if (!room || typeof message !== "string") return;

    const cleanMessage = message.trim();

    if (!cleanMessage || cleanMessage.length > 500) return;

    io.to(room).emit("chat-message", {
      id: socket.id,
      username: socket.data.username,
      message: cleanMessage,
      timestamp: new Date().toISOString()
    });
  });

    // Discussion privée entre deux participants
  socket.on("private-message", (data) => {
    const room = socket.data.room;

    if (!room || !data) return;

    const targetId = String(data.targetId || "").trim();
    const message = String(data.message || "").trim();

    // Vérifier le contenu du message
    if (!targetId || !message || message.length > 500) {
      socket.emit("private-message-error", "Message invalide.");
      return;
    }

    // Retrouver le destinataire
    const target = io.sockets.sockets.get(targetId);

    // Vérifier que le destinataire appartient à la même réunion
    if (!target || target.data.room !== room) {
      socket.emit(
        "private-message-error",
        "Ce participant n'est plus disponible dans la réunion."
      );
      return;
    }

    // Construire le message avec les informations vérifiées par le serveur
    const privateMessage = {
      senderId: socket.id,
      senderName: socket.data.username,
      receiverId: target.id,
      receiverName: target.data.username,
      message,
      timestamp: new Date().toISOString()
    };

    // Envoyer uniquement à l'expéditeur et au destinataire
    socket.emit("private-message", privateMessage);
    target.emit("private-message", privateMessage);

    console.log(
      `Message privé : ${socket.data.username} → ${target.data.username}`
    );
  });

  // Gestion de la main levée
  socket.on("hand-raise", (raised) => {
    const room = socket.data.room;

    if (!room || typeof raised !== "boolean") return;

    socket.data.handRaised = raised;

    io.to(room).emit("hand-status", {
      id: socket.id,
      username: socket.data.username,
      raised
    });

    updateRoomUsers(room);
  });

    // Donner le droit de présenter
  socket.on("grant-presenter", (targetSocketId) => {
    const room = socket.data.room;

    // Seul le modérateur peut attribuer ce droit
    if (!room || socket.data.role !== "moderator") {
      socket.emit("presenter-error", "Seul le modérateur peut attribuer ce droit.");
      return;
    }

    const target = io.sockets.sockets.get(targetSocketId);

    // Vérifier que le participant appartient à la même salle
    if (!target || target.data.room !== room) {
      socket.emit("presenter-error", "Participant introuvable.");
      return;
    }

    if (target.data.role === "moderator") return;

    target.data.role = "presenter";

    io.to(room).emit("presenter-updated", {
      id: targetSocketId,
      username: target.data.username,
      role: "presenter"
    });

    updateRoomUsers(room);

    console.log(`${target.data.username} est maintenant présentateur dans ${room}`);
  });

  // Retirer le droit de présenter
  socket.on("revoke-presenter", (targetSocketId) => {
    const room = socket.data.room;

    if (!room || socket.data.role !== "moderator") {
      socket.emit("presenter-error", "Seul le modérateur peut retirer ce droit.");
      return;
    }

    const target = io.sockets.sockets.get(targetSocketId);

    if (
      !target ||
      target.data.room !== room ||
      target.data.role !== "presenter"
    ) {
      socket.emit("presenter-error", "Ce participant n'est pas présentateur.");
      return;
    }

    target.data.role = "participant";

    io.to(room).emit("presenter-updated", {
      id: targetSocketId,
      username: target.data.username,
      role: "participant"
    });

    updateRoomUsers(room);

    console.log(`Droit de présentation retiré à ${target.data.username}`);
  });

  // Vérifier le droit de partage d'écran
// Vérifier le droit de partager l'écran
socket.on("request-screen-share", (callback) => {
  const room = socket.data.room;
  const role = socket.data.role;

  const authorized =
    room &&
    (role === "moderator" || role === "presenter");

  if (!authorized) {
    if (typeof callback === "function") {
      callback({
        authorized: false,
        message: "Tu n'es pas autorisé à partager ton écran."
      });
    }
    return;
  }

  if (typeof callback === "function") {
    callback({ authorized: true });
  }
});

  // Création d'un sondage
socket.on("create-poll", (data) => {
  const room = socket.data.room;

  if (!room || !data) return;

  const question = String(data.question || "").trim();

  const options = Array.isArray(data.options)
    ? data.options
        .filter(option => typeof option === "string")
        .map(option => option.trim())
        .filter(option => option.length > 0 && option.length <= 100)
    : [];

  if (!question || question.length > 200) return;
  if (options.length < 2 || options.length > 6) return;

  const poll = {
    id: `${Date.now()}-${socket.id}`,
    question,
    options,
    votes: options.map(() => 0),
    votedBy: new Set(),
    createdBy: socket.data.username
  };

  activePolls.set(room, poll);

  io.to(room).emit("new-poll", {
    id: poll.id,
    question: poll.question,
    options: poll.options,
    votes: poll.votes,
    createdBy: poll.createdBy
  });

  console.log("Nouveau sondage dans la salle :", room);
});


// Enregistrer un vote
socket.on("vote-poll", (data) => {
  const room = socket.data.room;

  if (!room || !data) return;

  const poll = activePolls.get(room);

  if (!poll || data.pollId !== poll.id) return;

  const optionIndex = Number(data.optionIndex);

  if (
    !Number.isInteger(optionIndex) ||
    optionIndex < 0 ||
    optionIndex >= poll.options.length
  ) {
    return;
  }

  // Empêcher les votes multiples
  if (poll.votedBy.has(socket.id)) {
    socket.emit("poll-error", "Vous avez déjà voté.");
    return;
  }

  poll.votedBy.add(socket.id);
  poll.votes[optionIndex]++;

  // Diffuser les résultats à toute la réunion
  io.to(room).emit("poll-results", {
    pollId: poll.id,
    votes: poll.votes,
    totalVotes: poll.votedBy.size
  });

  console.log(`${socket.data.username} a voté dans ${room}`);
});

// Synchronisation des notes partagées
socket.on("notes-update", (content) => {
  const room = socket.data.room;

  if (!room || typeof content !== "string") {
    return;
  }

  // Limiter le contenu à 10 000 caractères
  const notes = content.slice(0, 10000);

  // Enregistrer les notes de cette salle
  roomNotes.set(room, notes);

  // Envoyer les modifications aux autres participants
  socket.to(room).emit("notes-content", notes);
});

  
  
  // Gestion des déconnexions
  socket.on("disconnect", (reason) => {
    const room = socket.data.room;

    console.log(
      "Utilisateur déconnecté :",
      socket.id,
      "| Raison :",
      reason
    );

    if (room) {
      socket.to(room).emit("peer-user-left", {
        id: socket.id,
        peerId: socket.data.peerId || null
      });

      if (roomModerators.get(room) === socket.id) {
        promoteNextModerator(room, socket.id);
      }

      updateRoomUsers(room);
    }
  });
     }); // Fermeture de io.on("connection")

// Désigner un nouveau modérateur si nécessaire
function promoteNextModerator(room, departingSocketId = null) {
  const currentModeratorId = roomModerators.get(room);

  // Vérifier si le modérateur actuel est toujours présent
  if (currentModeratorId && currentModeratorId !== departingSocketId) {
    const currentModerator = io.sockets.sockets.get(currentModeratorId);

    if (currentModerator && currentModerator.data.room === room) {
      return;
    }
  }

  const socketIds = [
    ...(io.sockets.adapter.rooms.get(room) || [])
  ];

  const nextModeratorId = socketIds.find(id => {
    if (id === departingSocketId) return false;

    const participant = io.sockets.sockets.get(id);

    return participant &&
      participant.data.username &&
      participant.data.room === room;
  });

  if (!nextModeratorId) {
    roomModerators.delete(room);
    return;
  }

  const nextModerator = io.sockets.sockets.get(nextModeratorId);

  nextModerator.data.role = "moderator";
  roomModerators.set(room, nextModeratorId);

  io.to(room).emit("moderator-changed", {
    id: nextModeratorId,
    username: nextModerator.data.username
  });

  updateRoomUsers(room);
}

// Gestion des erreurs du serveur
server.on("error", (error) => {
  console.error("Erreur serveur :", error);
});

// Démarrage
server.listen(PORT, "0.0.0.0", () => {
  console.log(`CiraMeet est lancé sur http://localhost:${PORT}`);
});

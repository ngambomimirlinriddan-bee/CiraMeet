
const socket = io();

const message = document.getElementById("message");
const joinBtn = document.getElementById("joinBtn");
const usernameInput = document.getElementById("username");
const roomInput = document.getElementById("room");

socket.on("connect", () => {
  message.textContent = "Connecté au serveur CiraMeet.";
  message.style.color = "green";
});

socket.on("disconnect", () => {
  message.textContent = "Connexion au serveur interrompue.";
  message.style.color = "red";
});

joinBtn.addEventListener("click", () => {
  const username = usernameInput.value.trim();
  const room = roomInput.value.trim();

  if (!username || !room) {
    message.textContent = "Saisissez votre nom et le code de la réunion.";
    message.style.color = "red";
    return;
  }

  if (!socket.connected) {
    message.textContent = "Serveur indisponible. Réessayez.";
    message.style.color = "red";
    return;
  }

  sessionStorage.setItem("ciraUsername", username);
  sessionStorage.setItem("ciraRoom", room);

  window.location.href = "/meeting.html";
});

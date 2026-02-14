let threadId = null;

async function initThread() {
  try {
    const response = await fetch('/chat/threads', {
      method: 'POST',
    });
    const data = await response.json();
    threadId = data.threadId;
    console.log('Thread créé:', threadId);
    
    loadBookings();
  } catch (error) {
    console.error('Erreur création thread:', error);
  }
}

async function sendMessage() {
  const input = document.getElementById('userInput');
  const message = input.value.trim();
  
  if (!message || !threadId) return;
  
  input.value = '';
  addMessage(message, 'user');
  
  const loadingDiv = addMessage('En train de réfléchir...', 'assistant loading');
  
  try {
    const response = await fetch('/chat/message', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        threadId: threadId,
        content: message,
      }),
    });
    
    const data = await response.json();
    loadingDiv.remove();
    
    if (data.response) {
      addMessage(data.response, 'assistant');
      loadBookings();
    } else {
      addMessage('Désolé, une erreur est survenue.', 'assistant');
    }
  } catch (error) {
    loadingDiv.remove();
    addMessage('Erreur de connexion au serveur.', 'assistant');
    console.error('Erreur:', error);
  }
}

function addMessage(text, type) {
  const messagesDiv = document.getElementById('messages');
  const messageDiv = document.createElement('div');
  messageDiv.className = `message ${type}`;
  messageDiv.innerHTML = `<p>${text}</p>`;
  messagesDiv.appendChild(messageDiv);
  messagesDiv.scrollTop = messagesDiv.scrollHeight;
  return messageDiv;
}

function handleKeyPress(event) {
  if (event.key === 'Enter') {
    sendMessage();
  }
}

async function loadBookings() {
  const bookingsList = document.getElementById('bookingsList');
  
  try {
    const response = await fetch('/booking/list');
    const bookings = await response.json();
    
    if (bookings.length === 0) {
      bookingsList.innerHTML = '<p class="no-bookings">Aucun rendez-vous</p>';
      return;
    }
    
    bookingsList.innerHTML = bookings.map(booking => `
      <div class="booking-card">
        <div class="date">${formatDate(booking.date)}</div>
        <div class="time">${booking.time}</div>
        <div class="patient">👤 ${booking.patientName}</div>
        <div class="phone">📞 ${booking.patientPhone}</div>
      </div>
    `).join('');
    
  } catch (error) {
    console.error('Erreur chargement RDV:', error);
    bookingsList.innerHTML = '<p class="no-bookings">Erreur de chargement</p>';
  }
}

function formatDate(dateString) {
  const date = new Date(dateString);
  return date.toLocaleDateString('fr-FR', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
}

function toggleBookings() {
  const panel = document.getElementById('bookingsPanel');
  panel.classList.toggle('active');
}

window.onload = initThread;
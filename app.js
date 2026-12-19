const unavailablePlaces = new Set([3, 6]);
const reservations = [];

const emailTemplates = {
  validation: {
    subject: 'Réservation en cours de validation',
    body: (reservation) => `Bonjour,\n\nLa demande de réservation de ${formatPlaceLabel(
      reservation.spots
    )} a bien été enregistrée.\n\nElle est en attente de validation par un responsable.\n\nNom : ${
      reservation.nom
    }\nPrénom : ${reservation.prenom}\nE-mail : ${reservation.email}\n\nCeci est un e-mail simulé dans le mock Brocante UI.`,
  },
};

const successTemplate =
  'Votre réservation a bien été enregistrée et est en cours de validation par un responsable.';

const placeButtons = [...document.querySelectorAll('.spot[data-place]')];
const overlay = document.getElementById('overlay');
const overlayContent = document.getElementById('overlay-content');
const mapHint = document.getElementById('map-hint');
const reservationsList = document.getElementById('reservations-list');
const reservationsCount = document.getElementById('reservations-count');
const toast = document.getElementById('toast');

let draft = null;
let lastFocusedElement = null;
let toastTimer = null;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => {
    const entities = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#039;',
    };
    return entities[character];
  });
}

function formatPlaceNumbers(places) {
  return [...places]
    .sort((a, b) => a - b)
    .map((place) => `n° ${place}`)
    .join(', ');
}

function formatPlaceLabel(places) {
  const label = formatPlaceNumbers(places);
  return places.length > 1 ? `les emplacements ${label}` : `l’emplacement ${label}`;
}

function isPlaceReserved(place) {
  return reservations.some((reservation) => reservation.spots.includes(place));
}

function createDraft(place) {
  return {
    spots: [place],
    savedSpots: [],
    nom: '',
    prenom: '',
    email: '',
    pending: false,
  };
}

function showOverlay() {
  if (overlay.hidden) {
    lastFocusedElement = document.activeElement;
    overlay.hidden = false;
    document.body.classList.add('overlay-open');
  }

  const focusTarget = overlayContent.querySelector('input, button, select, textarea, a[href]');
  focusTarget?.focus();
}

function closeOverlay() {
  overlay.hidden = true;
  overlayContent.innerHTML = '';
  document.body.classList.remove('overlay-open');

  if (lastFocusedElement?.isConnected) {
    lastFocusedElement.focus();
  }
}

function showToast(message) {
  window.clearTimeout(toastTimer);
  toast.textContent = message;
  toast.hidden = false;
  toastTimer = window.setTimeout(() => {
    toast.hidden = true;
  }, 6000);
}

function renderMap() {
  placeButtons.forEach((button) => {
    const place = Number(button.dataset.place);
    const unavailable = unavailablePlaces.has(place);
    const reserved = isPlaceReserved(place);
    const pending = Boolean(draft?.pending && draft.savedSpots.includes(place));
    const selected = Boolean(draft?.spots.includes(place));
    const status = button.querySelector('.spot-status');

    button.classList.toggle('is-unavailable', unavailable);
    button.classList.toggle('is-reserved', reserved);
    button.classList.toggle('is-pending', pending);
    button.classList.toggle('is-selected', selected && !pending);
    button.disabled = unavailable || reserved;
    button.setAttribute('aria-pressed', String(selected));

    if (unavailable) {
      status.textContent = 'Indisponible';
    } else if (reserved) {
      status.textContent = 'En validation';
    } else if (pending) {
      status.textContent = 'En attente';
    } else if (selected) {
      status.textContent = 'Sélectionnée';
    } else {
      status.textContent = 'Disponible';
    }
  });

  if (draft?.pending) {
    mapHint.textContent = `La sélection ${formatPlaceNumbers(
      draft.savedSpots
    )} est en attente de confirmation. Cliquez sur une autre place pour l’ajouter ou sur une place en attente pour modifier la demande.`;
  } else if (draft) {
    mapHint.textContent = `Sélection en cours : ${formatPlaceNumbers(
      draft.spots
    )}. Finalisez le formulaire pour confirmer votre demande.`;
  } else {
    mapHint.textContent =
      'Cliquez sur un emplacement numéroté pour commencer votre réservation.';
  }
}

function renderReservations() {
  reservationsCount.textContent = String(reservations.length);

  if (reservations.length === 0) {
    reservationsList.innerHTML =
      '<p class="empty-state">Aucune réservation enregistrée pour le moment.</p>';
    return;
  }

  reservationsList.innerHTML = reservations
    .map(
      (reservation) => `
        <article class="reservation-item">
          <div>
            <strong>${escapeHtml(formatPlaceNumbers(reservation.spots))}</strong>
            <small>${escapeHtml(reservation.prenom)} ${escapeHtml(reservation.nom)} · ${escapeHtml(
              reservation.email
            )}</small>
          </div>
          <span class="status-badge">En validation</span>
        </article>`
    )
    .join('');
}

function renderForm() {
  overlayContent.innerHTML = `
    <p class="overlay-kicker">Nouvelle réservation</p>
    <h2 id="overlay-title">Réserver ${escapeHtml(formatPlaceLabel(draft.spots))}</h2>
    <p class="overlay-intro">
      Renseignez vos informations. Tous les champs sont obligatoires.
    </p>
    <div class="selected-places" aria-label="Emplacements sélectionnés">
      ${draft.spots
        .map((place) => `<span class="place-chip">Emplacement n° ${place}</span>`)
        .join('')}
    </div>
    <form id="reservation-form">
      <div class="form-grid">
        <label class="field">
          Nom
          <input
            type="text"
            name="nom"
            autocomplete="family-name"
            value="${escapeHtml(draft.nom)}"
            required
          />
        </label>
        <label class="field">
          Prénom
          <input
            type="text"
            name="prenom"
            autocomplete="given-name"
            value="${escapeHtml(draft.prenom)}"
            required
          />
        </label>
        <label class="field field-full">
          Adresse e-mail
          <input
            type="email"
            name="email"
            autocomplete="email"
            value="${escapeHtml(draft.email)}"
            placeholder="vous@exemple.fr"
            required
          />
          <small>Utilisée pour le suivi de votre demande de réservation.</small>
        </label>
      </div>
      <div class="overlay-actions">
        <button type="submit" class="button button-primary">Confirmer la réservation</button>
        <button type="button" class="button button-secondary" data-action="additional">
          Réserver une place supplémentaire
        </button>
        <button type="button" class="button button-ghost" data-action="cancel">Annuler</button>
      </div>
    </form>`;

  showOverlay();
}

function renderRecap() {
  overlayContent.innerHTML = `
    <p class="overlay-kicker">Dernière vérification</p>
    <h2 id="overlay-title">Confirmez votre réservation</h2>
    <p class="overlay-intro">
      Vérifiez les informations ci-dessous avant d’enregistrer votre demande.
    </p>
    <dl class="recap-list">
      <div>
        <dt>Emplacement(s)</dt>
        <dd>${escapeHtml(formatPlaceNumbers(draft.spots))}</dd>
      </div>
      <div>
        <dt>Nom</dt>
        <dd>${escapeHtml(draft.nom)}</dd>
      </div>
      <div>
        <dt>Prénom</dt>
        <dd>${escapeHtml(draft.prenom)}</dd>
      </div>
      <div>
        <dt>E-mail</dt>
        <dd>${escapeHtml(draft.email)}</dd>
      </div>
    </dl>
    <p class="template-note">
      Dans la version connectée, un e-mail avec le template « Réservation en cours de validation »
      sera envoyé à cette adresse. Ici, l’envoi est simulé.
    </p>
    <div class="overlay-actions">
      <button type="button" class="button button-primary" data-action="final-confirm">
        Confirmer définitivement
      </button>
      <button type="button" class="button button-secondary" data-action="back-to-form">
        Modifier
      </button>
      <button type="button" class="button button-ghost" data-action="cancel">Annuler</button>
    </div>`;

  showOverlay();
}

function renderSuccess(reservation, email) {
  overlayContent.innerHTML = `
    <p class="overlay-kicker">Demande envoyée</p>
    <h2 id="overlay-title">Réservation en cours de validation</h2>
    <div class="success-message" role="status">
      <strong>Merci ${escapeHtml(reservation.prenom)} !</strong>
      ${escapeHtml(successTemplate)}
    </div>
    <dl class="recap-list">
      <div>
        <dt>Emplacement(s)</dt>
        <dd>${escapeHtml(formatPlaceNumbers(reservation.spots))}</dd>
      </div>
      <div>
        <dt>Statut</dt>
        <dd>En attente de validation</dd>
      </div>
    </dl>
    <details class="email-preview">
      <summary>Aperçu de l’e-mail simulé</summary>
      <p><strong>À :</strong> ${escapeHtml(email.to)}</p>
      <p><strong>Objet :</strong> ${escapeHtml(email.subject)}</p>
      <p class="email-body">${escapeHtml(email.body).replace(/\n/g, '<br />')}</p>
    </details>
    <div class="overlay-actions">
      <button type="button" class="button button-primary" data-action="finish">
        Retour au plan
      </button>
    </div>`;

  showOverlay();
}

function updateDraftFromForm(form) {
  const data = new FormData(form);
  draft.nom = String(data.get('nom') || '').trim();
  draft.prenom = String(data.get('prenom') || '').trim();
  draft.email = String(data.get('email') || '').trim();
}

function handleSpotClick(button) {
  const place = Number(button.dataset.place);

  if (unavailablePlaces.has(place) || isPlaceReserved(place)) {
    return;
  }

  if (!draft) {
    draft = createDraft(place);
  } else if (!draft.spots.includes(place)) {
    draft.spots.push(place);
    draft.spots.sort((a, b) => a - b);
  }

  renderMap();
  renderForm();
}

function handleAdditionalPlace() {
  const form = document.getElementById('reservation-form');
  if (!form || !form.reportValidity()) {
    return;
  }

  updateDraftFromForm(form);
  draft.savedSpots = [...draft.spots];
  draft.pending = true;

  const selectedPlaces = formatPlaceNumbers(draft.savedSpots);
  closeOverlay();
  renderMap();
  showToast(
    `La sélection ${selectedPlaces} est enregistrée en attente de confirmation. Cliquez sur une autre place pour l’ajouter.`
  );
}

function handleFinalConfirmation() {
  const reservation = {
    id: `mock-${Date.now()}`,
    spots: [...draft.spots].sort((a, b) => a - b),
    nom: draft.nom,
    prenom: draft.prenom,
    email: draft.email,
    status: 'en_attente_validation',
    createdAt: new Date().toISOString(),
  };

  reservations.push(reservation);

  const email = {
    to: reservation.email,
    subject: emailTemplates.validation.subject,
    body: emailTemplates.validation.body(reservation),
  };
  console.info('[Mock] E-mail non envoyé :', email);

  draft = null;
  renderMap();
  renderReservations();
  renderSuccess(reservation, email);
  showToast('Réservation enregistrée en attente de validation.');
}

function cancelOverlay() {
  if (draft?.pending) {
    draft.spots = [...draft.savedSpots];
  } else if (draft) {
    draft = null;
  }

  closeOverlay();
  renderMap();
}

placeButtons.forEach((button) => {
  button.addEventListener('click', () => handleSpotClick(button));
});

overlayContent.addEventListener('submit', (event) => {
  if (event.target.id !== 'reservation-form') {
    return;
  }

  event.preventDefault();
  if (!event.target.reportValidity()) {
    return;
  }

  updateDraftFromForm(event.target);
  renderRecap();
});

overlay.addEventListener('click', (event) => {
  const action = event.target.closest?.('[data-action]')?.dataset.action;

  if (!action) {
    return;
  }

  if (action === 'cancel') {
    cancelOverlay();
  } else if (action === 'additional') {
    handleAdditionalPlace();
  } else if (action === 'final-confirm') {
    handleFinalConfirmation();
  } else if (action === 'back-to-form') {
    renderForm();
  } else if (action === 'finish') {
    closeOverlay();
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !overlay.hidden) {
    cancelOverlay();
  }
});

renderMap();
renderReservations();

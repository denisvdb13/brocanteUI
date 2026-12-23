const reservations = [];
const unavailablePlaceIds = new Set();
const placeById = new Map(brocanteMap.places.map((place) => [place.id, place]));
const mapElements = new Map();
const googlePolygons = new Map();
const googleMarkers = new Map();
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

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

const mapSvg = document.getElementById('brocante-map');
const googleMapElement = document.getElementById('google-map');
const mapStatus = document.getElementById('map-status');
const overlay = document.getElementById('overlay');
const overlayContent = document.getElementById('overlay-content');
const mapHint = document.getElementById('map-hint');
const reservationsList = document.getElementById('reservations-list');
const reservationsCount = document.getElementById('reservations-count');
const toast = document.getElementById('toast');

let draft = null;
let lastFocusedElement = null;
let toastTimer = null;
let googleMapInstance = null;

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

function comparePlaceIds(a, b) {
  return a.localeCompare(b, undefined, { numeric: true });
}

function formatPlaceList(places) {
  return [...places].sort(comparePlaceIds).join(', ');
}

function formatPlaceLabel(places) {
  const label = formatPlaceList(places);
  return places.length > 1 ? `les emplacements ${label}` : `l’emplacement ${label}`;
}

function isPlaceReserved(placeId) {
  return reservations.some((reservation) => reservation.spots.includes(placeId));
}

function createDraft(placeId) {
  return {
    spots: [placeId],
    savedSpots: [],
    nom: '',
    prenom: '',
    email: '',
    pending: false,
  };
}

function createSvgElement(tag, attributes = {}) {
  const element = document.createElementNS(SVG_NAMESPACE, tag);
  Object.entries(attributes).forEach(([name, value]) => {
    element.setAttribute(name, String(value));
  });
  return element;
}

function buildMap() {
  mapSvg.innerHTML = '';
  mapSvg.setAttribute('viewBox', `0 0 ${brocanteMap.width} ${brocanteMap.height}`);

  const title = createSvgElement('title');
  title.textContent = brocanteMap.name;
  mapSvg.appendChild(title);

  const description = createSvgElement('desc');
  description.textContent =
    'Plan interactif des emplacements. Chaque polygone représente un emplacement réservable.';
  mapSvg.appendChild(description);

  const alleyX = brocanteMap.width / 2;
  const alley = createSvgElement('line', {
    class: 'map-alley',
    x1: alleyX,
    y1: 50,
    x2: alleyX,
    y2: brocanteMap.height - 50,
  });
  mapSvg.appendChild(alley);

  const alleyLabel = createSvgElement('text', {
    class: 'map-alley-label',
    x: alleyX,
    y: brocanteMap.height / 2,
    transform: `rotate(-90 ${alleyX} ${brocanteMap.height / 2})`,
  });
  alleyLabel.textContent = 'Boulevard Martin';
  mapSvg.appendChild(alleyLabel);

  const zones = [...new Set(brocanteMap.places.map((place) => place.zone))];
  zones.forEach((zone) => {
    const zonePlaces = brocanteMap.places.filter((place) => place.zone === zone);
    const x =
      zonePlaces.reduce((total, place) => total + place.label[0], 0) / zonePlaces.length;
    const y = Math.max(24, Math.min(...zonePlaces.map((place) => place.label[1])) - 25);
    const label = createSvgElement('text', { class: 'zone-label', x, y });
    label.textContent = zone;
    mapSvg.appendChild(label);
  });

  const placesGroup = createSvgElement('g');
  brocanteMap.places.forEach((place) => {
    const group = createSvgElement('g', { class: 'place', 'data-place': place.id });
    const polygon = createSvgElement('polygon', {
      class: 'spot',
      points: place.points.map((point) => point.join(',')).join(' '),
      tabindex: '0',
      role: 'button',
      'aria-label': `Emplacement ${place.id}, ${place.description}`,
      'aria-pressed': 'false',
      'aria-disabled': 'false',
    });
    const polygonTitle = createSvgElement('title');
    polygonTitle.textContent = `${place.id} — ${place.description}`;
    polygon.appendChild(polygonTitle);
    polygon.addEventListener('click', () => handleSpotClick(place.id));
    polygon.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        handleSpotClick(place.id);
      }
    });

    const label = createSvgElement('text', {
      class: 'spot-label',
      x: place.label[0],
      y: place.label[1],
      'aria-hidden': 'true',
    });
    label.textContent = place.id;

    group.appendChild(polygon);
    group.appendChild(label);
    placesGroup.appendChild(group);
    mapElements.set(place.id, { group, polygon, label });
  });
  mapSvg.appendChild(placesGroup);
}

function getGoogleMapsApiKey() {
  return String(window.BROCANTE_CONFIG?.googleMapsApiKey || '').trim();
}

function showMapFallback(message) {
  googleMapElement.hidden = true;
  mapSvg.hidden = false;
  mapStatus.textContent = message;
  mapStatus.hidden = false;
}

function getGooglePlaceStyle(placeId) {
  const unavailable = unavailablePlaceIds.has(placeId);
  const reserved = isPlaceReserved(placeId);
  const pending = Boolean(draft?.pending && draft.savedSpots.includes(placeId));
  const selected = Boolean(draft?.spots.includes(placeId));

  if (unavailable) {
    return {
      fillColor: '#e7e9e6',
      strokeColor: '#d4d8d4',
      labelColor: '#7c8580',
      disabled: true,
    };
  }

  if (pending || selected || reserved) {
    return {
      fillColor: '#fff0df',
      strokeColor: '#c77b36',
      labelColor: '#85501f',
      disabled: reserved,
    };
  }

  return {
    fillColor: '#ffffff',
    strokeColor: '#1f6a4d',
    labelColor: '#15513a',
    disabled: false,
  };
}

function updateGoogleMapStyles() {
  if (!googleMapInstance) {
    return;
  }

  brocanteMap.places.forEach((place) => {
    const style = getGooglePlaceStyle(place.id);
    googlePolygons.get(place.id)?.setOptions({
      fillColor: style.fillColor,
      fillOpacity: 0.65,
      strokeColor: style.strokeColor,
      strokeOpacity: 1,
      strokeWeight: 2,
      clickable: !style.disabled,
    });
    googleMarkers.get(place.id)?.setOptions({
      visible: true,
      label: {
        text: place.id,
        color: style.labelColor,
        fontSize: '11px',
        fontWeight: '700',
      },
      icon: {
        path: window.google.maps.SymbolPath.CIRCLE,
        fillColor: style.fillColor,
        fillOpacity: 0.9,
        strokeColor: style.strokeColor,
        strokeWeight: 2,
        scale: 11,
      },
    });
  });
}

function createGoogleOverlay() {
  const bounds = new window.google.maps.LatLngBounds();

  brocanteMap.places.forEach((place) => {
    place.coordinates.forEach((coordinate) => bounds.extend(coordinate));

    const polygon = new window.google.maps.Polygon({
      paths: place.coordinates,
      strokeWeight: 2,
    });
    polygon.setMap(googleMapInstance);
    polygon.addListener('click', () => handleSpotClick(place.id));
    googlePolygons.set(place.id, polygon);

    const marker = new window.google.maps.Marker({
      position: place.center,
      map: googleMapInstance,
      clickable: false,
      visible: false,
      title: `${place.id} — ${place.description}`,
    });
    googleMarkers.set(place.id, marker);
  });

  googleMapInstance.fitBounds(bounds, 40);
  updateGoogleMapStyles();
}

function initializeGoogleMap() {
  if (googleMapInstance) {
    return;
  }

  const center = {
    lat:
      brocanteMap.places.reduce((total, place) => total + place.center.lat, 0) /
      brocanteMap.places.length,
    lng:
      brocanteMap.places.reduce((total, place) => total + place.center.lng, 0) /
      brocanteMap.places.length,
  };

  googleMapElement.hidden = false;
  mapSvg.hidden = true;
  mapStatus.hidden = true;

  googleMapInstance = new window.google.maps.Map(googleMapElement, {
    center,
    zoom: 17,
    mapTypeControl: false,
    streetViewControl: false,
    fullscreenControl: false,
  });
  createGoogleOverlay();
}

function loadGoogleMaps() {
  const apiKey = getGoogleMapsApiKey();

  if (!apiKey || apiKey === 'VOTRE_CLE_API_GOOGLE_MAPS') {
    showMapFallback(
      'Google Maps n’est pas configuré. Le plan SVG de secours est affiché. Ajoutez votre clé dans config.local.js pour activer la carte.'
    );
    return;
  }

  if (window.google?.maps) {
    initializeGoogleMap();
    return;
  }

  mapStatus.textContent = 'Chargement de Google Maps…';
  mapStatus.hidden = false;

  const callbackName = 'initBrocanteGoogleMap';
  window[callbackName] = () => {
    try {
      initializeGoogleMap();
    } catch (error) {
      console.error('Erreur d’initialisation de Google Maps', error);
      showMapFallback(
        'Google Maps ne peut pas être initialisé. Le plan SVG de secours est affiché.'
      );
    }
  };
  window.gm_authFailure = () => {
    showMapFallback(
      'La clé API Google Maps est invalide. Le plan SVG de secours est affiché.'
    );
  };

  const script = document.createElement('script');
  script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
    apiKey
  )}&callback=${callbackName}`;
  script.async = true;
  script.defer = true;
  script.onerror = () => {
    showMapFallback(
      'Impossible de charger Google Maps. Le plan SVG de secours est affiché.'
    );
  };
  document.head.appendChild(script);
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
  brocanteMap.places.forEach((place) => {
    const elements = mapElements.get(place.id);
    const unavailable = unavailablePlaceIds.has(place.id);
    const reserved = isPlaceReserved(place.id);
    const pending = Boolean(draft?.pending && draft.savedSpots.includes(place.id));
    const selected = Boolean(draft?.spots.includes(place.id));
    const disabled = unavailable || reserved;

    elements.group.classList.toggle('is-unavailable', unavailable);
    elements.group.classList.toggle('is-reserved', reserved);
    elements.group.classList.toggle('is-pending', pending);
    elements.group.classList.toggle('is-selected', selected && !pending && !reserved);
    elements.polygon.setAttribute('aria-pressed', String(selected));
    elements.polygon.setAttribute('aria-disabled', String(disabled));
    elements.polygon.setAttribute('tabindex', disabled ? '-1' : '0');
  });

  updateGoogleMapStyles();

  if (draft?.pending) {
    mapHint.textContent = `La sélection ${formatPlaceList(
      draft.savedSpots
    )} est en attente de confirmation. Cliquez sur une autre place pour l’ajouter ou sur une place en attente pour modifier la demande.`;
  } else if (draft) {
    mapHint.textContent = `Sélection en cours : ${formatPlaceList(
      draft.spots
    )}. Finalisez le formulaire pour confirmer votre demande.`;
  } else {
    mapHint.textContent =
      'Cliquez sur un emplacement du plan pour commencer votre réservation.';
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
            <strong>${escapeHtml(formatPlaceList(reservation.spots))}</strong>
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
        .map((place) => `<span class="place-chip">Emplacement ${escapeHtml(place)}</span>`)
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
        <dd>${escapeHtml(formatPlaceList(draft.spots))}</dd>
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
        <dd>${escapeHtml(formatPlaceList(reservation.spots))}</dd>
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

function handleSpotClick(placeId) {
  if (!placeById.has(placeId) || unavailablePlaceIds.has(placeId) || isPlaceReserved(placeId)) {
    return;
  }

  if (!draft) {
    draft = createDraft(placeId);
  } else if (!draft.spots.includes(placeId)) {
    draft.spots.push(placeId);
    draft.spots.sort(comparePlaceIds);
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

  const selectedPlaces = formatPlaceList(draft.savedSpots);
  closeOverlay();
  renderMap();
  showToast(
    `La sélection ${selectedPlaces} est enregistrée en attente de confirmation. Cliquez sur une autre place pour l’ajouter.`
  );
}

function handleFinalConfirmation() {
  if (!draft) {
    return;
  }

  const reservation = {
    id: `mock-${Date.now()}`,
    spots: [...draft.spots].sort(comparePlaceIds),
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

buildMap();
renderMap();
renderReservations();
loadGoogleMaps();

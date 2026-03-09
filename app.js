const STORAGE_KEY = "jga_progress_v1";

let map, userMarker, nextMarker, routeLine;
let stationsData = null;

function loadProgress() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return { index: 0 };
  try {
    return JSON.parse(raw);
  } catch {
    return { index: 0 };
  }
}

function saveProgress(p) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
}

function normalizeCode(s) {
  return (s || "").trim().toUpperCase();
}

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (v) => (v * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function fmtDistance(m) {
  if (m == null) return "—";
  if (m < 1000) return `${Math.round(m)} m`;
  return `${(m / 1000).toFixed(2)} km`;
}

function setStatus(text) {
  document.getElementById("status").textContent = text;
}

function setFeedback(text, ok) {
  const el = document.getElementById("feedback");
  el.textContent = text;
  el.className = "feedback " + (ok ? "ok" : "bad");
}

function updateUI(progress, userLatLng = null) {
  const idx = progress.index;
  const total = stationsData.stations.length;

  document.getElementById("progress").textContent = `${Math.min(idx + 1, total)} / ${total}`;

  if (idx >= total) {
    document.getElementById("stationBox").textContent = "🎉 Fertig! Alle Stationen gelöst.";
    document.getElementById("riddle").textContent = "—";
    document.getElementById("distance").textContent = "—";
    if (nextMarker) nextMarker.remove();
    if (routeLine) routeLine.remove();
    return;
  }

  const st = stationsData.stations[idx];
  document.getElementById("stationBox").textContent = st.title;
  document.getElementById("riddle").textContent = st.riddle || "—";

  const nextLatLng = [st.lat, st.lon];

  if (!nextMarker) {
    nextMarker = L.marker(nextLatLng).addTo(map).bindPopup("Nächste Station");
  } else {
    nextMarker.setLatLng(nextLatLng);
  }

  if (userLatLng) {
    const pts = [userLatLng, nextLatLng];

    if (!routeLine) {
      routeLine = L.polyline(pts).addTo(map);
    } else {
      routeLine.setLatLngs(pts);
    }

    const d = haversineMeters(userLatLng[0], userLatLng[1], st.lat, st.lon);
    document.getElementById("distance").textContent = fmtDistance(d);
  } else {
    document.getElementById("distance").textContent = "—";
  }
}

function tryUnlock() {
  const progress = loadProgress();
  const idx = progress.index;
  const total = stationsData.stations.length;

  if (idx >= total) {
    setFeedback("Schon fertig 🎉", true);
    return;
  }

  const entered = normalizeCode(document.getElementById("codeInput").value);
  const expected = normalizeCode(stationsData.stations[idx].code);

  if (!entered) {
    setFeedback("Bitte einen Code eingeben.", false);
    return;
  }

  if (entered === expected) {
    progress.index = idx + 1;
    saveProgress(progress);
    document.getElementById("codeInput").value = "";
    setFeedback("✅ Richtig! Nächste Station freigeschaltet.", true);
    updateUI(progress);
  } else {
    setFeedback("❌ Falscher Code.", false);
  }
}

async function init() {
  setStatus("Lade Stationen...");

  const res = await fetch("stations.json", { cache: "no-store" });
  stationsData = await res.json();

  const start = stationsData.start || { lat: 49.00618, lon: 7.38455 };

  map = L.map("map").setView([start.lat, start.lon], 14);

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "&copy; OpenStreetMap"
  }).addTo(map);

  L.marker([start.lat, start.lon]).addTo(map).bindPopup("Start");

  const progress = loadProgress();
  updateUI(progress);

  document.getElementById("codeBtn").addEventListener("click", tryUnlock);
  document.getElementById("codeInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") tryUnlock();
  });

  document.getElementById("resetBtn").addEventListener("click", () => {
    localStorage.removeItem(STORAGE_KEY);
    setFeedback("Fortschritt zurückgesetzt.", true);
    updateUI({ index: 0 });
  });

  if (!navigator.geolocation) {
    setStatus("GPS nicht verfügbar.");
    return;
  }

  setStatus("GPS aktiv...");

  navigator.geolocation.watchPosition(
    (pos) => {
      const lat = pos.coords.latitude;
      const lon = pos.coords.longitude;
      const ll = [lat, lon];

      if (!userMarker) {
        userMarker = L.circleMarker(ll).addTo(map).bindPopup("Ihr seid hier");
      } else {
        userMarker.setLatLng(ll);
      }

      updateUI(loadProgress(), ll);
      setStatus(`GPS ok (±${Math.round(pos.coords.accuracy)} m)`);
    },
    (err) => {
      setStatus("GPS Fehler: " + err.message);
    },
    {
      enableHighAccuracy: true,
      maximumAge: 5000,
      timeout: 15000
    }
  );
}

init().catch((e) => {
  console.error(e);
  setStatus("Fehler beim Laden.");
});
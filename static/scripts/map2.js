// ==============================
// MAP INIT
// ==============================
const map = new maplibregl.Map({
    container: "map",
    style: "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json",
    center: [-118.25, 34.05],
    zoom: 10
});

// ==============================
// STATE
// ==============================
const vehicles = {};
const tripUpdates = {};

let selectedTripId = null;

const stationNames = new Map();

// ==============================
// ROUTE COLORS
//
// ==============================
const routeColors = {
    801: "#0072BC",
    802: "#EB131B",
    803: "#58A738",
    804: "#FDB913",
    805: "#A05DA5",
    807: "#E56DB1",
    unknown: "#888888"
};
// ==============================
// ROUTE LETTERS
// ==============================

const routeLetters = {
    801: "A",
    802: "B",
    803: "C",
    804: "E",
    805: "D",
    807: "K",
    unknown: "?"
};
// ==============================
// HELPERS
// ==============================
function formatTripTime(timestamp) {
    if (!timestamp) return "—";

    const date = new Date(Number(timestamp) * 1000);

    if (isNaN(date.getTime())) return "—";

    return date.toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit"
    });
}

function getStopName(stopId) {
    return stationNames.get(String(stopId)) || `Stop ${stopId}`;
}

function getTripIdFromVehicle(data) {
    return data.vehicle?.trip?.tripId || data.trip?.tripId || null;
}

// ==============================
// INDEX STATIONS
// ==============================
function indexStations(geojson) {
    stationNames.clear();

    for (const feature of geojson.features || []) {
        const p = feature.properties || {};

        const name = p.Station || p.station_name || p.stop_name || p.name;

        const ids = [p.StopNumber, p.stop_id, p.stopId, p.stop_code, p.id];

        if (!name) continue;

        ids.forEach((id) => {
            if (id !== undefined && id !== null) {
                stationNames.set(String(id), name);
            }
        });
    }
}

// ==============================
// TRIP SIDEBAR
// ==============================
function setTripSidebarOpen(open) {
    const sidebar = document.getElementById("trip-sidebar");

    if (!sidebar) return;

    sidebar.classList.toggle("active", open);
    sidebar.setAttribute("aria-hidden", String(!open));

    if (open) map.resize();
}

function openTripUpdates(tripId) {
    if (!tripId) return;

    selectedTripId = String(tripId);

    setTripSidebarOpen(true);

    renderTripUpdates(selectedTripId);
}

window.openTripUpdates = openTripUpdates;

// ==============================
// RECEIVE TRIP UPDATES
// ==============================
function receiveTripUpdate(message) {
    const update = message.tripUpdate || message;

    if (!update.trip?.tripId) return;

    const tripId = String(update.trip.tripId);

    tripUpdates[tripId] = update;
    tripUpdates[tripId].route_code = message.route_code || "";

    if (selectedTripId === tripId) {
        renderTripUpdates(tripId);
    }
}

// ==============================
// RENDER TRIP UPDATES
// ==============================
function renderTripUpdates(tripId) {
    const content = document.getElementById("trip-content");
    const status = document.getElementById("trip-status");

    if (!content || !status) return;

    const update = tripUpdates[tripId];

    if (!update) {
        status.textContent = "Waiting for live update";

        content.innerHTML = `
            <div class="trip-empty">
                Waiting for trip updates...
            </div>
        `;

        return;
    }

    const trip = update.trip || {};
    const stops = update.stopTimeUpdate || [];

    const route = trip.routeId || update.route_code || "Unknown";

    const color = routeColors[route] || routeColors.unknown;

    const vehicleId = update.vehicle?.id || "—";

    status.textContent = "Live trip information";

    let html = `
        <div class="trip-summary"
             style="--trip-route-color: ${color}">

            <div class="trip-route-heading">
                <span class="trip-route-swatch"></span>
                <strong>Route ${route}</strong>
            </div>

            <p>Train: ${vehicleId}</p>
            <p>Trip ID: ${trip.tripId || tripId}</p>
            <p>Start: ${trip.startTime || "—"}</p>
            <p>Date: ${trip.startDate || "—"}</p>
            <p>Direction: ${trip.directionId ?? "—"}</p>
            <p>Schedule: ${trip.scheduleRelationship || "—"}</p>

        </div>

        <div class="trip-stops-heading">
            Stops
            <span>${stops.length}</span>
        </div>
    `;

    stops.forEach((stop, index) => {
        const event = stop.arrival || stop.departure || {};

        const eventType = stop.arrival ? "Arrival" : stop.departure ? "Departure" : "Time";

        const delay = event.delay;

        const delayText = delay === undefined ? "" : ` · ${delay > 0 ? "+" : ""}${Math.round(delay / 60)} min`;

        html += `
            <div class="trip-stop ${index === 0 ? "first" : ""}">

                <div class="trip-stop-marker"></div>

                <div class="trip-stop-info">

                    <strong>
                        ${getStopName(stop.stopId)}
                    </strong>

                    <span>
                        Stop ${stop.stopId}
                        · Sequence ${stop.stopSequence}
                    </span>

                    <span class="trip-stop-time">
                        ${eventType}: ${formatTripTime(event.time)}${delayText}
                    </span>

                    <span>
                        ${stop.scheduleRelationship || "SCHEDULED"}
                    </span>

                </div>
            </div>
        `;
    });

    if (stops.length === 0) {
        html += `
            <div class="trip-empty">
                No stop-time updates available.
            </div>
        `;
    }

    content.innerHTML = html;
}

// ==============================
// LOAD MAP
// ==============================
map.on("load", async () => {
    map.addSource("trains", {
        type: "geojson",
        data: {
            type: "FeatureCollection",
            features: []
        }
    });

    map.addSource("stations", {
        type: "geojson",
        data: "/static/data/LACMTA_Rail/stations.geojson"
    });

    map.addSource("routes", {
        type: "geojson",
        data: "/static/data/LACMTA_Rail/routes.geojson"
    });

    // Load station names
    try {
        const response = await fetch("/static/data/LACMTA_Rail/stations.geojson");

        if (!response.ok) {
            throw new Error("Could not load stations");
        }

        indexStations(await response.json());

        if (selectedTripId) {
            renderTripUpdates(selectedTripId);
        }
    } catch (error) {
        console.error("Station loading error:", error);
    }

    // ROUTES
    map.addLayer({
        id: "routes-layer",
        type: "line",
        source: "routes",
        paint: {
            "line-color": "#444",
            "line-width": 4,
            "line-opacity": 0.7
        }
    });

    // STATIONS
    map.addLayer({
        id: "station-dots",
        type: "circle",
        source: "stations",
        paint: {
            "circle-radius": 4,
            "circle-color": "#fff",
            "circle-stroke-width": 2,
            "circle-stroke-color": "#333"
        }
    });

    // TRAINS
    map.addLayer({
        id: "train-dots",
        type: "circle",
        source: "trains",
        paint: {
            "circle-radius": 7,
            "circle-color": ["get", "color"],
            "circle-stroke-width": 2,
            "circle-stroke-color": "#fff"
        }
    });

    // ==============================
    // TRAIN POPUP
    // ==============================
    map.on("click", "train-dots", (event) => {
        const feature = event.features[0];

        const coords = feature.geometry.coordinates.slice();

        let vehicleData = {};

        try {
            vehicleData = JSON.parse(feature.properties.data);
        } catch (error) {
            console.error("Vehicle parse error:", error);
        }

        const tripId = getTripIdFromVehicle(vehicleData);

        const route = vehicleData.route_code || "Unknown";

        const trainId = vehicleData.vehicle?.vehicle?.id || vehicleData.vehicle?.id || vehicleData.id || "—";

        new maplibregl.Popup({ offset: 10 })
            .setLngLat(coords)
            .setHTML(
                `
                <div class="popup">

                    <div class="popup-title">
                        Train ${trainId}
                    </div>

                    <div class="popup-route">

                        <span class="mdi mdi-subway"></span>

                        <img class="routeicon"
                             src="/static/icons/routeicons/${route}.svg">

                        <span class="route-text">
                            ${route}
                        </span>

                    </div>

                    <div class="popup-row">
                        <span>Status</span>
                        <strong>
                            ${vehicleData.vehicle?.currentStatus || "N/A"}
                        </strong>
                    </div>

                    <div class="popup-row">
                        <span>ID</span>
                        <strong>${trainId}</strong>
                    </div>

                    ${
                        tripId
                            ? `
                        <button class="popup-button"
                                onclick="openTripUpdates('${tripId}')">
                            View Trip Updates →
                        </button>
                    `
                            : ""
                    }

                </div>
            `
            )
            .addTo(map);

        if (tripId) {
            openTripUpdates(tripId);
        }
    });

    // ==============================
    // STATION POPUP
    // ==============================
    map.on("click", "station-dots", function (e) {
        const feature = e.features[0];
        const properties = feature.properties;

        const stopId =
            properties.StopNumber || properties.stop_id || properties.stopId || properties.stop_code || properties.id;

        const stationName =
            properties.Station ||
            properties.station_name ||
            properties.stop_name ||
            properties.name ||
            `Station ${stopId}`;

        if (!stopId) {
            console.error("Station does not have a stop ID", properties);
            return;
        }

        openStationDepartures(stopId, stationName);
    });

    // CURSOR
    ["train-dots", "station-dots"].forEach((layer) => {
        map.on("mouseenter", layer, () => {
            map.getCanvas().style.cursor = "pointer";
        });

        map.on("mouseleave", layer, () => {
            map.getCanvas().style.cursor = "";
        });
    });
});

// ==============================
// WEBSOCKETS
// ==============================
const ws = new WebSocket("wss://api.metro.net/ws/LACMTA_Rail/vehicle_positions");

const tu = new WebSocket("wss://api.metro.net/ws/LACMTA_Rail/trip_updates");

// ==============================
// TRIP UPDATES WEBSOCKET
// ==============================
tu.onmessage = (event) => {
    try {
        const data = JSON.parse(event.data);

        receiveTripUpdate(data);
    } catch (error) {
        console.error("Trip Updates WebSocket Error:", error);
    }
};

tu.onopen = () => console.log("Trip Updates WebSocket connected");

tu.onclose = () => console.log("Trip Updates WebSocket closed");

// ==============================
// VEHICLE POSITIONS WEBSOCKET
// ==============================
ws.onmessage = (event) => {
    try {
        const data = JSON.parse(event.data);

        const vehicle = data.vehicle;

        if (!vehicle || !vehicle.position) return;

        const id = vehicle.vehicle?.id || data.id;

        if (!id) return;

        const lat = Number(vehicle.position.latitude);
        const lng = Number(vehicle.position.longitude);

        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

        const route = data.route_code || "unknown";

        vehicles[id] = {
            coordinates: [lng, lat],
            color: routeColors[route] || routeColors.unknown,
            data: JSON.stringify(data)
        };

        const features = Object.values(vehicles).map((v) => ({
            type: "Feature",

            geometry: {
                type: "Point",
                coordinates: v.coordinates
            },

            properties: {
                color: v.color,
                data: v.data
            }
        }));

        map.getSource("trains")?.setData({
            type: "FeatureCollection",
            features
        });
    } catch (error) {
        console.error("Vehicle WebSocket Error:", error);
    }
};

ws.onopen = () => console.log("Vehicle WebSocket connected");

ws.onclose = () => console.log("Vehicle WebSocket closed");
// Route letters (reuse your existing routeColors and routeLetters)

async function getDepartures(stopId) {
    const tableBody = document.getElementById("departures-body");

    tableBody.innerHTML = `
        <tr><td colspan="4">Loading departures...</td></tr>
    `;

    const url = `https://api.goswift.ly/real-time/lametro-rail/predictions?stop=${encodeURIComponent(stopId)}`;

    try {
        const response = await fetch(url, {
            headers: {
                Authorization: "a083dc68622b251fd4fa2a63e055c3c9"
            }
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const data = await response.json();
        const results = data?.data?.predictionsData;

        tableBody.innerHTML = "";

        if (!results || results.length === 0) {
            tableBody.innerHTML = `
                <tr><td colspan="4">No departures available</td></tr>
            `;
            return;
        }

        let departures = [];

        for (const route of results) {
            for (const dest of route.destinations || []) {
                for (const pred of dest.predictions || []) {
                    departures.push({
                        routeId: route.routeId,
                        headsign: dest.headsign,
                        min: Number(pred.min),
                        vehicleId: pred.vehicleId
                    });
                }
            }
        }

        departures.sort((a, b) => a.min - b.min);

        departures.forEach((dep) => {
            const row = document.createElement("tr");

            const color = routeColors[dep.routeId] || routeColors.unknown;
            const letter = routeLetters[dep.routeId] || "?";

            row.innerHTML = `
                <td>
                    <div class="departure-route-icon"
                         style="background-color:${color}">
                        ${letter}
                    </div>
                </td>
                <td>${dep.headsign}</td>
                <td>${dep.min} min</td>
                <td>${dep.vehicleId || "—"}</td>
            `;

            tableBody.appendChild(row);
        });
    } catch (error) {
        console.error("Error loading departures:", error);

        tableBody.innerHTML = `
            <tr><td colspan="4">Unable to load departures.</td></tr>
        `;
    }
}
// Open the sidebar for a selected station
function openStationDepartures(stopId, stationName) {
    selectedTripId = null;

    const sidebar = document.getElementById("trip-sidebar");
    const title = sidebar.querySelector(".trip-sidebar-header h3");
    const status = document.getElementById("trip-status");
    const content = document.getElementById("trip-content");

    title.textContent = stationName;
    status.textContent = `Station ID: ${stopId}`;

    content.innerHTML = `
        <div class="departures-container">
            <h4>Upcoming Departures</h4>

            <table class="departures-table">
                <thead>
                    <tr>
                        <th>Line</th>
                        <th>Destination</th>
                        <th>Arrival</th>
                        <th>Vehicle</th>
                    </tr>
                </thead>
                <tbody id="departures-body">
                    <tr>
                        <td colspan="4">Loading departures...</td>
                    </tr>
                </tbody>
            </table>
        </div>
    `;

    setTripSidebarOpen(true);

    getDepartures(stopId);
}
// ==============================
// CLOSE SIDEBAR
// ==============================
document.getElementById("close-trip-sidebar")?.addEventListener("click", () => {
    setTripSidebarOpen(false);

    selectedTripId = null;
});

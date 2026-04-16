// ==============================
// MAP INIT
// ==============================
const map = new maplibregl.Map({
    container: "map",
    style: "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json",
    center: [-118.25, 34.05],
    zoom: 10
});

// Store vehicles
const vehicles = {};

// Route colors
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
// LOAD MAP
// ==============================
map.on("load", () => {
    map.addSource("trains", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] }
    });

    map.addSource("stations", {
        type: "geojson",
        data: "/static/data/LACMTA_Rail/stations.geojson"
    });

    map.addSource("routes", {
        type: "geojson",
        data: "/static/data/LACMTA_Rail/routes.geojson"
    });

    // Routes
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

    // Stations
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

    // Trains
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
    // TRAIN POPUP (GRID)
    // ==============================
    map.on("click", "train-dots", (e) => {
        const feature = e.features[0];
        const coords = feature.geometry.coordinates.slice();

        let vehicleData = {};
        try {
            vehicleData = JSON.parse(feature.properties.data);
        } catch (err) {
            console.error("Parse error:", err);
        }

        new maplibregl.Popup({ offset: 10 })
            .setLngLat(coords)
            .setHTML(
                `
                <div class="popup">

                    <div class="popup-title">
                        Train ${vehicleData.vehicle?.vehicle?.id || "—"}
                    </div>

                    <!-- GRID ROW -->
                    <div class="popup-route">
                        <span class="mdi mdi-subway"></span>

                        <img class="routeicon"
                             src="/static/icons/routeicons/${vehicleData.route_code}.svg" />

                        <span class="route-text">
                            ${vehicleData.route_code || "Unknown"}
                        </span>
                    </div>

                    <div class="popup-row">
                        <span>Status</span>
                        <strong>${vehicleData.vehicle?.currentStatus || "N/A"}</strong>
                    </div>

                    <div class="popup-row">
                        <span>ID</span>
                        <strong>${vehicleData.vehicle?.vehicle?.id || vehicleData.id || "—"}</strong>
                    </div>

                    <a class="popup-button" href="/trips/${vehicleData.vehicle?.trip?.tripId}">
                        View Trip →
                    </a>

                </div>
            `
            )
            .addTo(map);
    });

    // ==============================
    // STATION POPUP (UNCHANGED)
    // ==============================
    map.on("click", "station-dots", (e) => {
        const feature = e.features[0];
        const coords = feature.geometry.coordinates.slice();
        const props = feature.properties;

        new maplibregl.Popup()
            .setLngLat(coords)
            .setHTML(
                `
                <div class="popup">
                    <b>${props.Station}</b><br>
                    Stop ID: ${props.StopNumber}<br><br>
                    <a href="/station/${props.StopNumber}" class="popup-link">
                        View Departures →
                    </a>
                </div>
            `
            )
            .addTo(map);
    });

    // Cursor UX
    ["train-dots", "station-dots"].forEach((layer) => {
        map.on("mouseenter", layer, () => (map.getCanvas().style.cursor = "pointer"));
        map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
    });
});

// ==============================
// WEBSOCKET
// ==============================
const ws = new WebSocket("wss://api.metro.net/ws/LACMTA_Rail/vehicle_positions");

ws.onmessage = (event) => {
    try {
        const data = JSON.parse(event.data);
        const vehicle = data.vehicle;
        if (!vehicle || !vehicle.position) return;

        const id = vehicle.vehicle?.id || data.id;
        const lat = vehicle.position.latitude;
        const lng = vehicle.position.longitude;
        const route = data.route_code || "unknown";

        vehicles[id] = {
            coordinates: [lng, lat],
            color: routeColors[route] || routeColors.unknown,
            data: JSON.stringify(data)
        };

        const features = Object.values(vehicles).map((v) => ({
            type: "Feature",
            geometry: { type: "Point", coordinates: v.coordinates },
            properties: { color: v.color, data: v.data }
        }));

        map.getSource("trains")?.setData({
            type: "FeatureCollection",
            features
        });
    } catch (err) {
        console.error("WebSocket error:", err);
    }
};

ws.onclose = () => console.log("WebSocket closed");


const routeColors = {
    801: "#0072BC",
    802: "#EB131B",
    803: "#58A738",
    804: "#FDB913",
    805: "#A05DA5",
    807: "#E56DB1",
    unknown: "#AAAAAA"
};

const routeLetters = {
    801: "A",
    802: "B",
    803: "C",
    804: "E",
    805: "D",
    807: "K",
    unknown: "?"
};

// ---------- Fetch departures ----------

async function getDepartures() {
    const stopId = window.STOP_ID;

    const url = `https://api.goswift.ly/real-time/lametro-rail/predictions?stop=${stopId}`;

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
        const results = data?.data?.predictionsData || [];

        renderDepartures(results);

    } catch (error) {
        console.error("Error loading departures:", error);
    }
}

// ---------- Render departures ----------

function renderDepartures(results) {
    const container = document.getElementById("departures-container");

    if (!container) return;

    container.innerHTML = "";

    // Group departures by destination
    const destinations = {};

    results.forEach(route => {
        const routeId = route.routeId;

        (route.destinations || []).forEach(dest => {
            const headsign = dest.headsign || "Unknown destination";

            if (!destinations[headsign]) {
                destinations[headsign] = [];
            }

            (dest.predictions || []).forEach(pred => {
                destinations[headsign].push({
                    routeId,
                    route: route.routeShortName,
                    headsign,
                    min: pred.min,
                    vehicleId: pred.vehicleId
                });
            });
        });
    });

    const destinationNames = Object.keys(destinations);

    if (destinationNames.length === 0) {
        container.innerHTML = "<p>No departures available.</p>";
        return;
    }

    // Create one table per destination
    destinationNames.forEach((headsign, index) => {
        const departures = destinations[headsign];

        // Sort by arrival time
        departures.sort((a, b) => {
            return Number(a.min) - Number(b.min);
        });

        const section = document.createElement("section");
        section.className = "destination-section";

        section.innerHTML = `
            <h3>${headsign}</h3>

            <table class="departures-table">
                <thead>
                    <tr>
                        <th>Line</th>
                        <th>Destination</th>
                        <th>Arrival</th>
                        <th>Vehicle</th>
                    </tr>
                </thead>
                <tbody>
                    ${departures.map(dep => {
                        const color = routeColors[dep.routeId] || routeColors.unknown;
                        const letter = routeLetters[dep.routeId] || "?";

                        return `
                            <tr>
                                <td>
                                    <span class="route-badge"
                                        style="background:${color}">
                                        ${letter}
                                    </span>
                                </td>
                                <td>${dep.headsign}</td>
                                <td>${dep.min} min</td>
                                <td>${dep.vehicleId || "—"}</td>
                            </tr>
                        `;
                    }).join("")}
                </tbody>
            </table>
        `;

        container.appendChild(section);
    });
}

window.addEventListener("load", getDepartures);

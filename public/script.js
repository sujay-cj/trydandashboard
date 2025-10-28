// --- LOCAL DATA SIMULATOR ---
// Set this to false to connect to the live Pi data
const USE_LOCAL_DATA = false;

// --- Chart & Map Configuration ---
const MAX_DATA_POINTS = 50;
Chart.defaults.color = 'var(--text-color)';
Chart.defaults.borderColor = '#666';

function createChart(ctx, label) {
    return new Chart(ctx, {
        type: 'line',
        data: { labels: [], datasets: [{ label: label, data: [], borderColor: '#00bfff', borderWidth: 2, fill: false, tension: 0.4, pointRadius: 0 }] },
        options: {
            responsive: true, maintainAspectRatio: false,
            scales: {
                y: { beginAtZero: true, ticks: { color: '#a0a0a0' } },
                x: { ticks: { color: '#a0a0a0' } }
            },
            plugins: { legend: { display: false } },
            animation: { duration: 0 }
        }
    });
}

function addData(chart, label, data) {
    chart.data.labels.push(label);
    chart.data.datasets.forEach(dataset => dataset.data.push(data));
    if (chart.data.labels.length > MAX_DATA_POINTS) {
        chart.data.labels.shift();
        chart.data.datasets.forEach(dataset => dataset.data.shift());
    }
    chart.update();
}

// UI update logic (Handles only the data we receive)
function updateUI(data) {
    const now = data.timestamp ? new Date(data.timestamp).toLocaleTimeString() : new Date().toLocaleTimeString().split(" ")[0];

    // --- NEW SCRIPT DATA ---
    // The new script sends 'speed', 'lat', and 'lon'

    // Update Speed chart
    if (data.speed !== undefined) {
        addData(speedChart, now, data.speed);
    }

    // Update map
    if (data.lat !== undefined && data.lon !== undefined) {
        const newLatLng = [data.lat, data.lon];
        if(data.lat !== 0) {
            kartMarker.setLatLng(newLatLng);
            map.panTo(newLatLng, { animate: true, duration: 0.5 });
        }
    }

    // --- OLD SCRIPT DATA (Not Sent) ---
    // We can't update RPM, Gear, or Brake because
    // the new Pi script doesn't send this data.
    // We no longer try to access data.rpm, data.gear, or data.brake.
}

// --- Initial UI Setup (creating all charts) ---
// We create the charts, but rpmChart will remain empty.
const rpmChart = createChart(document.getElementById('rpmChart').getContext('2d'), 'RPM');
const speedChart = createChart(document.getElementById('speedChart').getContext('2d'), 'Speed');

const map = L.map('map', { zoomControl: false }).setView([12.9716, 77.5946], 17);
L.tileLayer('https://tiles.stadiamaps.com/tiles/alidade_smooth_dark/{z}/{x}/{y}{r}.png', {
    attribution: '&copy; Stadia Maps &copy; OpenMapTiles &copy; OpenStreetMap'
}).addTo(map);
let kartMarker = L.marker([12.9716, 77.5946]).addTo(map);

setTimeout(() => { map.invalidateSize(); }, 100);

// --- Simulator / Live Data Switch ---
if (USE_LOCAL_DATA) {
    // --- Local Data Generation Mode ---
    // This simulator is still the OLD one. It will make all panels work.
    console.warn("Using local dummy data. Set USE_LOCAL_DATA to false for live data.");
    const path = [
        [12.9716, 77.5946], [12.9710, 77.5948], [12.9705, 77.5940],
        [12.9712, 77.5935], [12.9720, 77.5933], [12.9725, 77.5942],
        [12.9720, 77.5950], [12.9716, 77.5946]
    ];
    let pathIndex = 0;
    let step = 0;
    const stepsBetweenPoints = 10;
    L.polyline(path, { color: '#555', weight: 3 }).addTo(map);

    setInterval(() => {
        const startPoint = path[pathIndex];
        const endPoint = path[(pathIndex + 1) % path.length];
        const progress = step / stepsBetweenPoints;
        const lat = startPoint[0] + (endPoint[0] - startPoint[0]) * progress;
        const lon = startPoint[1] + (endPoint[1] - startPoint[1]) * progress;

        const dummyTelemetry = {
            timestamp: Date.now() / 1000,
            // The simulator still creates 'gps' object, so we must handle it in updateUI
            gps: { lat: lat, lon: lon }, 
            speed: randomInRange(45, 55, 1),
            rpm: randomInRange(5000, 6500, 0),
            brake: Math.random() < 0.05 ? randomInRange(0.5, 1.0, 2) : 0.0,
            gear: randomInRange(3, 5, 0)
        };
        // The *old* updateUI function expects 'gps.lat', not 'lat'
        // Let's create a *separate* update function for the simulator
        updateUISimulator(dummyTelemetry);

        step++;
        if (step > stepsBetweenPoints) {
            step = 0;
            pathIndex = (pathIndex + 1) % path.length;
        }
    }, 100);

    function randomInRange(min, max, decimals = 2) {
        const value = Math.random() * (max - min) + min;
        return Number(value.toFixed(decimals));
    }
    
    // Create a separate update function just for the simulator
    function updateUISimulator(data) {
        const now = data.timestamp ? new Date(data.timestamp * 1000).toLocaleTimeString().split(" ")[0] : new Date().toLocaleTimeString().split(" ")[0];
        addData(rpmChart, now, data.rpm);
        addData(speedChart, now, data.speed);
        document.getElementById('gear-indicator').innerText = data.gear;
        const brakeButton = document.getElementById('brake-button');
        const isBraking = data.brake > 0.1;
        brakeButton.innerText = isBraking ? 'ON' : 'OFF';
        brakeButton.classList.toggle('on', isBraking);
        if (data.gps && data.gps.lat !== undefined) {
            const newLatLng = [data.gps.lat, data.gps.lon];
            if(data.gps.lat !== 0) {
                kartMarker.setLatLng(newLatLng);
                map.panTo(newLatLng, { animate: true, duration: 0.5 });
            }
        }
    }

} else {
    // --- HiveMQ Connection Mode ---
    console.log("Connecting to Live HiveMQ Feed (GPS-Only Script)...");
    
    // Credentials for the "NEW Pi" script (HighPrecisionGPS.py)
    const BROKER_URL = "21a4a9e427ff47069d4c396c8ae105fd.s1.eu.hivemq.cloud";
    const BROKER_PORT = 8884; // WSS port for 8883
    const USERNAME = "teamtrydan";
    const PASSWORD = "Trydan25";
    // Topic for the "NEW Pi" script
    const TOPIC_TELEMETRY = "kart/gps/teamXkart01/telemetry";

    const client = mqtt.connect(`wss://${BROKER_URL}:${BROKER_PORT}/mqtt`, { 
        username: USERNAME, 
        password: PASSWORD 
    });

    client.on('connect', () => {
        console.log('Connected to HiveMQ Broker!');
        client.subscribe(TOPIC_TELEMETRY, (err) => {
            if (!err) {
                console.log(`Subscribed to topic: ${TOPIC_TELEMETRY}`);
            } else {
                console.error(`Failed to subscribe: ${err}`);
            }
        });
    });

    client.on('error', (err) => {
        console.error(`MQTT Connection Error: ${err}`);
    });

    client.on('message', (topic, message) => {
        if (topic === TOPIC_TELEMETRY) {
            const data = JSON.parse(message.toString());
            // Pass the new data object to the main UI function
            updateUI(data);
        }
    });
}


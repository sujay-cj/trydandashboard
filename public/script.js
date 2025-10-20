// public/script.js
const MAX_DATA_POINTS = 30;
Chart.defaults.color = 'var(--text-color)';
Chart.defaults.borderColor = '#666';

function createChart(ctx, label) {
    return new Chart(ctx, {
        type: 'line',
        data: { labels: [], datasets: [{ label: label, data: [], borderColor: 'var(--primary-color)', borderWidth: 2, fill: false, tension: 0.4, pointRadius: 0 }] },
        options: {
            responsive: true, maintainAspectRatio: false,
            scales: {
                y: {
                    beginAtZero: true,
                    ticks: { color: '#a0a0a0' } // FINAL FIX: Use the actual hex color
                },
                x: {
                    ticks: { color: '#a0a0a0' } // FINAL FIX: Use the actual hex color
                }
            },
            plugins: { legend: { display: false } },
            animation: { duration: 250 }
        }
    });
}

// ... The rest of the file is exactly the same ...
// (No need to copy the whole thing if you're just changing the color)

function addData(chart, label, data) {
    chart.data.labels.push(label);
    chart.data.datasets.forEach(dataset => dataset.data.push(data));
    if (chart.data.labels.length > MAX_DATA_POINTS) {
        chart.data.labels.shift();
        chart.data.datasets.forEach(dataset => dataset.data.shift());
    }
    chart.update();
}

const rpmChart = createChart(document.getElementById('rpmChart').getContext('2d'), 'RPM');
const speedChart = createChart(document.getElementById('speedChart').getContext('2d'), 'Speed');
const tempChart = createChart(document.getElementById('tempChart').getContext('2d'), 'Engine Temp');

const map = L.map('map', { zoomControl: false }).setView([12.97194, 77.59376], 17);
L.tileLayer('https://tiles.stadiamaps.com/tiles/alidade_smooth_dark/{z}/{x}/{y}{r}.png', {
    attribution: '&copy; <a href="https://www.stadiamaps.com/" target="_blank">Stadia Maps</a> &copy; <a href="https://openmaptiles.org/" target="_blank">OpenMapTiles</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
}).addTo(map);
let kartMarker = L.marker([12.97194, 77.59376]).addTo(map);

setTimeout(() => { map.invalidateSize(); }, 100);

const KART_ID = "trydan-kart-01";
const TOPIC_TELEMETRY = `kart/${KART_ID}/telemetry`;

const client = mqtt.connect('wss://YOUR_CLUSTER_URL:8884/mqtt', { 
    username: 'YOUR_USERNAME', 
    password: 'YOUR_PASSWORD' 
});

client.on('connect', () => {
    console.log('Connected to HiveMQ Broker!');
    client.subscribe(TOPIC_TELEMETRY, (err) => {
        if (!err) console.log(`Subscribed to topic: ${TOPIC_TELEMETRY}`);
    });
});

client.on('message', (topic, message) => {
    if (topic === TOPIC_TELEMETRY) {
        const data = JSON.parse(message.toString());
        const now = new Date().toLocaleTimeString().split(" ")[0];

        addData(rpmChart, now, data.rpm);
        addData(speedChart, now, data.speed);
        addData(tempChart, now, data.engine_temp);

        document.getElementById('gear-indicator').innerText = data.gear;
        const brakeButton = document.getElementById('brake-button');
        brakeButton.innerText = data.brakes ? 'ON' : 'OFF';
        brakeButton.classList.toggle('on', data.brakes);

        const newLatLng = [data.location.lat, data.location.lon];
        if(data.location.lat !== 0) {
            kartMarker.setLatLng(newLatLng);
            map.panTo(newLatLng, { animate: true, duration: 0.5 });
        }
    }
});
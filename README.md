# 🌦️ Weather Monitoring System

> **Real-Time Live Global Meteorological Telemetry Platform**  
> Live satellite & ground station data for any location on Earth — with Apache Spark MLlib ML simulation engine.

![Weather Monitoring System](https://img.shields.io/badge/Status-Live-brightgreen)
![Node.js](https://img.shields.io/badge/Node.js-v24-green)
![Scala](https://img.shields.io/badge/Scala-2.11.8-red)
![Apache Spark](https://img.shields.io/badge/Apache%20Spark-2.0%20MLlib-orange)
![License](https://img.shields.io/badge/License-MIT-blue)

---

## 📌 Project Overview

The **Weather Monitoring System** is a full-stack web application that combines:
- **Academic ML Layer** — Apache Spark 2.0 MLlib Random Forest + Markov Chain weather simulation (Scala)
- **Live Data Layer** — Real-time satellite & ground station data via Open-Meteo Global API

It monitors **11 predefined global stations** and allows searching **any city on Earth** with live telemetry streaming.

---

## 🚀 Live Demo

```
http://localhost:3000
```

> Run the server locally (see [Getting Started](#getting-started))

---

## ✨ Features

| Feature | Description |
|--------|-------------|
| 🔍 **Global City Search** | Search any city worldwide with autocomplete geocoding |
| 📡 **Live Satellite Data** | Real-time weather via Open-Meteo API (WMO standard) |
| 🌍 **11 Global Stations** | Bangalore, London, New York, Tokyo, Sydney, Paris, Beijing, New Delhi, Darwin, Durban, San Francisco |
| ⚡ **SSE Telemetry Stream** | Server-Sent Events live pipeline at 1.5s intervals |
| 📍 **GPS Location** | Fetch weather for your exact current location |
| 🎲 **Random Location** | Discover weather anywhere on Earth with one click |
| 🌡️ **Thermometer Viz** | Color-coded temperature bar (-15°C to +40°C) |
| 🔄 **Dual Units** | Celsius (°C) and Fahrenheit (°F) simultaneously |
| 💨 **4 Live Metrics** | Feels Like, Pressure (hPa), Humidity (%), Wind Speed (km/h) |
| 🔌 **Offline Fallback** | Physics-based simulation engine when API is unavailable |

---

## 🛠️ Technology Stack

### Web Layer
| Technology | Purpose |
|-----------|---------|
| **Node.js** | HTTP Server (Port 3000), SSE, REST API |
| **HTML5 / CSS3 / JS (ES2022)** | Frontend Dashboard |
| **Server-Sent Events (SSE)** | Real-time telemetry streaming |
| **Open-Meteo API** | Live weather data (free, no API key needed) |
| **Open-Meteo Geocoding API** | City search & coordinates |
| **Browser Geolocation API** | GPS-based location |

### ML / Simulation Layer (Original Scala Project)
| Technology | Purpose |
|-----------|---------|
| **Scala 2.11.8** | ML model implementation |
| **Apache Spark 2.0 MLlib** | Random Forest Classifier & Regressor |
| **sbt 0.12** | Scala Build Tool |
| **probability-monad** | Markov Chain weather state modeling |
| **LIBSVM format** | Training data (453 records × 4 sensors) |

---

## 📁 Project Structure

```
weather-simulator-master/
│
├── server.js                        # Node.js HTTP server + all API endpoints
├── package.json                     # Node.js dependencies
├── .gitignore
├── README.md                        ← You are here
│
├── public/
│   └── index.html                   # Full dashboard SPA (HTML + CSS + JS)
│
└── weather-simulator-master/        # Original Scala/Spark project
    ├── build.sbt
    ├── sbt-launch-0.12.jar
    ├── src/
    │   ├── main/
    │   │   ├── resources/
    │   │   │   └── trainingData/
    │   │   │       ├── Condition.txt    # 453 LIBSVM records
    │   │   │       ├── Temperature.txt  # 453 LIBSVM records
    │   │   │       ├── Pressure.txt     # 453 LIBSVM records
    │   │   │       └── Humidity.txt     # 453 LIBSVM records
    │   │   └── scala/com/mak/weather/
    │   │       ├── domain/              # Condition, Locations, Position, Sensor
    │   │       ├── model/               # TrainingDataStatsModel
    │   │       ├── prediction/          # Predictor, TrainingDataGenerator
    │   │       └── station/             # Simulator (main), Measurement, LocalTime
    │   └── test/
    │       └── scala/                   # Unit tests + Markov Chain demos
    └── project/
        └── plugins.sbt
```

---

## ⚙️ Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) v18+ installed
- Internet connection (for live weather API)

### 1. Clone the Repository
```bash
git clone https://github.com/sohan090306/bdtminiproject.git
cd bdtminiproject
```

### 2. Install Dependencies
```bash
npm install
```

### 3. Start the Server
```bash
node server.js
```

### 4. Open in Browser
```
http://localhost:3000
```

---

## 📡 API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/` | Main dashboard |
| `GET` | `/api/predict?lat=&lon=&elev=` | Live weather for coordinates |
| `GET` | `/api/search?q=cityname` | Geocode city search |
| `GET` | `/api/random-location` | Random city weather |
| `GET` | `/api/scenarios` | 10-station live snapshot |
| `GET` | `/api/stations-summary` | All 11 stations summary |
| `GET` | `/api/telemetry-stream` | SSE live telemetry stream |

---

## 📊 Data Pipeline Output Format

Each weather observation is emitted in this standard pipeline string format:

```
Location|Lat,Lon,Elev|ISO8601_Timestamp|Condition|+Temperature|Pressure|Humidity
```

### Real Examples:
```
Bangalore|12.97,77.59,920.00|2026-11-30T19:00|Sunny|+22.70|915.90|53.00
London|51.50,-0.12,25.00|2026-11-30T13:30|Rain|+12.10|1021.40|85.00
New York|40.71,-74.00,10.00|2026-11-30T08:30|Rain|+12.30|1002.10|94.00
Dubai|25.20,55.27,5.00|2026-11-30T17:45|Sunny|+27.40|1016.80|58.00
```

---

## 🤖 ML Model Architecture (Scala/Spark)

### Random Forest Models
- **4 models trained:** Condition, Temperature, Pressure, Humidity
- **Training data:** LIBSVM format with features: Latitude, Longitude, Elevation, Day-of-Week
- **Condition model:** Classifier — Rain=0, Snow=1, Sunny=2 (10 trees, Gini impurity, max depth 4)
- **Sensor models:** Regressors (5 trees, variance impurity, max depth 4)
- **Split:** 70% train / 30% test, seed=123

### Markov Chain Weather State Model
```
States: Rain, Snow, Sunny

Transition Matrix:
  Rain  → Rain: 1/3,  Snow: 1/3,  Sunny: 1/3
  Snow  → Rain: 0.10, Snow: 0.80, Sunny: 0.10
  Sunny → Rain: 0.90, Snow: 0.05, Sunny: 0.05
```

---

## 🌐 Live Results (Sample)

| Station | Condition | Temperature | Pressure | Humidity |
|---------|-----------|-------------|----------|----------|
| Bangalore, India | ☀ Sunny | +22.7°C | 915.9 hPa | 53% |
| London, UK | ☁ Overcast | +12.1°C | 1021.4 hPa | 85% |
| New York, USA | 🌧 Rain | +12.3°C | 1002.1 hPa | 94% |
| Tokyo, Japan | ⛅ Partly Cloudy | +11.0°C | 1021.0 hPa | 60% |
| Darwin, Australia | 🌧 Warm Rain | +29.5°C | 1011.8 hPa | 76% |
| Dubai, UAE | ☀ Clear sky | +27.4°C | 1016.8 hPa | 58% |

> Data sourced from Open-Meteo satellite & WMO ground station network

---

## 🔭 Future Scope

- [ ] 7-Day weather forecast (hourly + daily predictions)
- [ ] Interactive global weather map (Leaflet.js) with live pins
- [ ] Historical trend charts and anomaly detection
- [ ] Push notifications for extreme weather alerts
- [ ] Mobile-responsive PWA (Progressive Web App)
- [ ] Kafka/MQTT integration for industrial-scale telemetry
- [ ] Deploy Scala/Spark pipeline on a Hadoop cluster

---

## 📄 License

This project is licensed under the **MIT License**.

---

## 🙏 Acknowledgements

- [Open-Meteo](https://open-meteo.com/) — Free weather API (no key required)
- [Apache Spark MLlib](https://spark.apache.org/mllib/) — Original ML simulation engine
- Original Scala weather simulator project by **mak**

---

> Built with ❤️ as a Big Data Technologies Mini Project

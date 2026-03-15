# 📡 ROVER-BACKEND: MISSION CONTROL CORE

This is the central intelligence hub for the Traxis-54 Rover system. It handles real-time telemetry, mission state management, and persistent data storage.

## 🛠️ **TECH STACK**
- **Node.js**: Asynchronous event-driven runtime.
- **Socket.IO v4**: Bi-directional, real-time communication.
- **SQLite**: Local persistent storage for mission data and telemetry.
- **Express**: REST API provider for dashboard data.

## ⚙️ **INSTALLATION**
```bash
cd rover-backend
npm install
```

## 🚀 **EXECUTION**
```bash
node server.js
# or for simulation testing
node sim_rover_demo.js
```

## 🔌 **API ENDPOINTS**
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | System health check |
| `GET` | `/api/missions` | Retrieve all past mission sessions |
| `GET` | `/api/battery/analytics` | Real-time drain prediction |
| `GET` | `/api/obstacles/heatmap` | Spatial hazard clustering data |

## 🧠 **CORE MODULES**
- `pathfinding.js`: Optimized A* algorithm with Spatial Hashing.
- `database.js`: Mission persistence layer with transaction support.
- `analytics.js`: Performance scoring and telemetry processing.

---
*Powered by Traxis OS v54.0*

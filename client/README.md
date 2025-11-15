## ChatApp — React + Vite Client

### How to run locally

- **Prerequisites**:
  - **Backend**: Java 21, Maven 3.9+, MySQL running locally
  - **Frontend**: Node.js 20.15+ and npm

- **Start backend (in `api/`)**:
  - Install deps and run:
    ```bash
    mvn spring-boot:run 
    ```
  - Health check: `http://localhost:8080/api/health` → `{ "status": "ok" }`

- **Start frontend (in `client/`)**:
  - Install deps (if not already):
    ```bash
    npm install
    ```
  - Run dev server:
    ```bash
    npm run dev
    ```
  - Open the shown URL (typically `http://localhost:5173`).
  - The page shows "Backend health: ok" when the API is reachable.

- **Dev proxy**:
  - Requests to `/api` are proxied to `http://localhost:8080` via `vite.config.js`.

- **MySQL configuration**:
  - Update `api/src/main/resources/application.properties` with your local MySQL username/password and adjust the JDBC URL if needed.

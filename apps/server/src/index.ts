import { fileURLToPath } from "node:url";

import { runMigrations } from "@splitwise/db/migrate";

import { createApp } from "./app";
import { auth, db, google } from "./services";

// Same relative path from src/ in development and dist/ in the Docker image.
await runMigrations(
  db,
  fileURLToPath(new URL("../../../packages/db/src/migrations", import.meta.url)),
);

createApp({ db, auth, google }).listen(3000, () => {
  console.log("Server is running on http://localhost:3000");
});

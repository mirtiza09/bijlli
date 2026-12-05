// Loads source/.env (and .env.local) for CLI scripts the same way Next.js does for the app.
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

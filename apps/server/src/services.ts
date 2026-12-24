import { createAuth } from "@splitwise/auth";
import { createDb } from "@splitwise/db";

import { ENV } from "./env.server";

export const db = createDb(ENV);
export const auth = createAuth(ENV, db);

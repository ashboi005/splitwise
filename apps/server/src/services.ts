import { createAuth } from "@splitwise/auth";
import { createDb } from "@splitwise/db";

import { ENV } from "./env.server";
import { renameUserInGroups } from "./groups";

export const db = createDb(ENV);
export const auth = createAuth(ENV, db, (user) => renameUserInGroups(db, user));
export const google = Boolean(ENV.GOOGLE_CLIENT_ID && ENV.GOOGLE_CLIENT_SECRET);

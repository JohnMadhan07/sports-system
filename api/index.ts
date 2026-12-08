// Vercel serverless entry: every /api/* request is rewritten here (see vercel.json)
// and handled by the Express app.
import { app } from "../server/app.js";

export default app;

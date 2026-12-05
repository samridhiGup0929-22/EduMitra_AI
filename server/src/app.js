import express from "express";
import cors from "cors";
import helmet from "helmet";
import authRoutes from "./routes/authRoutes.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import preferencesRoutes from "./routes/preferencesRoutes.js";
import userRoutes from "./routes/userRoutes.js";
import plannerRoutes from "./routes/plannerRoutes.js";
import timerRoutes from "./routes/timerRoutes.js";
import notificationRoutes from "./routes/notificationRoutes.js";
import noteRoutes from "./routes/noteRoutes.js";
import quizRoutes from "./routes/quizRoutes.js";
import aiRoutes from "./routes/aiRoutes.js";
import documentRoutes from "./routes/documentRoutes.js";
import dashboardRoutes from "./routes/dashboardRoutes.js";
import analyticsRoutes from "./routes/analyticsRoutes.js";
import voiceRoutes from "./routes/voiceRoutes.js";
import studioRoutes from "./routes/studioRoutes.js";
import { isDatabaseConnected } from "./config/db.js";

const app = express();


const allowedOrigins = [
  "https://edumitraai-sage.vercel.app",
  "https://edumitra-n1psaq5cd-samridhi6.vercel.app",
  "http://localhost:5173"
];

app.use(cors({
  origin: function (origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error("Not allowed by CORS: " + origin));
    }
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"]
}));

app.use(express.json());


function getAllowedClientOrigins() {
  return new Set(
    (process.env.CLIENT_ORIGIN || "")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean)
      .map((origin) => {
        if (origin === "*") {
          throw new Error("CLIENT_ORIGIN must contain explicit frontend origins, not a wildcard.");
        }

        let parsedOrigin;
        try {
          parsedOrigin = new URL(origin);
        } catch {
          throw new Error("CLIENT_ORIGIN must contain valid HTTP or HTTPS origins.");
        }

        if (
          !["http:", "https:"].includes(parsedOrigin.protocol) ||
          parsedOrigin.username ||
          parsedOrigin.password ||
          parsedOrigin.pathname !== "/" ||
          parsedOrigin.search ||
          parsedOrigin.hash
        ) {
          throw new Error("CLIENT_ORIGIN must contain origins only, without paths or credentials.");
        }
        return parsedOrigin.origin;
      })
  );
}

const allowedClientOrigins = getAllowedClientOrigins();
const corsOptions = {
  origin(origin, callback) {
    if (!origin || allowedClientOrigins.has(origin)) {
      callback(null, true);
      return;
    }
    callback(null, false);
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  optionsSuccessStatus: 204
};

app.disable("x-powered-by");
app.use(helmet());
app.use(cors(corsOptions));
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (req, res) => {
  const databaseConnected = isDatabaseConnected();

  res.status(databaseConnected ? 200 : 503).json({
    status: databaseConnected ? "ok" : "unavailable",
    database: databaseConnected ? "connected" : "disconnected"
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/preferences", preferencesRoutes);
app.use("/api/planner", plannerRoutes);
app.use("/api/timer", timerRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/notes", noteRoutes);
app.use("/api/quizzes", quizRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/documents", documentRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/voice", voiceRoutes);
app.use("/api/studio/projects", studioRoutes);
app.use(notFoundHandler);
app.use(errorHandler);

export default app;

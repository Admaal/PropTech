import "./env.js";
import { initTelemetry } from "./telemetry.js";
import express from "express";
import { AnalyzeJobSchema } from "@proptech/shared";
import { ZodError } from "zod";
import {
  reconcileAnalysisJobs,
  runAnalysis,
} from "./analyze.js";
import { parseMcpConfig } from "./runtime-config.js";
import { logEvent } from "./logger.js";
import { resolveRequestId } from "./request-id.js";
import { OAuth2Client } from "google-auth-library";
import { handlePubsubPush, makePushAuthorizer } from "./pubsub-push.js";
import { isValidInternalKey } from "./internal-auth.js";
import { handleReconcile } from "./reconcile-route.js";

initTelemetry(process.env);

const runtimeConfig = parseMcpConfig(process.env);
const { internalServiceKey: internalKey } = runtimeConfig;
const gemini = {
  apiKey: runtimeConfig.geminiApiKey,
  models: runtimeConfig.geminiModels,
};

const app = express();
const port = runtimeConfig.port;

app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

// Llamadas de Google (Pub/Sub, Cloud Scheduler) autenticadas por OIDC.
// Si falta la audiencia o la cuenta, se rechaza todo (fallo cerrado).
const oauthClient = new OAuth2Client();
function oidcAuthorizer(audience: string | undefined, serviceAccountEmail: string | undefined) {
  return audience && serviceAccountEmail
    ? makePushAuthorizer({
        audience,
        serviceAccountEmail,
        verifyIdToken: async (token, tokenAudience) => {
          const ticket = await oauthClient.verifyIdToken({ idToken: token, audience: tokenAudience });
          const payload = ticket.getPayload();
          return { email: payload?.email, email_verified: payload?.email_verified };
        },
      })
    : async () => false;
}

const authorizePush = oidcAuthorizer(
  process.env.PUBSUB_PUSH_AUDIENCE,
  process.env.PUBSUB_PUSH_SERVICE_ACCOUNT,
);
const authorizeReconcile = oidcAuthorizer(
  process.env.RECONCILE_AUDIENCE,
  process.env.RECONCILE_SERVICE_ACCOUNT,
);

app.post("/internal/reconcile", async (req, res) => {
  const result = await handleReconcile(req.header("authorization"), {
    authorize: authorizeReconcile,
    reconcile: () => reconcileAnalysisJobs(gemini),
  });
  res.status(result.status).end();
});

app.post("/pubsub/analyze", async (req, res) => {
  const result = await handlePubsubPush(
    { authorization: req.header("authorization"), body: req.body },
    {
      authorize: authorizePush,
      processJob: (job, requestId) => runAnalysis(job, requestId, gemini),
    },
  );
  res.status(result.status).end();
});

function verifyInternal(req: express.Request, res: express.Response): boolean {
  if (!isValidInternalKey(req.headers["x-internal-key"], internalKey)) {
    res.status(401).json({
      error: { code: "UNAUTHORIZED", message: "No autorizado" },
    });
    return false;
  }
  return true;
}

app.post("/analyze", (req, res) => {
  if (!verifyInternal(req, res)) return;

  try {
    const job = AnalyzeJobSchema.parse(req.body);
    const requestId = resolveRequestId(req.header("x-request-id"));
    res.status(202).json({ accepted: true, analysisId: job.analysisId });
    void runAnalysis(job, requestId, gemini).catch(() => {
      logEvent("error", "fallo inesperado del job", {
        service: "mcp-ai",
        requestId,
        analysisId: job.analysisId,
      });
    });
  } catch (err) {
    if (err instanceof ZodError) {
      res.status(400).json({
        error: {
          code: "VALIDATION_ERROR",
          message: err.issues.map((i) => i.message).join(", "),
        },
      });
      return;
    }
    res.status(400).json({
      error: {
        code: "INVALID_PAYLOAD",
        message: "Payload inválido",
      },
    });
  }
});

// En local no hay Cloud Scheduler: se reconcilia con un temporizador. En Cloud Run no, porque
// fuera de una petición la CPU está limitada y un trabajo reclamado se quedaría a medias.
if (!process.env.RECONCILE_AUDIENCE) {
  const scheduleRecovery = (): void => {
    void reconcileAnalysisJobs(gemini).catch(() => {
      console.error("[mcp-ai] Falló la reconciliación de jobs");
    });
  };
  const recoveryTimer = setInterval(scheduleRecovery, 60_000);
  recoveryTimer.unref();
  scheduleRecovery();
}

app.listen(port, "0.0.0.0", () => {
  console.log(`MCP-AI escuchando en el puerto ${port}`);
  console.log(`Modelos Gemini: ${gemini.models.join(", ")}`);
});

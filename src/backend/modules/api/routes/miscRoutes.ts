import { Router } from "express";
import type { IngestController } from "@backend/modules/api/controllers/IngestController.js";
import type { FhenixController } from "@backend/modules/api/controllers/FhenixController.js";
import type { IntentController } from "@backend/modules/api/controllers/IntentController.js";
import type { PayrollController } from "@backend/modules/api/controllers/PayrollController.js";
import type { SealedBidController } from "@backend/modules/api/controllers/SealedBidController.js";
import type { SpeechController } from "@backend/modules/api/controllers/SpeechController.js";
import type { TelegraphController } from "@backend/modules/api/controllers/TelegraphController.js";
import type { McpTelegraphVerificationController } from "@backend/modules/api/controllers/McpTelegraphVerificationController.js";
import { MonadX402Controller, MONAD_X402_DEFAULTS } from "@backend/modules/api/controllers/MonadX402Controller.js";
import { TelegraphMinerController } from "@backend/modules/api/controllers/TelegraphMinerController.js";
import { sealedBidWriteAuth } from "@backend/middleware/sealedBidAuthMiddleware.js";
import { idempotencyMiddleware } from "@backend/middleware/idempotencyMiddleware.js";
import { apiKeyRateLimit } from "@backend/middleware/apiKeyRateLimit.js";
import { SupplierAssuranceRunController } from "@backend/modules/api/controllers/SupplierAssuranceRunController.js";
import { SupplierAgentController } from "@backend/modules/api/controllers/SupplierAgentController.js";

export function createMiscRoutes(
  ingestController: IngestController,
  fhenixController: FhenixController,
  intentController: IntentController,
  payrollController: PayrollController,
  sealedBidController: SealedBidController,
  speechController: SpeechController,
  telegraphController: TelegraphController,
  mcpTelegraphVerificationController: McpTelegraphVerificationController,
): Router {
  const router = Router();
  const monadX402Controller = new MonadX402Controller();
  const telegraphMinerController = new TelegraphMinerController();
  const supplierAssuranceRunController = new SupplierAssuranceRunController();
  const supplierAgentController = new SupplierAgentController();

  // Projects (multi-project support)
  router.get("/projects", (req, res) =>
    ingestController.listProjects(req, res),
  );
  router.get("/projects/:projectId/usage", (req, res) =>
    ingestController.getUsage(req, res),
  );
  router.get("/projects/:projectId/tokens", (req, res) =>
    ingestController.listTokens(req, res),
  );

  // Fhenix / Flare confidential routes
  router.get("/fhenix/status", (req, res) =>
    fhenixController.getStatus(req, res),
  );
  router.get("/flare/status", (req, res) =>
    fhenixController.getFlareStatus(req, res),
  );
  router.post("/fhenix/decrypt", (req, res) =>
    fhenixController.decrypt(req, res),
  );
  router.post("/fhenix/encrypt", (req, res) =>
    fhenixController.encrypt(req, res),
  );

  // Telegraph Protocol routes
  router.get("/telegraph/status", (req, res) =>
    telegraphController.getStatus(req, res),
  );
  router.get("/telegraph/miners", (req, res) =>
    telegraphController.getMiners(req, res),
  );
  router.get("/telegraph/miners/:minerId", (req, res) =>
    telegraphController.getMiner(req, res),
  );
  router.get("/telegraph/intents", (req, res) =>
    telegraphController.getIntents(req, res),
  );
  router.get("/telegraph/daemon/categories", (req, res) =>
    telegraphController.getDaemonCategories(req, res),
  );
  router.get("/telegraph/daemon/questions", (req, res) =>
    telegraphController.getDaemonQuestions(req, res),
  );
  router.get("/telegraph/stats", (req, res) =>
    telegraphController.getStats(req, res),
  );
  router.post("/telegraph/call", (req, res) =>
    telegraphController.callMiner(req, res),
  );
  router.post("/telegraph/engine-ask", (req, res) =>
    telegraphController.engineAsk(req, res),
  );
  router.post("/telegraph/compliant-call", idempotencyMiddleware, (req, res) =>
    telegraphController.compliantCall(req, res),
  );
  router.get("/telegraph/supplier-assurance/cases", (req, res) =>
    supplierAssuranceRunController.listCases(req, res),
  );
  router.post(
    "/telegraph/supplier-assurance/run",
    apiKeyRateLimit(12, 60 * 60 * 1000, { ipFallback: true }),
    (req, res) => supplierAssuranceRunController.run(req, res),
  );
  router.post(
    "/telegraph/supplier-assurance/agent-runs",
    apiKeyRateLimit(20, 60 * 60 * 1000, { ipFallback: true }),
    (req, res) => supplierAgentController.start(req, res),
  );
  router.post(
    "/telegraph/supplier-assurance/agent-runs/:runId/replies",
    apiKeyRateLimit(30, 60 * 60 * 1000, { ipFallback: true }),
    (req, res) => supplierAgentController.reply(req, res),
  );
  router.post("/telegraph/settlement/reconcile", (req, res) =>
    telegraphController.reconcileSettlement(req, res),
  );
  router.get("/telegraph/evidence/:runId", (req, res) =>
    telegraphController.getEvidence(req, res),
  );
  router.post("/telegraph/anjoman-task", (req, res) =>
    telegraphController.anjomanTask(req, res),
  );
  router.get("/telegraph/ledger", (req, res) =>
    telegraphController.getLedger(req, res),
  );

  // Public MCP-style deterministic verification tools. These are discovery and
  // accounting helpers only; they never buy Telegraph intelligence or settle.
  router.get("/mcp/telegraph-verification", (req, res) =>
    mcpTelegraphVerificationController.getManifest(req, res),
  );
  router.post("/mcp/telegraph-verification/:tool", (req, res) =>
    mcpTelegraphVerificationController.execute(req, res),
  );

  // Canonical Telegraph miner surface. These endpoints are public because a
  // network validator cannot carry a Cognivern workspace credential; the work
  // is deterministic, input-bounded, and touches no tenant state.
  router.get("/telegraph-miner/health", (req, res) =>
    telegraphMinerController.health(req, res),
  );
  router.get("/telegraph-miner.yaml", (req, res) =>
    telegraphMinerController.minerYaml(req, res),
  );
  router.get("/telegraph-miner/task-execution-quality", (req, res) =>
    telegraphMinerController.taskExecutionQuality(req, res),
  );
  router.post("/telegraph-miner/task-execution-quality", (req, res) =>
    telegraphMinerController.taskExecutionQuality(req, res),
  );

  // Monad x402 integration spike. The config route is free; the evidence route
  // is protected by exact EVM x402 payment on the configured Monad network.
  router.get("/mcp/telegraph-verification/monad-x402", (req, res) =>
    monadX402Controller.getConfig(req, res),
  );
  router.post(
    MONAD_X402_DEFAULTS.route,
    monadX402Controller.paymentMiddleware(),
    (req, res) => monadX402Controller.paidEvidence(req, res),
  );

  // Intent / Natural Language Processing routes
  router.post("/intent", (req, res) =>
    intentController.processIntent(req, res),
  );
  router.get("/intent/metrics", (_req, res) => {
    res.json({
      success: true,
      data: intentController.getMetrics(),
    });
  });

  // Privara confidential payroll routes
  router.post("/payroll/confidential", (req, res) =>
    payrollController.executeConfidentialPayroll(req, res),
  );

  // Sealed-bid vendor selection routes.
  // Write routes carry `sealedBidWriteAuth`: sandbox mode passes through with
  // demo personas; production mode requires a verified wallet JWT and binds the
  // acting identity to it. GET routes stay open (landing/demo read views).
  // Idempotency-Key replays prior successes so timeout retries do not double-submit.
  router.get("/vendor/sealed-bid/capabilities", (req, res) =>
    sealedBidController.getCapabilities(req, res),
  );
  // Wallet-JWT only (global authMiddleware sets req.walletAddress). Not public.
  router.get("/vendor/sealed-bid/canton-identity", (req, res) =>
    sealedBidController.getCantonIdentity(req, res),
  );
  router.get("/vendor/sealed-bid/stream", (req, res) =>
    sealedBidController.streamRoundEvents(req, res),
  );
  router.post(
    "/vendor/sealed-bid/rounds",
    sealedBidWriteAuth,
    idempotencyMiddleware,
    (req, res) => sealedBidController.createRound(req, res),
  );
  router.post(
    "/vendor/sealed-bid/rounds/:roundId/bid",
    sealedBidWriteAuth,
    idempotencyMiddleware,
    (req, res) => sealedBidController.submitBid(req, res),
  );
  router.post(
    "/vendor/sealed-bid/rounds/:roundId/close",
    sealedBidWriteAuth,
    idempotencyMiddleware,
    (req, res) => sealedBidController.closeRound(req, res),
  );
  router.post(
    "/vendor/sealed-bid/rounds/:roundId/withdraw",
    sealedBidWriteAuth,
    (req, res) => sealedBidController.withdrawBid(req, res),
  );
  router.post(
    "/vendor/sealed-bid/rounds/:roundId/cancel",
    sealedBidWriteAuth,
    idempotencyMiddleware,
    (req, res) => sealedBidController.cancelRound(req, res),
  );
  router.post(
    "/vendor/sealed-bid/rounds/:roundId/screen-bidders",
    sealedBidWriteAuth,
    idempotencyMiddleware,
    (req, res) => sealedBidController.screenBidders(req, res),
  );
  router.post(
    "/vendor/sealed-bid/rounds/:roundId/reveal",
    sealedBidWriteAuth,
    idempotencyMiddleware,
    (req, res) => sealedBidController.revealWinner(req, res),
  );
  router.get("/vendor/sealed-bid/rounds/:roundId/party-view", (req, res) =>
    sealedBidController.getPartyView(req, res),
  );
  router.get(
    "/vendor/sealed-bid/rounds/:roundId/governance-timeline",
    (req, res) => sealedBidController.getGovernanceTimeline(req, res),
  );
  router.get("/vendor/sealed-bid/rounds/:roundId/verify", (req, res) =>
    sealedBidController.getRoundVerification(req, res),
  );
  router.get("/vendor/sealed-bid/rounds/:roundId", (req, res) =>
    sealedBidController.getRound(req, res),
  );
  router.get("/vendor/sealed-bid/rounds", (req, res) =>
    sealedBidController.listRounds(req, res),
  );

  // Speech-to-text (ElevenLabs proxy)
  router.post("/speech/transcribe", (req, res) =>
    speechController.transcribe(req, res),
  );

  return router;
}

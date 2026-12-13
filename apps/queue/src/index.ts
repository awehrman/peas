// Must run first: config modules read process.env when they are imported
import "./config/load-env";
import { SECURITY_CONSTANTS, SERVER_DEFAULTS } from "./config";
import {
  cacheRouter,
  healthEnhancedRouter,
  imagesRouter,
  importRouter,
  metricsRouter,
  reinterpretRouter,
  notesRouter,
  performanceRouter,
  sourcesRouter,
  uploadRouter,
} from "./routes";
import { ServiceContainer } from "./services";
import { ErrorSeverity, ErrorType, HttpStatus } from "./types";

import { createBullBoard } from "@bull-board/api";
import { BullMQAdapter } from "@bull-board/api/dist/queueAdapters/bullMQ.js";
import { ExpressAdapter } from "@bull-board/express";
import express from "express";

import { configManager } from "./config/configuration-manager";
import { ManagerFactory } from "./config/factory";
import {
  createBasicAuthMiddleware,
  getQueueAuthSecret,
  requireQueueAuth,
} from "./middleware/auth";
import { SecurityMiddleware, parseAllowedOrigins } from "./middleware/security";
import {
  LOCAL_IMAGE_ROUTE,
  getLocalImageRoot,
} from "./services/image/local-storage";
import { errorHandler as stdErrorHandler } from "./utils/standardized-error-handler";
import { LOG_MESSAGES, LoggerFactory } from "./utils/standardized-logger";
import { subscribeToLexiconRevisions } from "./services/ingredient/lexicon-cache";
import { scheduleMaintenanceJobs } from "./services/reinterpret/schedules";
import { scheduleSourceJobs } from "./services/source/schedules";
import { closeWorkers } from "./workers/shared/worker-factory";
import { startWorkers } from "./workers/startup";

// Type guard to check if value is an Error
function isError(value: unknown): value is Error {
  return value instanceof Error;
}

// Helper to create a proper error from unknown
function createError(value: unknown): Error {
  if (isError(value)) {
    return value;
  }
  if (typeof value === "string") {
    return new Error(value);
  }
  return new Error(String(value));
}

async function initializeApp() {
  // Fail fast: every API route and the WebSocket server depend on this secret
  getQueueAuthSecret();

  // Initialize standardized systems
  const config = configManager.loadConfig();
  const logger = LoggerFactory.getLogger();

  // Set up logger with base logger from service container
  const serviceContainer = await ServiceContainer.getInstance();
  LoggerFactory.setBaseLogger(serviceContainer.logger);

  logger.info(LOG_MESSAGES.SYSTEM.STARTUP, {
    environment: config.server.environment,
    version: config.server.version,
  });

  // Initialize managers using factory
  const databaseManager = ManagerFactory.createDatabaseManager();
  const cacheManager = ManagerFactory.createCacheManager();
  const metricsCollector = ManagerFactory.createMetricsCollector();

  try {
    await stdErrorHandler.withErrorHandling(
      async () => {
        await databaseManager.checkConnectionHealth();
        await cacheManager.connect();

        // Start health monitoring
        databaseManager.startHealthMonitoring();

        // Start metrics collection
        metricsCollector.startCollection();
      },
      { operation: "initialize_services", component: "app" },
      ErrorType.DATABASE_ERROR,
      ErrorSeverity.HIGH
    );

    logger.info("Database, cache, and metrics initialized successfully");
  } catch (error) {
    logger.error("Failed to initialize database or cache", {
      error: error instanceof Error ? error.message : String(error),
    });
    // Continue startup even if cache fails
  }

  const app = express();

  // Enhanced error handling middleware
  app.use((req, res, next) => {
    const startTime = Date.now();

    // Add comprehensive request logging
    console.log(`[EXPRESS] ${req.method} ${req.path} - Request received`);
    console.log(`[EXPRESS] Content-Type: ${req.get("Content-Type")}`);
    console.log(`[EXPRESS] Content-Length: ${req.get("Content-Length")}`);

    res.on("finish", () => {
      const duration = Date.now() - startTime;
      const status = res.statusCode;

      console.log(
        `[EXPRESS] ${req.method} ${req.path} - ${status} (${duration}ms)`
      );

      if (status >= 400) {
        serviceContainer.logger.log(
          `⚠️ ${req.method} ${req.path} - ${status} (${duration}ms)`,
          "warn"
        );
      } else {
        serviceContainer.logger.log(
          `✅ ${req.method} ${req.path} - ${status} (${duration}ms)`
        );
      }
    });

    next();
  });

  // Apply security middleware globally
  app.use(SecurityMiddleware.addSecurityHeaders);
  app.use(
    SecurityMiddleware.configureCORS(
      parseAllowedOrigins(process.env.CORS_ALLOWED_ORIGINS)
    )
  );
  // /upload skips the global size/rate limits; its UPLOAD_* budget is applied at mount below
  const isUploadRequest = (req: express.Request) => req.path.startsWith("/upload");
  // One recipe list page requests dozens of images
  const isLocalImageRequest = (req: express.Request) =>
    req.path.startsWith(`${LOCAL_IMAGE_ROUTE}/`);
  app.use(
    SecurityMiddleware.validateRequestSize(
      SECURITY_CONSTANTS.REQUEST_LIMITS.MAX_REQUEST_SIZE_BYTES,
      { skip: isUploadRequest }
    )
  );
  app.use(
    SecurityMiddleware.rateLimit(
      SECURITY_CONSTANTS.RATE_LIMITS.GLOBAL_WINDOW_MS,
      SECURITY_CONSTANTS.RATE_LIMITS.GLOBAL_MAX_REQUESTS,
      { skip: (req) => isUploadRequest(req) || isLocalImageRequest(req) }
    )
  );

  app.use(express.json({ limit: SERVER_DEFAULTS.REQUEST_SIZE_LIMIT }));

  // Bull-Board setup with error handling
  const serverAdapter = new ExpressAdapter();
  const bullBoardPassword = process.env.BULL_BOARD_PASSWORD;
  if (!bullBoardPassword) {
    serviceContainer.logger.log(
      "Bull Board disabled: set BULL_BOARD_PASSWORD to enable it",
      "info"
    );
  } else {
    try {
      createBullBoard({
        queues: [
          new BullMQAdapter(serviceContainer.queues.noteQueue),
          new BullMQAdapter(serviceContainer.queues.imageQueue),
          new BullMQAdapter(serviceContainer.queues.sourceQueue),
          new BullMQAdapter(serviceContainer.queues.bookLookupQueue),
          // TODO: Add back other queues as needed
          // new BullMQAdapter(serviceContainer.queues.ingredientQueue),
          // new BullMQAdapter(serviceContainer.queues.instructionQueue),
          // new BullMQAdapter(serviceContainer.queues.categorizationQueue),
          // new BullMQAdapter(serviceContainer.queues.sourceQueue),
        ],
        serverAdapter,
      });

      serverAdapter.setBasePath("/bull-board");
      app.use(
        "/bull-board",
        createBasicAuthMiddleware(
          process.env.BULL_BOARD_USERNAME || "admin",
          bullBoardPassword,
          "Bull Board"
        ),
        serverAdapter.getRouter()
      );
    } catch (error) {
      const properError = createError(error);
      serviceContainer.errorHandler.createJobError(properError, {
        operation: "bull_board_setup",
        timestamp: new Date(),
      });
      serviceContainer.errorHandler.logError(properError, {
        operation: "bull_board_setup",
        timestamp: new Date(),
      });
      serviceContainer.logger.log(
        "Failed to setup Bull Board, continuing without it",
        "error"
      );
    }
  }

  return { app, serviceContainer };
}

// Start the application
initializeApp()
  .then(({ app, serviceContainer }) => {
    // Routes
    app.use("/health", healthEnhancedRouter); // Public so platform health checks work
    // Public because <img> tags cannot send the queue auth header
    app.use(
      LOCAL_IMAGE_ROUTE,
      express.static(getLocalImageRoot(), { index: false, maxAge: "1d" })
    );
    app.use("/import", requireQueueAuth, importRouter);
    app.use(
      "/upload",
      SecurityMiddleware.validateRequestSize(
        SECURITY_CONSTANTS.REQUEST_LIMITS.MAX_UPLOAD_REQUEST_SIZE_BYTES
      ),
      SecurityMiddleware.rateLimit(
        SECURITY_CONSTANTS.RATE_LIMITS.UPLOAD_WINDOW_MS,
        SECURITY_CONSTANTS.RATE_LIMITS.UPLOAD_MAX_REQUESTS
      ),
      requireQueueAuth,
      uploadRouter
    ); // Unified HTML + image upload
    app.use("/notes", requireQueueAuth, notesRouter);
    app.use("/images", requireQueueAuth, imagesRouter);
    app.use("/metrics", requireQueueAuth, metricsRouter);
    app.use("/reinterpret", requireQueueAuth, reinterpretRouter);
    app.use("/sources", requireQueueAuth, sourcesRouter);
    app.use("/cache", requireQueueAuth, cacheRouter); // Cache management endpoints
    app.use("/performance", requireQueueAuth, performanceRouter); // Performance monitoring endpoints

    // 404 handler
    app.use((req, res) => {
      res.status(HttpStatus.NOT_FOUND).json({
        error: "Not Found",
        message: `Route ${req.method} ${req.originalUrl} not found`,
        timestamp: new Date().toISOString(),
      });
    });

    // Must be registered after all routes so next(err) from handlers reaches it
    app.use(
      (
        error: unknown,
        req: express.Request,
        res: express.Response,
        _next: express.NextFunction
      ) => {
        const properError = createError(error);
        const errorType =
          serviceContainer.errorHandler.classifyError(properError);
        serviceContainer.errorHandler.createJobError(properError, {
          operation: "express_error_middleware",
          path: req.path,
          method: req.method,
          userAgent: req.get("User-Agent"),
          timestamp: new Date(),
        });

        serviceContainer.errorHandler.logError(properError, {
          operation: "express_error_middleware",
          path: req.path,
          method: req.method,
          timestamp: new Date(),
        });

        res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
          error: {
            message: "Internal server error",
            type: errorType,
            code: "INTERNAL_ERROR",
          },
          timestamp: new Date().toISOString(),
        });
      }
    );

    // Start the server
    const server = app.listen(serviceContainer.config.port, () => {
      serviceContainer.logger.log(
        `🚀 Server running on port ${serviceContainer.config.port}`,
        "info"
      );
      serviceContainer.logger.log(
        `📊 Health check available at http://localhost:${serviceContainer.config.port}/health`,
        "info"
      );
      serviceContainer.logger.log(
        `🔧 Bull Board available at http://localhost:${serviceContainer.config.port}/bull-board`,
        "info"
      );
      serviceContainer.logger.log(
        `📡 WebSocket server starting on port ${serviceContainer.config.wsPort}`,
        "info"
      );
      serviceContainer.logger.log("TEST: Logger file output check", "info");
      console.log("[LOGGER CONFIG]", serviceContainer.logger);
    });

    // Initialize WebSocket server using factory BEFORE starting workers
    try {
      ManagerFactory.createWebSocketManager(serviceContainer.config.wsPort);
      serviceContainer.logger.log(
        `🔌 WebSocket manager initialized on port ${serviceContainer.config.wsPort}`,
        "info"
      );
    } catch (error) {
      const properError = createError(error);
      serviceContainer.errorHandler.createJobError(properError, {
        operation: "websocket_initialization",
        timestamp: new Date(),
      });
      serviceContainer.errorHandler.logError(properError, {
        operation: "websocket_initialization",
        timestamp: new Date(),
      });
      serviceContainer.logger.log(
        `❌ Failed to initialize WebSocket server: ${properError.message}`,
        "error"
      );
    }

    // Start workers
    startWorkers(serviceContainer.queues, serviceContainer);

    // Weekly URL rechecks and daily pending book lookups
    scheduleSourceJobs(
      serviceContainer.queues.sourceQueue,
      serviceContainer.queues.bookLookupQueue,
      serviceContainer.logger
    ).catch((error: unknown) =>
      serviceContainer.logger.log(`[SOURCES] scheduling failed: ${error}`, "warn")
    );

    // Daily corpus health snapshots and weekly exploratory sweeps
    scheduleMaintenanceJobs(serviceContainer.queues.reinterpretQueue, serviceContainer.logger).catch(
      (error: unknown) =>
        serviceContainer.logger.log(`[MAINTENANCE] scheduling failed: ${error}`, "warn")
    );

    // Reload the resolver context as soon as a Teach Peas decision changes the lexicon
    subscribeToLexiconRevisions(serviceContainer.logger).catch((error: unknown) =>
      serviceContainer.logger.log(
        `[LEXICON_CACHE] subscription failed, falling back to the TTL: ${error}`,
        "warn"
      )
    );

    // Handle server errors
    server.on("error", (error) => {
      const properError = createError(error);
      serviceContainer.errorHandler.createJobError(properError, {
        operation: "server_startup",
        timestamp: new Date(),
      });
      serviceContainer.errorHandler.logError(properError, {
        operation: "server_startup",
        timestamp: new Date(),
      });
      // eslint-disable-next-line no-process-exit
      process.exit(1); // Exit with error code instead of throwing
    });

    let isShuttingDown = false;
    const gracefulShutdown = async (signal: string) => {
      if (isShuttingDown) return;
      isShuttingDown = true;

      serviceContainer.logger.log(
        `🛑 Received ${signal}. Starting graceful shutdown...`,
        "info"
      );

      try {
        await new Promise<void>((resolve) => {
          server.close(() => resolve());
          // If the server was never listening, close may not call back
          setTimeout(resolve, 5_000).unref();
        });

        if (serviceContainer._workers) {
          await closeWorkers(serviceContainer._workers, serviceContainer);
        }

        const dbManager = ManagerFactory.createDatabaseManager();
        const cacheMgr = ManagerFactory.createCacheManager();
        const metricsMgr = ManagerFactory.createMetricsCollector();

        await dbManager.shutdown();
        await cacheMgr.disconnect();
        metricsMgr.stopCollection();

        await serviceContainer.close();
        serviceContainer.logger.log(
          "✅ Graceful shutdown completed successfully",
          "info"
        );
        // eslint-disable-next-line no-process-exit
        process.exit(0);
      } catch (error) {
        const properError = createError(error);
        serviceContainer.errorHandler.createJobError(properError, {
          operation: "graceful_shutdown",
          timestamp: new Date(),
        });
        serviceContainer.errorHandler.logError(properError, {
          operation: "graceful_shutdown",
          timestamp: new Date(),
        });
        // eslint-disable-next-line no-process-exit
        process.exit(1);
      }
    };

    // Handle uncaught exceptions
    process.on("uncaughtException", (error) => {
      const properError = createError(error);
      serviceContainer.errorHandler.createJobError(properError, {
        operation: "uncaught_exception",
        timestamp: new Date(),
      });
      serviceContainer.errorHandler.logError(properError, {
        operation: "uncaught_exception",
        timestamp: new Date(),
      });
      void gracefulShutdown("uncaught exception");
    });

    // Handle unhandled promise rejections
    process.on("unhandledRejection", (reason, promise) => {
      const properError = createError(reason);
      serviceContainer.errorHandler.createJobError(properError, {
        operation: "unhandled_rejection",
        promise: promise.toString(),
        timestamp: new Date(),
      });
      serviceContainer.errorHandler.logError(properError, {
        operation: "unhandled_rejection",
        promise: promise.toString(),
        timestamp: new Date(),
      });
      void gracefulShutdown("unhandled rejection");
    });

    // Handle graceful shutdown signals
    process.on("SIGTERM", () => {
      void gracefulShutdown("SIGTERM");
    });
    process.on("SIGINT", () => {
      void gracefulShutdown("SIGINT");
    });
  })
  .catch((error) => {
    const logger = LoggerFactory.getLogger();
    logger.error("Failed to initialize application", {
      error: error instanceof Error ? error.message : String(error),
    });
    // eslint-disable-next-line no-process-exit
    process.exit(1);
  });

import { Hono } from "hono";
import enterpriseController from "../controllers/enterpriseController.js";
import { ensureAuth } from "../middlewares/authenticatorMiddleware.js";

const app = new Hono();

app.use("*", ensureAuth);

app.get("/overview", enterpriseController.getOverview);
app.get("/organizations", enterpriseController.listOrganizations);
app.post("/organizations", enterpriseController.createOrganization);
app.put("/organizations/:id", enterpriseController.updateOrganization);
app.post("/templates", enterpriseController.createTemplate);
app.put("/templates/:id", enterpriseController.updateTemplate);
app.post("/api-keys", enterpriseController.createApiKey);
app.put("/api-keys/:id/revoke", enterpriseController.revokeApiKey);
app.post("/webhooks", enterpriseController.createWebhook);
app.put("/webhooks/:id", enterpriseController.updateWebhook);
app.post("/reports", enterpriseController.createReport);
app.put("/reports/:id", enterpriseController.updateReport);
app.put("/security", enterpriseController.updateSecuritySettings);

export default app;

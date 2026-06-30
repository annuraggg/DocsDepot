import { Hono } from "hono";
import storageController from "../controllers/storageController.js";
import { ensureAuth } from "../middlewares/authenticatorMiddleware.js";

const app = new Hono();

app.use("*", ensureAuth);

app.get("/", storageController.listObjects);
app.post("/signed-upload", storageController.createUploadUrl);
app.post("/complete", storageController.markUploadComplete);
app.get("/:objectId/download", storageController.createDownloadUrl);
app.delete("/:objectId", storageController.removeObject);

export default app;

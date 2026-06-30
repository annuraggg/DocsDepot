import { Hono } from "hono";
import certificationController from "../controllers/certificateController.js";
import { ensureAuth } from "../middlewares/authenticatorMiddleware.js";

const app = new Hono();

app.get("/verify/:code", certificationController.verifyCertificate);

app.use("*", ensureAuth);

app.get("/", certificationController.getCertificates);
app.get("/student", certificationController.getStudentCertificates);
app.get("/faculty", certificationController.getFacultyCertificates);
app.get("/user", certificationController.getCertificatesByUserId);
app.get("/user/:id", certificationController.getCertificatesByUserId);
app.get("/house/:id", certificationController.getHouseCertificates);
app.get("/house/:id/accepted", certificationController.getHouseAcceptedCertificates);
app.get("/house/:id/pending", certificationController.getHousePendingCertificates);
app.get("/house/:id/rejected", certificationController.getHouseRejectedCertificates);

app.get("/:id", certificationController.getCertificateById);
app.put("/:id/accept", certificationController.acceptCertificate);
app.put("/:id/reject", certificationController.rejectCertificate);
app.put("/:id/lifecycle", certificationController.transitionCertificateLifecycle);

app.get("/:id/download", certificationController.downloadCertificate);

app.post("/", certificationController.createCertificate);

app.put("/:id", certificationController.updateCertificate);

app.delete("/:id", certificationController.deleteCertificate);

app.post("/:id/comment", certificationController.commentOnCertificate);

export default app;

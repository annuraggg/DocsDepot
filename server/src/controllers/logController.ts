import { type Context } from "hono";
import fs from "fs";
import AuditEvent from "../models/AuditEvent.js";
import { sendError, sendSuccess } from "../utils/sendResponse.js";

const logFile = "server.log";

const getLogs = async (c: Context) => {
  try {
    const limit = Math.min(Number(c.req.query("limit") || 100), 500);
    const auditEvents = await AuditEvent.find({})
      .populate("actor", "fname lname mid role")
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    let serverLog = "";
    try {
      serverLog = fs.readFileSync(logFile, "utf8");
    } catch {
      serverLog = "";
    }

    return sendSuccess(c, 200, "Logs retrieved", {
      auditEvents,
      serverLog,
    });
  } catch (err) {
    return sendError(c, 500, "Error retrieving logs", err);
  }
};

export default {
  getLogs,
};

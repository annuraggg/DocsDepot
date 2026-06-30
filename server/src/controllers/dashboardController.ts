import type { Context } from "hono";
import Certificate from "../models/Certificate.js";
import Event from "../models/Event.js";
import Feedback from "../models/Feedback.js";
import House from "../models/House.js";
import Notification from "../models/Notification.js";
import StoredObject from "../models/StoredObject.js";
import User from "../models/User.js";
import { sendError, sendSuccess } from "../utils/sendResponse.js";
import { type Token } from "@shared-types/Token.js";

const lifecycleStates = [
  "draft",
  "review",
  "approval",
  "issued",
  "verified",
  "revoked",
  "archived",
] as const;

const monthKey = (date: Date) =>
  `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;

const monthLabel = (key: string) => {
  const [year = 1970, month = 1] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("en", {
    month: "short",
    year: "2-digit",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 1)));
};

const emptyMonthlySeries = (months = 6) => {
  const now = new Date();
  return Array.from({ length: months }, (_, index) => {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    date.setUTCMonth(date.getUTCMonth() - (months - index - 1));
    const key = monthKey(date);
    return { key, month: monthLabel(key), issued: 0, submitted: 0, verified: 0 };
  });
};

const getLifecycleState = (certificate: any) => {
  if (certificate.lifecycleState) return certificate.lifecycleState;
  if (certificate.status === "approved") return "issued";
  if (certificate.status === "rejected") return "revoked";
  return "review";
};

const getCertificateDate = (certificate: any) =>
  certificate.issuedAt ||
  certificate.verifiedAt ||
  certificate.updatedAt ||
  certificate.createdAt ||
  new Date();

const getStudentDashboard = async (c: Context) => {
  const { mid } = (await c.get("user")) as Token;

  try {
    const allHouses = await House.find({});
    const user = await User.findOne({ mid: mid.toString() });

    if (!user) {
      return sendError(c, 500, "User not found");
    }

    const userHouse = user.house ? await House.findOne({ _id: user.house }) : null;
    const certifications = await Certificate.find({ user: user._id });

    return sendSuccess(c, 200, "Dashboard data fetched successfully", {
      allHouses,
      userHouse,
      user,
      certifications,
    });
  } catch (error) {
    return sendError(c, 500, "Error fetching dashboard data", error);
  }
};

const getAdminDashboard = async (c: Context) => {
  try {
    const token = (await c.get("user")) as Token;
    const [
      houses,
      certificates,
      user,
      users,
      eventsCount,
      feedbackCount,
      notificationCount,
      storedObjects,
    ] = await Promise.all([
      House.find({}).populate("members").lean(),
      Certificate.find({}).populate("user").sort({ updatedAt: -1 }).lean(),
      User.findOne({ _id: token._id }).lean(),
      User.find({}).select("role house createdAt onboarding permissions").lean(),
      Event.countDocuments({}),
      Feedback.countDocuments({}),
      Notification.countDocuments({ expiry: { $gte: new Date() } }),
      StoredObject.find({ status: { $ne: "deleted" } }).lean().catch(() => []),
    ]);

    const lifecycleCounts = Object.fromEntries(
      lifecycleStates.map((state) => [state, 0])
    ) as Record<(typeof lifecycleStates)[number], number>;

    const statusCounts = { approved: 0, pending: 0, rejected: 0 };
    const monthly = emptyMonthlySeries();
    const monthlyIndex = new Map(monthly.map((item) => [item.key, item]));
    let verifiedCount = 0;
    let revokedCount = 0;

    certificates.forEach((certificate: any) => {
      const lifecycleState = getLifecycleState(certificate);
      if (lifecycleState in lifecycleCounts) {
        lifecycleCounts[lifecycleState as keyof typeof lifecycleCounts] += 1;
      }

      if (certificate.status in statusCounts) {
        statusCounts[certificate.status as keyof typeof statusCounts] += 1;
      }

      if (lifecycleState === "verified") verifiedCount += 1;
      if (lifecycleState === "revoked") revokedCount += 1;

      const key = monthKey(new Date(getCertificateDate(certificate)));
      const month = monthlyIndex.get(key);
      if (!month) return;

      month.submitted += 1;
      if (["issued", "verified", "archived"].includes(lifecycleState)) {
        month.issued += 1;
      }
      if (lifecycleState === "verified") {
        month.verified += 1;
      }
    });

    const storageByPurpose = storedObjects.reduce(
      (acc: Record<string, number>, object: any) => {
        acc[object.purpose] = (acc[object.purpose] || 0) + (object.size || 0);
        return acc;
      },
      {}
    );
    const storageBytes = storedObjects.reduce(
      (sum: number, object: any) => sum + (object.size || 0),
      0
    );

    const userCounts = users.reduce(
      (acc, item: any) => {
        if (item.role === "A") acc.admins += 1;
        if (item.role === "F") acc.faculty += 1;
        if (item.role === "S") acc.students += 1;
        return acc;
      },
      { admins: 0, faculty: 0, students: 0 }
    );

    const tenantCount = houses.length || 1;
    const totalCertificates = certificates.length;
    const verificationRate =
      totalCertificates > 0 ? Math.round((verifiedCount / totalCertificates) * 1000) / 10 : 0;
    const revocationRate =
      totalCertificates > 0 ? Math.round((revokedCount / totalCertificates) * 1000) / 10 : 0;

    const recentActivity = certificates.slice(0, 8).map((certificate: any) => {
      const owner = certificate.user;
      const ownerName =
        owner && typeof owner === "object"
          ? `${owner.fname || ""} ${owner.lname || ""}`.trim()
          : "Unknown recipient";

      return {
        id: certificate._id?.toString(),
        title: certificate.name,
        actor: ownerName || "Unknown recipient",
        organization: certificate.issuingOrganization,
        lifecycleState: getLifecycleState(certificate),
        status: certificate.status,
        occurredAt: getCertificateDate(certificate),
      };
    });

    return sendSuccess(c, 200, "Dashboard data fetched successfully", {
      houses,
      certificates,
      user,
      enterprise: {
        summary: {
          tenants: tenantCount,
          totalUsers: users.length,
          certificates: totalCertificates,
          pendingReviews: statusCounts.pending + lifecycleCounts.review + lifecycleCounts.approval,
          issuedCertificates:
            lifecycleCounts.issued + lifecycleCounts.verified + lifecycleCounts.archived,
          verificationRate,
          revocationRate,
          activeNotifications: notificationCount,
          events: eventsCount,
          feedback: feedbackCount,
          storageBytes,
        },
        userCounts,
        lifecycleCounts,
        statusCounts,
        monthly,
        storage: {
          totalBytes: storageBytes,
          objectCount: storedObjects.length,
          byPurpose: Object.entries(storageByPurpose).map(([purpose, bytes]) => ({
            purpose,
            bytes,
          })),
        },
        recentActivity,
      },
    });
  } catch (error) {
    return sendError(c, 500, "Error fetching dashboard data", error);
  }
};

export default { getStudentDashboard, getAdminDashboard };

import { ObjectId } from "mongodb";
import crypto from "node:crypto";
import Certificate from "../models/Certificate.js";
import { sendSuccess, sendError } from "../utils/sendResponse.js";
import type { Context } from "hono";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { type Token } from "@shared-types/Token.js";
import { type Certificate as ICertificate } from "@shared-types/Certificate.js";
import { type User } from "@shared-types/User.js";
import House from "../models/House.js";
import UserModel from "../models/User.js";
import {
  getSignedDownloadUrl,
  tryDeleteObject,
  uploadObject,
} from "../services/storage/objectStorage.js";
import { recordAuditEvent } from "../services/audit/auditService.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Type definitions
type CertificateType = "external" | "internal" | "event";
type CertificateLevel = "beginner" | "intermediate" | "advanced" | "department";
type UploadType = "url" | "print" | "file";
type LifecycleState =
  | "draft"
  | "review"
  | "approval"
  | "issued"
  | "verified"
  | "revoked"
  | "archived";

// Ensure certificates directory exists
const certificatesPath = path.join(__dirname, "..", "certificates");
if (!fs.existsSync(certificatesPath)) {
  fs.mkdirSync(certificatesPath, { recursive: true });
}

interface ExtendedCertificate
  extends Omit<ICertificate, "issueDate" | "expirationDate" | "expires"> {
  certificate: File;
  issueDate: string;
  expirationDate: string;
  expires: "true" | "false";
}

// File type validation
const ALLOWED_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/jpg",
];
const MAX_FILE_SIZE = 25 * 1024 * 1024; // 25MB

const lifecycleStates: LifecycleState[] = [
  "draft",
  "review",
  "approval",
  "issued",
  "verified",
  "revoked",
  "archived",
];

const terminalLifecycleStates = new Set<LifecycleState>([
  "verified",
  "revoked",
  "archived",
]);

const generateVerificationCode = () =>
  `DD-${crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`;

const getLifecycleStateFromStatus = (status?: string): LifecycleState => {
  if (status === "approved") return "issued";
  if (status === "rejected") return "revoked";
  return "review";
};

const getCertificates = async (c: Context) => {
  try {
    const certificates = await Certificate.find({})
      .populate("user")
      .populate("comments.user")
      .lean();

    if (!certificates) {
      return sendSuccess(c, 200, "No certificates found", []);
    }

    return sendSuccess(
      c,
      200,
      "Certificates fetched successfully",
      certificates
    );
  } catch (error) {
    return sendError(c, 500, "Error fetching certificates", error);
  }
};

const getCertificateById = async (c: Context) => {
  try {
    const { id } = c.req.param();
    const certificate = await Certificate.findById(id)
      .populate("user")
      .populate("comments.user")
      .lean();

    if (!certificate) {
      return sendError(c, 200, "Certificate not found", []);
    }

    return sendSuccess(c, 200, "Certificate fetched successfully", certificate);
  } catch (error) {
    return sendError(c, 500, "Error fetching certificate", error);
  }
};

const getCertificatesByUserId = async (c: Context) => {
  try {
    const { _id } = (await c.get("user")) as Token;
    const { id } = c.req.param();
    const certificates = await Certificate.find({ user: id ? id : _id })
      .populate("user")
      .populate("comments.user")
      .lean();

    if (!certificates) {
      return sendSuccess(c, 200, "No certificates found", []);
    }

    return sendSuccess(
      c,
      200,
      "Certificates fetched successfully",
      certificates
    );
  } catch (error) {
    return sendError(c, 500, "Error fetching certificates", error);
  }
};

const createCertificate = async (c: Context) => {
  try {
    const formData =
      (await c.req.parseBody()) as unknown as ExtendedCertificate;
    const user = c.get("user") as Token;

    console.log(formData);
    console.log(formData?.level);

    // Extract file if present
    const certificateFile = formData.certificate;
    let url: string | undefined = formData.url ?? undefined;

    // Validate certificate type
    if (!isCertificateType(formData.type)) {
      return sendError(c, 400, "Invalid certificate type", null);
    }

    // Validate certificate level
    if (!isCertificateLevel(formData.level)) {
      return sendError(c, 400, "Invalid certificate level", null);
    }

    // Validate upload type
    if (!isUploadType(formData.uploadType)) {
      return sendError(c, 400, "Invalid upload type", null);
    }

    const issueDate = JSON.parse(formData.issueDate as string);
    const expirationDate = JSON.parse(formData.expirationDate as string);

    const certificate = new Certificate({
      user: user._id,
      name: formData.name || "",
      issuingOrganization: formData.issuingOrganization || "",
      issueDate: {
        month: issueDate.month || "",
        year: Number(issueDate.year) || new Date().getFullYear(),
      },
      expires: formData.expires === "true",
      expirationDate: {
        month: expirationDate?.month || "",
        year: Number(expirationDate?.year) || new Date().getFullYear(),
      },
      type: formData.type as CertificateType,
      level: formData.level as CertificateLevel,
      uploadType: formData.uploadType as UploadType,
      url: formData.url || "",
      status: "pending",
      lifecycleState: "review",
      comments: [],
      xp: 0,
    });

    if (formData.uploadType === "file" && certificateFile) {
      // Validate file type
      if (!ALLOWED_TYPES.includes(certificateFile.type)) {
        return sendError(
          c,
          400,
          "Invalid file type. Only PDF and images are allowed.",
          null
        );
      }

      // Validate file size
      if (certificateFile.size > MAX_FILE_SIZE) {
        return sendError(c, 400, "File size exceeds 5MB limit.", null);
      }

      const arrayBuffer = await certificateFile.arrayBuffer();
      const storedObject = await uploadObject({
        purpose: "certificate",
        ownerType: "certificate",
        ownerId: certificate._id.toString(),
        originalName: certificateFile.name,
        contentType: certificateFile.type,
        size: certificateFile.size,
        uploadedBy: user._id,
        body: Buffer.from(arrayBuffer),
        metadata: {
          certificateId: certificate._id.toString(),
          userId: user._id,
        },
      });

      url = `storage://${storedObject._id.toString()}`;
      certificate.storageObject = storedObject._id;
      certificate.storageKey = storedObject.key;
      certificate.extension = path.extname(certificateFile.name);
    }

    certificate.url = url || "";
    await certificate.save();

    return sendSuccess(c, 200, "Certificate created successfully", certificate);
  } catch (error) {
    console.log(error);
    return sendError(c, 500, "Error creating certificate", error);
  }
};

const updateCertificate = async (c: Context) => {
  try {
    const { id } = c.req.param();
    const certificate = await Certificate.findById(id);

    if (!certificate) {
      return sendError(c, 404, "Certificate not found", []);
    }

    const formData =
      (await c.req.parseBody()) as unknown as ExtendedCertificate;
    const certificateFile = formData.certificate;
    const user = c.get("user") as Token;
    let url: string | undefined = formData.url ?? undefined;

    // Validate certificate type
    if (!isCertificateType(formData.type)) {
      return sendError(c, 400, "Invalid certificate type", null);
    }

    // Validate certificate level
    if (!isCertificateLevel(formData.level)) {
      return sendError(c, 400, "Invalid certificate level", null);
    }

    // Validate upload type
    if (!isUploadType(formData.uploadType)) {
      return sendError(c, 400, "Invalid upload type", null);
    }

    // Handle file deletion if changing from file to URL or new file
    if (certificate.uploadType === "file" && certificate.storageObject) {
      await tryDeleteObject(certificate.storageObject.toString(), user._id);
    } else if (certificate.uploadType === "file" && certificate.url) {
      const oldFilePath = path.join(__dirname, "..", certificate.url);
      if (fs.existsSync(oldFilePath)) {
        fs.unlinkSync(oldFilePath);
      }
    }

    const issueDate = JSON.parse(formData.issueDate as string);
    const expirationDate = JSON.parse(formData.expirationDate as string);

    // Update certificate fields
    certificate.name = formData.name || certificate.name;
    certificate.issuingOrganization =
      formData.issuingOrganization || certificate.issuingOrganization;
    certificate.issueDate = {
      month: issueDate.month || "",
      year: Number(issueDate.year) || new Date().getFullYear(),
    };
    certificate.expires = formData.expires === "true";
    certificate.expirationDate = {
      month: expirationDate?.month || "",
      year: Number(expirationDate?.year) || new Date().getFullYear(),
    };
    certificate.type = formData.type as CertificateType;
    certificate.level = formData.level as CertificateLevel;
    certificate.uploadType = formData.uploadType as UploadType;

    // Handle file upload for file type
    if (formData.uploadType === "file" && certificateFile) {
      // Validate file type
      if (!ALLOWED_TYPES.includes(certificateFile.type)) {
        return sendError(
          c,
          400,
          "Invalid file type. Only PDF and images are allowed.",
          null
        );
      }

      // Validate file size
      if (certificateFile.size > MAX_FILE_SIZE) {
        return sendError(c, 400, "File size exceeds 5MB limit.", null);
      }

      const arrayBuffer = await certificateFile.arrayBuffer();
      const storedObject = await uploadObject({
        purpose: "certificate",
        ownerType: "certificate",
        ownerId: certificate._id.toString(),
        originalName: certificateFile.name,
        contentType: certificateFile.type,
        size: certificateFile.size,
        uploadedBy: user._id,
        body: Buffer.from(arrayBuffer),
        metadata: {
          certificateId: certificate._id.toString(),
          userId: user._id,
        },
      });

      url = `storage://${storedObject._id.toString()}`;
      certificate.storageObject = storedObject._id;
      certificate.storageKey = storedObject.key;
      certificate.extension = path.extname(certificateFile.name);
    }

    certificate.url = url || "";
    certificate.status = "pending";
    certificate.lifecycleState = "review";
    await certificate.save();

    return sendSuccess(c, 200, "Certificate updated successfully", certificate);
  } catch (error) {
    return sendError(c, 500, "Error updating certificate", error);
  }
};

const deleteCertificate = async (c: Context) => {
  try {
    const { id } = c.req.param();
    const certificate = await Certificate.findById(id);

    if (!certificate) {
      return sendError(c, 404, "Certificate not found", []);
    }

    // Delete the associated file if it exists
    const user = c.get("user") as Token;

    if (certificate.uploadType === "file" && certificate.storageObject) {
      await tryDeleteObject(certificate.storageObject.toString(), user._id);
    } else if (certificate.uploadType === "file" && certificate.url) {
      const filePath = path.join(__dirname, "..", certificate.url);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }

    await Certificate.deleteOne({ _id: new ObjectId(id) });

    return sendSuccess(c, 200, "Certificate deleted successfully", []);
  } catch (error) {
    return sendError(c, 500, "Error deleting certificate", error);
  }
};

const downloadCertificate = async (c: Context) => {
  try {
    const { id } = c.req.param();
    const certificate = await Certificate.findById(id);

    if (!certificate) {
      return sendError(c, 404, "Certificate not found", null);
    }

    if (
      (!certificate.url && !certificate.storageObject) ||
      certificate.uploadType !== "file"
    ) {
      return sendError(
        c,
        400,
        "Invalid certificate type file available for download",
        null
      );
    }

    if (certificate.storageObject) {
      const downloadUrl = await getSignedDownloadUrl(
        certificate.storageObject.toString()
      );
      return c.redirect(downloadUrl, 302);
    }

    const filePath = path.join(__dirname, "..", certificate.url);

    if (!fs.existsSync(filePath)) {
      return sendError(c, 404, "File not found", null);
    }

    // Read file and set appropriate headers
    const file = fs.readFileSync(filePath);
    const fileExt = path.extname(filePath).toLowerCase();

    let contentType = "application/octet-stream";
    switch (fileExt) {
      case ".pdf":
        contentType = "application/pdf";
        break;
      case ".jpg":
      case ".jpeg":
        contentType = "image/jpeg";
        break;
      case ".png":
        contentType = "image/png";
        break;
    }

    // Set response headers
    c.header("Content-Type", contentType);
    c.header(
      "Content-Disposition",
      `attachment; filename="${certificate._id}${fileExt}"`
    );

    // Convert Buffer to ArrayBuffer for Hono context
    return c.body(new Uint8Array(file).buffer);
  } catch (error) {
    return sendError(c, 500, "Error downloading file", error);
  }
};

const commentOnCertificate = async (c: Context) => {
  try {
    const { id } = c.req.param();
    const { comment } = await c.req.json();
    const certificate = await Certificate.findById(id);

    if (!certificate) {
      return sendError(c, 404, "Certificate not found", []);
    }

    certificate.comments.push(comment);
    await certificate.save();

    return sendSuccess(c, 200, "Comment added successfully", certificate);
  } catch (error) {
    return sendError(c, 500, "Error adding comment", error);
  }
};

const getStudentCertificates = async (c: Context) => {
  try {
    const certificates = await Certificate.find()
      .populate("user")
      .populate("comments.user")
      .lean();

    if (!certificates) {
      return sendSuccess(c, 200, "No certificates found", []);
    }

    const studentCertificates = certificates.filter(
      (certificate: any) => (certificate.user as User)?.role === "S"
    );

    return sendSuccess(
      c,
      200,
      "Certificates fetched successfully",
      studentCertificates
    );
  } catch (error) {
    return sendError(c, 500, "Error fetching certificates", error);
  }
};

const getFacultyCertificates = async (c: Context) => {
  try {
    const certificates = await Certificate.find().populate("user").lean();

    if (!certificates) {
      return sendSuccess(c, 200, "No certificates found", []);
    }

    const facultyCertificates = certificates.filter(
      (certificate: any) => (certificate.user as User)?.role === "F"
    );

    return sendSuccess(
      c,
      200,
      "Certificates fetched successfully",
      facultyCertificates
    );
  } catch (error) {
    return sendError(c, 500, "Error fetching certificates", error);
  }
};

const getHouseCertificates = async (c: Context) => {
  try {
    const { id } = c.req.param();
    const house = await House.findById(id);
    if (!house) {
      return sendError(c, 404, "House not found", null);
    }

    const members = house.members;

    const certificates = await Certificate.find({ user: { $in: members } })
      .populate("user")
      .lean();

    if (!certificates) {
      return sendSuccess(c, 200, "No certificates found", []);
    }

    return sendSuccess(
      c,
      200,
      "Certificates fetched successfully",
      certificates
    );
  } catch (error) {
    return sendError(c, 500, "Error fetching certificates", error);
  }
};

const getHouseAcceptedCertificates = async (c: Context) => {
  try {
    const { id } = c.req.param();
    const house = await House.findById(id);
    if (!house) {
      return sendError(c, 404, "House not found", null);
    }

    const members = house.members;

    const certificates = await Certificate.find({
      user: { $in: members },
      status: "approved",
    })
      .populate("user")
      .lean();

    if (!certificates) {
      return sendSuccess(c, 200, "No certificates found", []);
    }

    return sendSuccess(
      c,
      200,
      "Certificates fetched successfully",
      certificates
    );
  } catch (error) {
    return sendError(c, 500, "Error fetching certificates", error);
  }
};

const getHousePendingCertificates = async (c: Context) => {
  try {
    const { id } = c.req.param();
    const house = await House.findById(id);
    if (!house) {
      return sendError(c, 404, "House not found", null);
    }

    const members = house.members;

    const certificates = await Certificate.find({
      user: { $in: members },
      status: "pending",
    })
      .populate("user")
      .lean();

    if (!certificates) {
      return sendSuccess(c, 200, "No certificates found", []);
    }

    return sendSuccess(
      c,
      200,
      "Certificates fetched successfully",
      certificates
    );
  } catch (error) {
    return sendError(c, 500, "Error fetching certificates", error);
  }
};

const getHouseRejectedCertificates = async (c: Context) => {
  try {
    const { id } = c.req.param();
    const house = await House.findById(id);
    if (!house) {
      return sendError(c, 404, "House not found", null);
    }

    const members = house.members;

    const certificates = await Certificate.find({
      user: { $in: members },
      status: "rejected",
    })
      .populate("user")
      .lean();

    if (!certificates) {
      return sendSuccess(c, 200, "No certificates found", []);
    }

    return sendSuccess(
      c,
      200,
      "Certificates fetched successfully",
      certificates
    );
  } catch (error) {
    return sendError(c, 500, "Error fetching certificates", error);
  }
};

const acceptCertificate = async (c: Context) => {
  try {
    const { id } = c.req.param();
    const certificate = await Certificate.findById(id);
    if (!certificate) {
      return sendError(c, 404, "Certificate not found", null);
    }

    const user = await UserModel.findById(certificate.user);
    if (!user) {
      return sendError(c, 404, "User not found", null);
    }

    certificate.status = "approved";
    certificate.lifecycleState = "issued";
    certificate.issuedAt = certificate.issuedAt || new Date();
    certificate.verificationCode =
      certificate.verificationCode || generateVerificationCode();

    if (user?.role === "S") {
      certificate.earnedXp = 10;

      const newPoints = {
        certificateId: certificate._id,
        userId: user._id,
        points: 10,
      };

      await House.updateOne(
        { members: user._id },
        { $push: { points: newPoints } }
      );
    }

    await certificate.save();
    await recordAuditEvent(c, {
      action: "certificate.issued",
      entityType: "certificate",
      entityId: certificate._id.toString(),
      summary: `Issued certificate ${certificate.name}`,
      metadata: {
        status: certificate.status,
        lifecycleState: certificate.lifecycleState,
        verificationCode: certificate.verificationCode,
      },
    });

    return sendSuccess(
      c,
      200,
      "Certificate accepted successfully",
      certificate
    );
  } catch (error) {
    return sendError(c, 500, "Error accepting certificate", error);
  }
};

const rejectCertificate = async (c: Context) => {
  try {
    const { id } = c.req.param();
    const certificate = await Certificate.findById(id);
    if (!certificate) {
      return sendError(c, 404, "Certificate not found", null);
    }

    certificate.status = "rejected";
    certificate.lifecycleState = "revoked";
    certificate.revokedAt = certificate.revokedAt || new Date();
    await certificate.save();
    await recordAuditEvent(c, {
      action: "certificate.revoked",
      entityType: "certificate",
      entityId: certificate._id.toString(),
      summary: `Rejected certificate ${certificate.name}`,
      metadata: {
        status: certificate.status,
        lifecycleState: certificate.lifecycleState,
      },
    });

    return sendSuccess(
      c,
      200,
      "Certificate rejected successfully",
      certificate
    );
  } catch (error) {
    return sendError(c, 500, "Error rejecting certificate", error);
  }
};

const transitionCertificateLifecycle = async (c: Context) => {
  try {
    const { id } = c.req.param();
    const { lifecycleState, comment } = await c.req.json();

    if (!lifecycleStates.includes(lifecycleState)) {
      return sendError(c, 400, "Unsupported lifecycle state", null);
    }

    const certificate = await Certificate.findById(id);
    if (!certificate) {
      return sendError(c, 404, "Certificate not found", null);
    }

    const previousState =
      certificate.lifecycleState || getLifecycleStateFromStatus(certificate.status);

    if (terminalLifecycleStates.has(previousState) && previousState !== lifecycleState) {
      return sendError(
        c,
        409,
        `Certificate is already ${previousState}; create a new version to continue`,
        null
      );
    }

    certificate.lifecycleState = lifecycleState;

    if (lifecycleState === "issued") {
      certificate.status = "approved";
      certificate.issuedAt = certificate.issuedAt || new Date();
      certificate.verificationCode =
        certificate.verificationCode || generateVerificationCode();
    }

    if (lifecycleState === "verified") {
      certificate.status = "approved";
      certificate.verifiedAt = new Date();
      certificate.issuedAt = certificate.issuedAt || new Date();
      certificate.verificationCode =
        certificate.verificationCode || generateVerificationCode();
    }

    if (lifecycleState === "revoked") {
      certificate.status = "rejected";
      certificate.revokedAt = new Date();
    }

    if (lifecycleState === "archived") {
      certificate.archivedAt = new Date();
    }

    if (["draft", "review", "approval"].includes(lifecycleState)) {
      certificate.status = "pending";
    }

    await certificate.save();
    await recordAuditEvent(c, {
      action: "certificate.lifecycle.transition",
      entityType: "certificate",
      entityId: certificate._id.toString(),
      summary: `Moved certificate ${certificate.name} from ${previousState} to ${lifecycleState}`,
      metadata: {
        previousState,
        lifecycleState,
        status: certificate.status,
        comment,
      },
    });

    return sendSuccess(c, 200, "Certificate lifecycle updated", certificate);
  } catch (error) {
    return sendError(c, 500, "Error updating certificate lifecycle", error);
  }
};

const verifyCertificate = async (c: Context) => {
  try {
    const { code } = c.req.param();
    const certificate = await Certificate.findOne({
      verificationCode: String(code || "").trim().toUpperCase(),
    })
      .populate("user")
      .lean();

    if (!certificate) {
      await recordAuditEvent(c, {
        action: "certificate.verify.failed",
        entityType: "certificate",
        entityId: String(code || "unknown"),
        summary: "Certificate verification failed",
        metadata: { code },
      });
      return sendError(c, 404, "Certificate verification code not found", null);
    }

    if ((certificate as any).lifecycleState === "revoked") {
      return sendError(c, 410, "Certificate has been revoked", {
        certificate,
      });
    }

    await Certificate.updateOne(
      { _id: certificate._id },
      {
        $set: {
          lifecycleState: "verified",
          verifiedAt: new Date(),
          status: "approved",
        },
      }
    );

    await recordAuditEvent(c, {
      action: "certificate.verified",
      entityType: "certificate",
      entityId: certificate._id.toString(),
      summary: `Verified certificate ${certificate.name}`,
      metadata: { code },
    });

    return sendSuccess(c, 200, "Certificate verified", {
      ...certificate,
      lifecycleState: "verified",
    });
  } catch (error) {
    return sendError(c, 500, "Error verifying certificate", error);
  }
};

// Type guard functions
function isCertificateType(value: string): value is CertificateType {
  return ["external", "internal", "event"].includes(value);
}

function isCertificateLevel(value: string): value is CertificateLevel {
  return ["beginner", "intermediate", "advanced", "Department"].includes(value);
}

function isUploadType(value: string): value is UploadType {
  return ["url", "print", "file"].includes(value);
}

export default {
  getCertificates,
  getCertificateById,
  getCertificatesByUserId,
  createCertificate,
  updateCertificate,
  deleteCertificate,
  downloadCertificate,
  getStudentCertificates,
  getFacultyCertificates,
  commentOnCertificate,
  getHouseCertificates,
  getHouseAcceptedCertificates,
  getHousePendingCertificates,
  getHouseRejectedCertificates,
  acceptCertificate,
  rejectCertificate,
  transitionCertificateLifecycle,
  verifyCertificate,
};

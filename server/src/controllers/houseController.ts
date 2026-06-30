import House from "../models/House.js";
import User from "../models/User.js";
import type { Context } from "hono";
import { sendError, sendSuccess } from "../utils/sendResponse.js";
import fs from "fs";
import path from "path";
import { type Token } from "@shared-types/Token.js";
import {
  getSignedDownloadUrl,
  tryDeleteObject,
  uploadObject,
} from "../services/storage/objectStorage.js";

// Define storage path for logos and banners
const __dirname = path.resolve();

export const getHouse = async (c: Context) => {
  const { id } = c.req.param();
  console.log(id);
  try {
    const house = await House.findById(id)
      .populate("members")
      .populate("facultyCordinator")
      .populate("studentCordinator")
      .populate("points.certificateId")
      .lean();

    if (!house) {
      return sendError(c, 404, "House not found");
    }

    if (house) {
      return sendSuccess(c, 200, "House found", {
        house,
      });
    } else {
      return sendError(c, 404, "House not found");
    }
  } catch (err) {
    console.log(err);
    return sendError(c, 500, "Error fetching house");
  }
};

export const updateHouse = async (c: Context) => {
  const { id } = c.req.param();
  const { house } = await c.req.json();

  try {
    await House.updateOne(
      { _id: id },
      {
        $set: {
          name: house.name,
          desc: house.desc,
          abstract: house.abstract,
          color: house.color,
          facultyCordinator: house.facultyCordinator,
          studentCordinator: house.studentCordinator,
          members: house.members,
          social: house.social,
        },
      }
    );
    return sendSuccess(c, 200, "House updated successfully");
  } catch (error) {
    return sendError(c, 500, "Error updating house");
  }
};

export const getAllHouses = async (c: Context) => {
  try {
    const houses = await House.find({});
    return sendSuccess(c, 200, "Houses found", houses);
  } catch (error) {
    return sendError(c, 500, "Error fetching houses");
  }
};

export const removeMember = async (c: Context) => {
  const { id } = c.req.param();
  const { mid } = await c.req.json();

  console.log(id, mid);

  const house = await House.findById(id);
  if (!house) return sendError(c, 404, "House not found");

  try {
    await House.updateOne({ _id: id }, { $pull: { members: mid } });
    await User.updateOne({ _id: mid }, { $set: { house: null } });
    return sendSuccess(c, 200, "Member removed successfully");
  } catch (error) {
    console.log(error);
    return sendError(c, 500, "Error removing member");
  }
};

// Ensure certificates directory exists
const logoPath = path.join(__dirname, "src", "static", "houses", "logos");
if (!fs.existsSync(logoPath)) {
  fs.mkdirSync(logoPath, { recursive: true });
}

const bannerPath = path.join(__dirname, "src", "static", "houses", "banners");
if (!fs.existsSync(bannerPath)) {
  fs.mkdirSync(bannerPath, { recursive: true });
}

export const uploadLogo = async (c: Context) => {
  const houseId = c.req.param("id");
  const user = c.get("user") as Token;
  if (!user._id) return sendError(c, 401, "Unauthorized");

  const formData = await c.req.parseBody();
  const image: File = formData["image"] as File;

  const house = await House.findById(houseId);
  if (!house) return sendError(c, 404, "House not found");
  if (!image) return sendError(c, 400, "Image is required");

  try {
    const arrayBuffer = await image.arrayBuffer();
    if (house.logoStorageObject) {
      await tryDeleteObject(house.logoStorageObject.toString(), user._id);
    }

    const storedObject = await uploadObject({
      purpose: "house-logo",
      ownerType: "house",
      ownerId: houseId,
      originalName: image.name,
      contentType: image.type,
      size: image.size,
      uploadedBy: user._id,
      body: Buffer.from(arrayBuffer),
      metadata: { houseId },
    });

    await House.updateOne(
      { _id: houseId },
      {
        $set: {
          logo: `storage://${storedObject._id.toString()}`,
          logoStorageObject: storedObject._id,
          logoStorageKey: storedObject.key,
        },
      }
    );

    return sendSuccess(c, 200, "Logo updated successfully");
  } catch (error) {
    console.log(error);
    return sendError(c, 500, "Error updating logo");
  }
};

export const uploadBanner = async (c: Context) => {
  const houseId = c.req.param("id");
  const user = c.get("user") as Token;
  if (!user._id) return sendError(c, 401, "Unauthorized");

  const formData = await c.req.parseBody();
  const image: File = formData["image"] as File;

  const house = await House.findById(houseId);
  if (!house) return sendError(c, 404, "House not found");
  if (!image) return sendError(c, 400, "Image is required");

  try {
    const arrayBuffer = await image.arrayBuffer();
    if (house.bannerStorageObject) {
      await tryDeleteObject(house.bannerStorageObject.toString(), user._id);
    }

    const storedObject = await uploadObject({
      purpose: "house-banner",
      ownerType: "house",
      ownerId: houseId,
      originalName: image.name,
      contentType: image.type,
      size: image.size,
      uploadedBy: user._id,
      body: Buffer.from(arrayBuffer),
      metadata: { houseId },
    });

    await House.updateOne(
      { _id: houseId },
      {
        $set: {
          banner: `storage://${storedObject._id.toString()}`,
          bannerStorageObject: storedObject._id,
          bannerStorageKey: storedObject.key,
        },
      }
    );

    return sendSuccess(c, 200, "Banner updated successfully");
  } catch (error) {
    console.log(error);
    return sendError(c, 500, "Error updating banner");
  }
};

export const getLogoDownloadUrl = async (c: Context) => {
  const houseId = c.req.param("id");

  try {
    const house = await House.findById(houseId);
    if (!house?.logoStorageObject) {
      return sendError(c, 404, "Logo not found");
    }

    const downloadUrl = await getSignedDownloadUrl(
      house.logoStorageObject.toString()
    );
    return sendSuccess(c, 200, "Logo download URL created", { downloadUrl });
  } catch (error) {
    return sendError(c, 500, "Error creating logo download URL", error);
  }
};

export const getBannerDownloadUrl = async (c: Context) => {
  const houseId = c.req.param("id");

  try {
    const house = await House.findById(houseId);
    if (!house?.bannerStorageObject) {
      return sendError(c, 404, "Banner not found");
    }

    const downloadUrl = await getSignedDownloadUrl(
      house.bannerStorageObject.toString()
    );
    return sendSuccess(c, 200, "Banner download URL created", { downloadUrl });
  } catch (error) {
    return sendError(c, 500, "Error creating banner download URL", error);
  }
};

export const addMember = async (c: Context) => {
  const { id } = c.req.param();
  const { _id } = await c.req.json();

  const house = await House.findById(id);
  if (!house) return sendError(c, 404, "House not found");

  try {
    await House.updateOne({ _id: id }, { $push: { members: _id } });
    await User.updateOne({ _id: _id }, { $set: { house: id } });
    return sendSuccess(c, 200, "Member added successfully");
  } catch (error) {
    console.log(error);
    return sendError(c, 500, "Error adding member");
  }
};

import { constants, createReadStream } from "node:fs";
import { copyFile, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client
} from "@aws-sdk/client-s3";
import { ApiError } from "../middleware/errorHandler.js";

const serverRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const validKey = (key) =>
  typeof key === "string" &&
  key.length > 0 &&
  key.length <= 500 &&
  !key.includes("\\") &&
  !key.split("/").includes("..") &&
  !isAbsolute(key);

function getLocalPath(key) {
  if (!validKey(key)) throw new ApiError(400, "Invalid media reference.");
  const root = resolve(process.env.MEDIA_STORAGE_DIR || resolve(serverRoot, "var", "media"));
  const filePath = resolve(root, key);
  const pathFromRoot = relative(root, filePath);
  if (!pathFromRoot || pathFromRoot.startsWith(`..${sep}`) || pathFromRoot === "..") {
    throw new ApiError(400, "Invalid media reference.");
  }
  return filePath;
}

function getS3Config() {
  const bucket = process.env.S3_BUCKET?.trim();
  if (!bucket) throw new ApiError(503, "S3 media storage is not configured.");

  const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim();
  if (Boolean(accessKeyId) !== Boolean(secretAccessKey)) {
    throw new ApiError(500, "S3 media storage credentials are incomplete.");
  }

  return {
    bucket,
    endpoint: process.env.S3_ENDPOINT?.trim() || undefined,
    region: process.env.S3_REGION?.trim() || "us-east-1",
    credentials: accessKeyId ? { accessKeyId, secretAccessKey } : undefined
  };
}

let s3Client;

function getS3Client(config) {
  if (!s3Client) {
    s3Client = new S3Client({
      region: config.region,
      endpoint: config.endpoint,
      forcePathStyle: Boolean(config.endpoint),
      credentials: config.credentials
    });
  }
  return s3Client;
}

function getProvider() {
  const provider = process.env.MEDIA_STORAGE_PROVIDER || "local";
  if (provider !== "local" && provider !== "s3") {
    throw new ApiError(500, "MEDIA_STORAGE_PROVIDER must be local or s3.");
  }
  return provider;
}

export async function putMedia(key, body, contentType) {
  if (!validKey(key)) throw new ApiError(400, "Invalid media reference.");
  const provider = getProvider();
  if (!Buffer.isBuffer(body) || body.length === 0) {
    throw new ApiError(502, "Generated media was empty.");
  }

  if (provider === "local") {
    const filePath = getLocalPath(key);
    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(filePath, body, { flag: "wx" });
    return;
  }

  const config = getS3Config();
  await getS3Client(config).send(new PutObjectCommand({
    Bucket: config.bucket,
    Key: key,
    Body: body,
    ContentType: contentType
  }));
}

export async function getMedia(key) {
  if (!validKey(key)) throw new ApiError(400, "Invalid media reference.");
  if (getProvider() === "local") {
    try {
      return await readFile(getLocalPath(key));
    } catch (error) {
      if (error.code === "ENOENT") throw new ApiError(404, "Audio reply not found.");
      throw error;
    }
  }

  const config = getS3Config();
  try {
    const result = await getS3Client(config).send(new GetObjectCommand({
      Bucket: config.bucket,
      Key: key
    }));
    if (!result.Body) throw new ApiError(404, "Audio reply not found.");
    return Buffer.from(await result.Body.transformToByteArray());
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error.name === "NoSuchKey" || error.$metadata?.httpStatusCode === 404) {
      throw new ApiError(404, "Audio reply not found.");
    }
    throw error;
  }
}

export async function putMediaFile(key, filePath, contentType) {
  if (!validKey(key)) throw new ApiError(400, "Invalid media reference.");
  const provider = getProvider();
  const fileInfo = await stat(filePath);
  if (!fileInfo.isFile() || fileInfo.size === 0) {
    throw new ApiError(502, "Generated media was empty.");
  }

  if (provider === "local") {
    const destination = getLocalPath(key);
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(filePath, destination, constants.COPYFILE_EXCL);
    return fileInfo.size;
  }

  const config = getS3Config();
  await getS3Client(config).send(new PutObjectCommand({
    Bucket: config.bucket,
    Key: key,
    Body: createReadStream(filePath),
    ContentLength: fileInfo.size,
    ContentType: contentType
  }));
  return fileInfo.size;
}

export async function getMediaStream(key) {
  if (!validKey(key)) throw new ApiError(400, "Invalid media reference.");
  if (getProvider() === "local") {
    const filePath = getLocalPath(key);
    try {
      const fileInfo = await stat(filePath);
      return {
        stream: createReadStream(filePath),
        sizeBytes: fileInfo.size
      };
    } catch (error) {
      if (error.code === "ENOENT") throw new ApiError(404, "Video not found.");
      throw error;
    }
  }

  const config = getS3Config();
  try {
    const result = await getS3Client(config).send(new GetObjectCommand({
      Bucket: config.bucket,
      Key: key
    }));
    if (!result.Body) throw new ApiError(404, "Video not found.");
    return {
      stream: result.Body,
      sizeBytes: result.ContentLength
    };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error.name === "NoSuchKey" || error.$metadata?.httpStatusCode === 404) {
      throw new ApiError(404, "Video not found.");
    }
    throw error;
  }
}

export async function deleteMedia(key) {
  if (!validKey(key)) throw new ApiError(400, "Invalid media reference.");
  if (getProvider() === "local") {
    try {
      await rm(getLocalPath(key), { force: true });
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    return;
  }

  const config = getS3Config();
  await getS3Client(config).send(new DeleteObjectCommand({
    Bucket: config.bucket,
    Key: key
  }));
}

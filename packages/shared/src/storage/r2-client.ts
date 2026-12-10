import crypto from "node:crypto";
import { Readable } from "node:stream";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export interface StorageClient {
  putObject(
    key: string,
    body: Buffer | Uint8Array | string,
    contentType?: string,
    expectedContentMd5?: string
  ): Promise<{ contentMd5: string; byteLength: number }>;
  putStream(
    key: string,
    stream: Readable,
    contentType?: string,
    expectedContentMd5?: string
  ): Promise<{ contentMd5: string; byteLength: number }>;
  getObjectBuffer(key: string): Promise<Buffer>;
  getObjectStream(key: string): Promise<Readable>;
  deleteObject(key: string): Promise<void>;
  getPresignedReadUrl(key: string, expiresInSeconds?: number): Promise<string>;
  getPresignedPutUrl(key: string, expiresInSeconds?: number): Promise<string>;
}

export interface R2Config {
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  region?: string;
  s3Client?: S3Client;
}

export function computeContentMd5Base64(data: Buffer | Uint8Array | string): string {
  const buf = typeof data === "string" ? Buffer.from(data, "utf8") : Buffer.from(data);
  return crypto.createHash("md5").update(buf).digest("base64");
}

export class R2StorageClient implements StorageClient {
  private readonly client: S3Client;
  private readonly bucketName: string;

  constructor(config: R2Config) {
    this.bucketName = config.bucketName;
    this.client =
      config.s3Client ??
      new S3Client({
        region: config.region ?? "auto",
        endpoint: config.endpoint,
        credentials: {
          accessKeyId: config.accessKeyId,
          secretAccessKey: config.secretAccessKey,
        },
      });
  }

  async putObject(
    key: string,
    body: Buffer | Uint8Array | string,
    contentType = "application/octet-stream",
    expectedContentMd5?: string
  ): Promise<{ contentMd5: string; byteLength: number }> {
    const buf = typeof body === "string" ? Buffer.from(body, "utf8") : Buffer.from(body);
    const actualMd5 = computeContentMd5Base64(buf);

    if (expectedContentMd5 && expectedContentMd5 !== actualMd5) {
      throw new Error(
        `ERR_CONTENT_MD5_MISMATCH: expected ${expectedContentMd5}, computed ${actualMd5}`
      );
    }

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucketName,
        Key: key,
        Body: buf,
        ContentType: contentType,
        ContentMD5: actualMd5,
      })
    );

    return { contentMd5: actualMd5, byteLength: buf.byteLength };
  }

  async putStream(
    key: string,
    stream: Readable,
    contentType = "application/octet-stream",
    expectedContentMd5?: string
  ): Promise<{ contentMd5: string; byteLength: number }> {
    const chunks: Buffer[] = [];
    const md5Hash = crypto.createHash("md5");
    let byteLength = 0;

    for await (const chunk of stream) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      md5Hash.update(buf);
      byteLength += buf.byteLength;
      chunks.push(buf);
    }

    const actualMd5 = md5Hash.digest("base64");
    if (expectedContentMd5 && expectedContentMd5 !== actualMd5) {
      throw new Error(
        `ERR_CONTENT_MD5_MISMATCH: expected ${expectedContentMd5}, computed ${actualMd5}`
      );
    }

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucketName,
        Key: key,
        Body: Buffer.concat(chunks),
        ContentType: contentType,
        ContentMD5: actualMd5,
      })
    );

    return { contentMd5: actualMd5, byteLength };
  }

  async getObjectBuffer(key: string): Promise<Buffer> {
    const res = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucketName,
        Key: key,
      })
    );
    if (!res.Body) {
      throw new Error(`R2_OBJECT_EMPTY:${key}`);
    }
    const bytes = await res.Body.transformToByteArray();
    return Buffer.from(bytes);
  }

  async getObjectStream(key: string): Promise<Readable> {
    const res = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucketName,
        Key: key,
      })
    );
    if (!res.Body) {
      throw new Error(`R2_OBJECT_EMPTY:${key}`);
    }
    if (res.Body instanceof Readable) {
      return res.Body;
    }
    const bytes = await res.Body.transformToByteArray();
    return Readable.from(Buffer.from(bytes));
  }

  async deleteObject(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucketName,
        Key: key,
      })
    );
  }

  async getPresignedReadUrl(key: string, expiresInSeconds = 300): Promise<string> {
    const boundedTtl = Math.min(Math.max(10, expiresInSeconds), 3600);
    const cmd = new GetObjectCommand({
      Bucket: this.bucketName,
      Key: key,
    });
    return getSignedUrl(this.client, cmd, { expiresIn: boundedTtl });
  }

  async getPresignedPutUrl(key: string, expiresInSeconds = 300): Promise<string> {
    const boundedTtl = Math.min(Math.max(10, expiresInSeconds), 3600);
    const cmd = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: key,
    });
    return getSignedUrl(this.client, cmd, { expiresIn: boundedTtl });
  }
}

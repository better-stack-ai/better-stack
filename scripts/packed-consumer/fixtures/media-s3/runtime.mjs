import "./media-runtime.mjs";
import assert from "node:assert/strict";
import { S3Client } from "@aws-sdk/client-s3";
import {
	privateS3Adapter,
	s3Adapter,
} from "@btst/plugin-media/api/adapters/s3";

const adapter = s3Adapter({
	bucket: "media",
	region: "us-east-1",
	accessKeyId: "fixture-key",
	secretAccessKey: "fixture-secret",
	endpoint: "https://storage.example.test",
	publicBaseUrl: "https://assets.example.test",
});
const token = await adapter.generateUploadToken({
	filename: "photo.jpg",
	mimeType: "image/jpeg",
	size: 5,
});
assert.equal(token.type, "presigned-url");
assert.equal(
	new URL(token.payload.uploadUrl).origin,
	"https://storage.example.test",
);
assert.ok(new URL(token.payload.uploadUrl).searchParams.has("X-Amz-Signature"));
assert.match(token.payload.publicUrl, /^https:\/\/assets\.example\.test\//);

// Observe what the installed SDK actually sends, after serialization and signing.
const headers = [];
const intercepted = new Error("Request intercepted");
const client = new S3Client({
	region: "us-east-1",
	credentials: {
		accessKeyId: "fixture-key",
		secretAccessKey: "fixture-secret",
	},
	maxAttempts: 1,
	requestHandler: {
		async handle(request) {
			headers.push(request.headers["if-none-match"]);
			throw intercepted;
		},
	},
});
// Reproduce a serializer that ignores the destination condition on COPY.
client.middlewareStack.add(
	(next) => (args) => {
		if (args.request.headers["x-amz-copy-source"])
			args.request.headers["if-none-match"] = undefined;
		return next(args);
	},
	{ step: "build", priority: "high" },
);
try {
	const storage = await privateS3Adapter({ client, bucket: "media" });
	await assert.rejects(
		storage.put("source", {
			body: new Uint8Array([1]),
			length: 1,
			contentType: "image/png",
			checksumSHA256: "hash",
		}),
		intercepted,
	);
	await assert.rejects(storage.copy("source", "destination"), intercepted);
	assert.deepEqual(headers, ["*", "*"]);
} finally {
	client.destroy();
}

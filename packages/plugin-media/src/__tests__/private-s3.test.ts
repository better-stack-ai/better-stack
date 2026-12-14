import { S3Client } from "@aws-sdk/client-s3";
import { expect, it, vi } from "vitest";
import { InvalidObjectKeyError, privateS3Adapter } from "../api/adapters/s3";

it("scopes immutable writes, byte ranges and deletes to one private prefix", async () => {
	const client = new S3Client({ region: "us-east-1" });
	const send = vi.spyOn(client, "send").mockResolvedValue({});
	try {
		const storage = await privateS3Adapter({
			client,
			bucket: "files",
			prefix: "teams/one/",
		});
		const body = new Uint8Array([1, 2]);
		await storage.put("one", {
			body,
			length: 2,
			contentType: "image/png",
			checksumSHA256: "hash",
		});
		await storage.copy("one", "two");
		const signal = new AbortController().signal;
		await storage.head("two", signal);
		await storage.get("two", "bytes=0-1", signal);
		await storage.remove("one");
		expect(send.mock.calls.map(([command]) => command.input)).toEqual([
			{
				Bucket: "files",
				Key: "teams/one/one",
				Body: body,
				ContentLength: 2,
				ContentType: "image/png",
				ChecksumSHA256: "hash",
				IfNoneMatch: "*",
			},
			{
				Bucket: "files",
				Key: "teams/one/two",
				CopySource: "files/teams/one/one",
				IfNoneMatch: "*",
			},
			{ Bucket: "files", Key: "teams/one/two" },
			{ Bucket: "files", Key: "teams/one/two", Range: "bytes=0-1" },
			{ Bucket: "files", Key: "teams/one/one" },
		]);
		expect(send.mock.calls[3]?.[1]).toEqual({ abortSignal: signal });
		await expect(storage.copy("one", "../other")).rejects.toThrow(
			InvalidObjectKeyError,
		);
		await expect(storage.remove("%2e%2e/two")).rejects.toThrow(
			InvalidObjectKeyError,
		);
		expect(send).toHaveBeenCalledTimes(5);
	} finally {
		client.destroy();
	}
});

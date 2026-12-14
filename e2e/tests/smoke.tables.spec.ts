import { expect, test } from "@playwright/test";
import { mockAuthHeaders } from "./helpers/mock-auth";

test("Tables requires both an administrator session and project access", async ({
	request,
}) => {
	const owner = "admin-tables";
	const path = `/api/data/tables?projectId=${owner}`;
	const headers = mockAuthHeaders(owner);
	expect((await request.get(path)).status()).toBe(401);
	const member = await request.get("/api/data/tables?projectId=member", {
		headers: mockAuthHeaders("member"),
	});
	expect(member.status()).toBe(403);
	const other = await request.get("/api/data/tables?projectId=other", {
		headers,
	});
	expect(other.status()).toBe(403);

	const own = await request.get(path, { headers });
	expect(own.status()).toBe(200);
	expect(await own.json()).toEqual([]);
	const write = await request.post("/api/data/tables", {
		headers,
		data: {
			projectId: owner,
			table: "Private",
			fields: { value: { type: "text" } },
		},
	});
	expect(write.status()).toBe(403);
});

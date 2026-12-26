import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import worker from "../src/index.ts";

const TEST_ENV: Env = {
	CORS_URL: "*",
	API_KEY: "test-mobile-api-key",
	SUPABASE_URL: "https://test.supabase.co",
	SUPABASE_SECRET_KEY: "test-supabase-secret",
};

const SAMPLE_PASSAGE = {
	id: "pas_coffee_01",
	topic_id: "daily_vibes",
	title: "Morning Routine at the Shop",
	level: "A2" as const,
	default_wpm: 105,
	description: "Opening a neighborhood cafe.",
	focus_skill: "Chunking",
	audio_url: "https://example.test/pas_coffee_01.wav",
	duration_sec: 32.8,
	total_words: 19,
	is_published: true,
	sentences: [
		{
			order: 1,
			text: "Every morning at six, I unlock the glass door.",
			translation: "Mỗi buổi sáng lúc sáu giờ, tôi mở khóa cửa kính.",
			word_count: 9,
			audio_url: "https://example.test/pas_coffee_01_sent_01.wav",
			duration_sec: 6.53,
		},
	],
};

function makeRequest(path: string, headers: Record<string, string> = {}, method = "GET") {
	return new Request(`https://shadowing-practice-api.workers.dev${path}`, {
		method,
		headers,
	});
}

describe("Shadowing Practice Cloudflare Worker", () => {
	beforeEach(() => {
		vi.restoreAllMocks();
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("returns 200 on /health via Workers runtime without requiring x-api-key", async () => {
		const res = await exports.default.fetch("https://shadowing-practice-api.workers.dev/health");
		expect(res.status).toBe(200);
		const body = await res.json<{
			statusCode: string;
			message: string;
			data: { timestamp: string };
		}>();
		expect(body.statusCode).toBe("10000");
		expect(body.message).toBe("Success");
		expect(body.data.timestamp).toBeTruthy();
	});

	it("handles CORS OPTIONS preflight with 200", async () => {
		const res = await worker.fetch(makeRequest("/v1/shadowing/topics", {}, "OPTIONS"), TEST_ENV);
		expect(res.status).toBe(200);
		expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
	});

	it("rejects missing or invalid x-api-key", async () => {
		const missing = await worker.fetch(makeRequest("/v1/shadowing/topics"), TEST_ENV);
		expect(missing.status).toBe(400);

		const invalid = await worker.fetch(
			makeRequest("/v1/shadowing/topics", { "x-api-key": "wrong-key" }),
			TEST_ENV,
		);
		expect(invalid.status).toBe(403);
	});

	it("counts published passages and retains active topics with zero passages", async () => {
		const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
			Response.json([
				{
					id: "daily_vibes",
					title: "Daily Vibes",
					title_vi: "Nhịp sống",
					description: "Coffee culture",
					icon: "coffee",
					order: 1,
					is_active: true,
					passages: [{ count: 4 }],
				},
				{
					id: "empty_topic",
					title: "Empty",
					title_vi: "Trống",
					description: "No passages",
					icon: "book",
					order: 2,
					is_active: true,
					passages: [],
				},
			]),
		);

		const res = await worker.fetch(
			makeRequest("/v1/shadowing/topics", { "x-api-key": TEST_ENV.API_KEY }),
			TEST_ENV,
		);
		expect(res.status).toBe(200);
		const body = await res.json<{
			statusCode: string;
			data: Array<{ id: string; passage_count: number }>;
		}>();
		expect(body.statusCode).toBe("10000");
		expect(body.data.map((t) => t.passage_count)).toEqual([4, 0]);

		const params = new URL(String(fetchSpy.mock.calls[0][0])).searchParams;
		expect(params.get("is_active")).toBe("eq.true");
		expect(params.get("passages.is_published")).toBe("eq.true");
	});

	it("serves passage list and detail with audio metadata and supports /shadowing alias", async () => {
		const fetchSpy = vi
			.spyOn(globalThis, "fetch")
			.mockImplementation(async () => Response.json([SAMPLE_PASSAGE]));

		const listRes = await worker.fetch(
			makeRequest("/v1/shadowing/passages?topic_id=daily_vibes&level=A2", {
				"x-api-key": TEST_ENV.API_KEY,
			}),
			TEST_ENV,
		);
		expect(listRes.status).toBe(200);
		const listBody = await listRes.json<{ statusCode: string; data: Array<unknown> }>();
		expect(listBody.statusCode).toBe("10000");
		expect(listBody.data).toEqual([
			{ ...SAMPLE_PASSAGE, sentence_count: SAMPLE_PASSAGE.sentences.length },
		]);

		const listParams = new URL(String(fetchSpy.mock.calls[0][0])).searchParams;
		expect(listParams.get("topic_id")).toBe("eq.daily_vibes");
		expect(listParams.get("level")).toBe("eq.A2");
		expect(listParams.get("is_published")).toBe("eq.true");
		expect(listParams.get("sentences.order")).toBe("order.asc");

		const detailRes = await worker.fetch(
			makeRequest("/shadowing/passages/pas_coffee_01", {
				"x-api-key": TEST_ENV.API_KEY,
			}),
			TEST_ENV,
		);
		expect(detailRes.status).toBe(200);
		const detailBody = await detailRes.json<{ statusCode: string; data: unknown }>();
		expect(detailBody.data).toEqual(SAMPLE_PASSAGE);
	});

	it("returns 400 for invalid level and 404 for missing passage", async () => {
		const invalidLevel = await worker.fetch(
			makeRequest("/v1/shadowing/passages?level=INVALID", {
				"x-api-key": TEST_ENV.API_KEY,
			}),
			TEST_ENV,
		);
		expect(invalidLevel.status).toBe(400);

		vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json([]));
		const missing = await worker.fetch(
			makeRequest("/v1/shadowing/passages/does_not_exist", {
				"x-api-key": TEST_ENV.API_KEY,
			}),
			TEST_ENV,
		);
		expect(missing.status).toBe(404);
	});

	it("surfaces 500 when Supabase returns an upstream error", async () => {
		vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 503 }));
		const res = await worker.fetch(
			makeRequest("/v1/shadowing/topics", { "x-api-key": TEST_ENV.API_KEY }),
			TEST_ENV,
		);
		expect(res.status).toBe(500);
		const body = await res.json<{ statusCode: string; message: string }>();
		expect(body.statusCode).toBe("10001");
	});
});

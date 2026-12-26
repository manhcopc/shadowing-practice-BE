import type { PassageLevel } from "./supabase.ts";
import {
	CatalogUpstreamError,
	findAllActiveTopics,
	findPassageById,
	findPassageSummaries,
} from "./supabase.ts";

interface ApiSuccessBody<T> {
	statusCode: "10000";
	message: string;
	data: T;
}

interface ApiErrorBody {
	statusCode: "10001";
	message: string;
}

function isPassageLevel(value: string): value is PassageLevel {
	return value === "A1" || value === "A2" || value === "B1" || value === "B2" || value === "C1";
}

function corsHeaders(corsOrigin: string): HeadersInit {
	return {
		"Access-Control-Allow-Origin": corsOrigin || "*",
		"Access-Control-Allow-Methods": "GET, OPTIONS",
		"Access-Control-Allow-Headers": "Content-Type, x-api-key, Authorization",
	};
}

function successResponse<T>(message: string, data: T, corsOrigin: string): Response {
	const body: ApiSuccessBody<T> = { statusCode: "10000", message, data };
	return Response.json(body, {
		status: 200,
		headers: corsHeaders(corsOrigin),
	});
}

function errorResponse(status: number, message: string, corsOrigin: string): Response {
	const body: ApiErrorBody = { statusCode: "10001", message };
	return Response.json(body, {
		status,
		headers: corsHeaders(corsOrigin),
	});
}

async function verifySecret(provided: string, expected: string): Promise<boolean> {
	if (!provided || !expected) {
		return false;
	}
	const encoder = new TextEncoder();
	const [providedHash, expectedHash] = await Promise.all([
		crypto.subtle.digest("SHA-256", encoder.encode(provided)),
		crypto.subtle.digest("SHA-256", encoder.encode(expected)),
	]);
	const a = new Uint8Array(providedHash);
	const b = new Uint8Array(expectedHash);
	if (typeof crypto.subtle.timingSafeEqual === "function") {
		return crypto.subtle.timingSafeEqual(a, b);
	}
	let diff = 0;
	for (let i = 0; i < a.length; i++) {
		diff |= a[i] ^ b[i];
	}
	return diff === 0;
}

function stripShadowingPrefix(pathname: string): string | null {
	const normalized = pathname.replace(/\/+$/, "") || "/";
	if (normalized === "/v1/shadowing" || normalized.startsWith("/v1/shadowing/")) {
		return normalized.slice("/v1/shadowing".length) || "/";
	}
	if (normalized === "/shadowing" || normalized.startsWith("/shadowing/")) {
		return normalized.slice("/shadowing".length) || "/";
	}
	return null;
}

export async function handleRequest(request: Request, env: Env): Promise<Response> {
	const corsOrigin = env.CORS_URL || "*";
	const url = new URL(request.url);
	const pathname = url.pathname.replace(/\/+$/, "") || "/";

	if (request.method === "OPTIONS") {
		return new Response(null, { status: 200, headers: corsHeaders(corsOrigin) });
	}

	if (request.method !== "GET") {
		return errorResponse(404, "Not Found", corsOrigin);
	}

	if (pathname === "/health") {
		return successResponse("Success", { timestamp: new Date().toISOString() }, corsOrigin);
	}

	const subPath = stripShadowingPrefix(pathname);
	if (!subPath) {
		return errorResponse(404, "Not Found", corsOrigin);
	}

	const providedKey = request.headers.get("x-api-key")?.trim() ?? "";
	if (!providedKey) {
		return errorResponse(400, "API key is required", corsOrigin);
	}

	const keyValid = await verifySecret(providedKey, env.API_KEY ?? "");
	if (!keyValid) {
		return errorResponse(403, "Permission denied", corsOrigin);
	}

	const supabaseConfig = {
		url: env.SUPABASE_URL ?? "",
		secretKey: env.SUPABASE_SECRET_KEY ?? "",
	};

	try {
		if (subPath === "/topics") {
			const topics = await findAllActiveTopics(supabaseConfig);
			return successResponse("Topics fetched successfully", topics, corsOrigin);
		}

		if (subPath === "/passages") {
			const rawTopicId = url.searchParams.get("topic_id");
			const rawLevel = url.searchParams.get("level");

			let topicId: string | undefined;
			if (rawTopicId !== null) {
				topicId = rawTopicId.trim();
				if (!topicId) {
					return errorResponse(400, "Invalid topic_id parameter", corsOrigin);
				}
			}

			let level: PassageLevel | undefined;
			if (rawLevel !== null) {
				const trimmedLevel = rawLevel.trim();
				if (!isPassageLevel(trimmedLevel)) {
					return errorResponse(400, "Invalid level parameter", corsOrigin);
				}
				level = trimmedLevel;
			}

			const passages = await findPassageSummaries(supabaseConfig, {
				topicId,
				level,
			});
			return successResponse("Passages fetched successfully", passages, corsOrigin);
		}

		if (subPath.startsWith("/passages/")) {
			const rawId = subPath.slice("/passages/".length);
			if (!rawId || rawId.includes("/")) {
				return errorResponse(404, "Not Found", corsOrigin);
			}
			let passageId: string;
			try {
				passageId = decodeURIComponent(rawId).trim();
			} catch {
				return errorResponse(400, "Invalid passage ID", corsOrigin);
			}
			if (!passageId) {
				return errorResponse(400, "Passage ID is required", corsOrigin);
			}

			const passage = await findPassageById(supabaseConfig, passageId);
			if (!passage) {
				return errorResponse(404, "Passage not found", corsOrigin);
			}
			return successResponse("Passage detail fetched successfully", passage, corsOrigin);
		}

		return errorResponse(404, "Not Found", corsOrigin);
	} catch (error) {
		if (error instanceof CatalogUpstreamError) {
			return errorResponse(500, error.message, corsOrigin);
		}
		console.error(
			JSON.stringify({
				message: "unhandled worker error",
				path: pathname,
				error: error instanceof Error ? error.message : String(error),
			}),
		);
		return errorResponse(500, "Internal Error", corsOrigin);
	}
}

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		return handleRequest(request, env);
	},
} satisfies ExportedHandler<Env>;

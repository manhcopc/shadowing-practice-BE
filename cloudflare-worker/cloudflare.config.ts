import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "shadowing-practice-api",
		compatibilityDate: "2026-12-26",
		compatibilityFlags: ["nodejs_compat"],
		entrypoint,
		observability: {
			enabled: true,
			logs: { enabled: true },
			traces: { enabled: true, headSamplingRate: 0.05 },
			issues: { enabled: true },
		},
		env: {
			CORS_URL: bindings.text("*"),
			API_KEY: bindings.secret(),
			SUPABASE_URL: bindings.secret(),
			SUPABASE_SECRET_KEY: bindings.secret(),
		},
	},
});

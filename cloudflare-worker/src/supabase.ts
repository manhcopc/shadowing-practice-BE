export type PassageLevel = "A1" | "A2" | "B1" | "B2" | "C1";

export interface SentenceItem {
	order: number;
	text: string;
	translation: string;
	word_count: number;
	audio_url?: string;
	duration_sec?: number;
}

export interface Passage {
	id: string;
	topic_id: string;
	title: string;
	level: PassageLevel;
	default_wpm: number;
	description: string;
	focus_skill?: string;
	audio_url?: string;
	duration_sec?: number;
	sentences: Array<SentenceItem>;
	total_words: number;
	is_published: boolean;
	created_at?: string;
	updated_at?: string;
}

export type PassageSummary = Passage & {
	sentence_count: number;
};

export interface Topic {
	id: string;
	title: string;
	title_vi: string;
	description: string;
	icon: string;
	order: number;
	passage_count: number;
	is_active: boolean;
	created_at?: string;
	updated_at?: string;
}

type TopicRow = Omit<Topic, "passage_count"> & {
	passages: Array<{ count: number }>;
};

export interface SupabaseConfig {
	url: string;
	secretKey: string;
}

const PASSAGE_SELECT =
	"id,topic_id,title,level,default_wpm,description,total_words,focus_skill,audio_url,duration_sec,is_published,created_at,sentences(order,text,translation,word_count,audio_url,duration_sec)";

const TOPIC_SELECT = "id,title,title_vi,description,icon,order,is_active,passages(count)";

export class CatalogUpstreamError extends Error {
	constructor(message = "Unable to load lesson catalog") {
		super(message);
		this.name = "CatalogUpstreamError";
	}
}

async function readCatalog<T>(
	config: SupabaseConfig,
	table: "topics" | "passages",
	query: Record<string, string>,
): Promise<Array<T>> {
	if (!config.url || !config.secretKey) {
		console.error(
			JSON.stringify({
				message: "missing supabase configuration",
				table,
			}),
		);
		throw new CatalogUpstreamError("Missing Supabase configuration");
	}

	const endpoint = new URL(`/rest/v1/${table}`, config.url);
	endpoint.search = new URLSearchParams(query).toString();

	try {
		const response = await fetch(endpoint, {
			headers: { apikey: config.secretKey },
			redirect: "error",
			signal: AbortSignal.timeout(10_000),
		});
		if (!response.ok) {
			throw new Error(`HTTP ${response.status}`);
		}
		const rows = await response.json<Array<T>>();
		if (!Array.isArray(rows)) {
			throw new Error("Expected a row list");
		}
		return rows;
	} catch (error) {
		console.error(
			JSON.stringify({
				message: "supabase catalog read failed",
				table,
				error: error instanceof Error ? error.message : String(error),
			}),
		);
		throw new CatalogUpstreamError("Unable to load lesson catalog");
	}
}

export async function findAllActiveTopics(config: SupabaseConfig): Promise<Array<Topic>> {
	const rows = await readCatalog<TopicRow>(config, "topics", {
		select: TOPIC_SELECT,
		is_active: "eq.true",
		"passages.is_published": "eq.true",
		order: "order.asc,id.asc",
	});
	return rows.map(({ passages, ...topic }) => ({
		...topic,
		passage_count: passages[0]?.count ?? 0,
	}));
}

export async function findPassageSummaries(
	config: SupabaseConfig,
	filter: { topicId?: string; level?: PassageLevel } = {},
): Promise<Array<PassageSummary>> {
	const query: Record<string, string> = {
		select: PASSAGE_SELECT,
		is_published: "eq.true",
		"sentences.order": "order.asc",
		order: "title.asc,id.asc",
	};
	if (filter.topicId) {
		query.topic_id = `eq.${filter.topicId}`;
	}
	if (filter.level) {
		query.level = `eq.${filter.level}`;
	}

	const rows = await readCatalog<Passage>(config, "passages", query);
	return rows.map((passage) => ({
		...passage,
		sentence_count: passage.sentences.length,
	}));
}

export async function findPassageById(config: SupabaseConfig, id: string): Promise<Passage | null> {
	const [passage] = await readCatalog<Passage>(config, "passages", {
		select: PASSAGE_SELECT,
		is_published: "eq.true",
		"sentences.order": "order.asc",
		id: `eq.${id}`,
		limit: "1",
	});
	return passage ?? null;
}

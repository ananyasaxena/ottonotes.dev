import { AIClient } from './AIClient';
import { parseOutlinerLine } from '../markdownHelpers';
import * as tf from '@tensorflow/tfjs';

export interface VectorDoc {
    id: string; // date-index
    date: string;
    content: string;
    embedding: number[];
    timestamp: number;
    magnitude?: number; // Optimization: pre-computed norm
}

const STORAGE_KEY = 'otto_context_vectors';

export class ContextEngine {
    private vectors: VectorDoc[] = [];
    private client: AIClient;

    constructor(client: AIClient) {
        this.client = client;
        this.load();
    }

    private load() {
        try {
            const saved = localStorage.getItem(STORAGE_KEY);
            if (saved) {
                this.vectors = JSON.parse(saved);
            }
        } catch (e) {
            console.error('Failed to load context vectors', e);
            this.vectors = [];
        }
    }

    private save() {
        try {
            // Simple limit to avoid quota exceeded
            if (this.vectors.length > 100) {
                // Keep most recent
                this.vectors.sort((a, b) => b.timestamp - a.timestamp);
                this.vectors = this.vectors.slice(0, 100);
            }
            localStorage.setItem(STORAGE_KEY, JSON.stringify(this.vectors));
        } catch (e) {
            console.error('Failed to save context vectors', e);
        }
    }

    async indexDay(date: string, content: string) {
        // If content is empty, remove all embeddings for this day
        if (!content.trim()) {
            this.removeDay(date);
            return;
        }

        // First, remove all existing embeddings for this date to avoid stale chunks
        this.vectors = this.vectors.filter(v => v.date !== date);

        // 1. Chunking Strategy: Split by Headers or Paragraphs
        // For simplicity, we'll split by top-level blocks (headers)
        const lines = content.split('\n');
        const chunks: { text: string, startLine: number }[] = [];

        let currentChunk: string[] = [];
        let currentStart = 0;

        lines.forEach((line, i) => {
            const parsed = parseOutlinerLine(line);

            // Start new chunk on Header
            if (parsed.type.startsWith('h') && currentChunk.length > 0) {
                chunks.push({ text: currentChunk.join('\n'), startLine: currentStart });
                currentChunk = [];
                currentStart = i;
            }
            currentChunk.push(line);
        });

        if (currentChunk.length > 0) {
            chunks.push({ text: currentChunk.join('\n'), startLine: currentStart });
        }

        // 2. Embed Chunks in Batch
        const validChunks = chunks.filter(c => c.text.length >= 20);

        if (validChunks.length > 0) {
            try {
                const texts = validChunks.map(c => c.text);
                const embeddings = await this.client.embedBatch(texts);

                validChunks.forEach((chunk, index) => {
                    const embedding = embeddings[index];
                    if (embedding && embedding.length > 0) {
                        const doc: VectorDoc = {
                            id: `${date}-${chunk.startLine}`,
                            date,
                            content: chunk.text,
                            embedding,
                            timestamp: Date.now(),
                            magnitude: this.computeMagnitude(embedding)
                        };
                        this.vectors.push(doc);
                    }
                });
            } catch (e) {
                console.error(`Failed to embed chunks for ${date}`, e);
            }
        }

        this.save();
    }

    removeDay(date: string) {
        const beforeLength = this.vectors.length;
        this.vectors = this.vectors.filter(v => v.date !== date);

        if (this.vectors.length !== beforeLength) {
            console.log(`Removed ${beforeLength - this.vectors.length} embeddings for date ${date}`);
            this.save();
        }
    }

    cleanupOrphanedEmbeddings(existingDates: Set<string>) {
        const beforeLength = this.vectors.length;
        this.vectors = this.vectors.filter(v => existingDates.has(v.date));

        if (this.vectors.length !== beforeLength) {
            console.log(`Cleaned up ${beforeLength - this.vectors.length} orphaned embeddings`);
            this.save();
        }
    }

    getStats() {
        const dateMap = new Map<string, number>();
        this.vectors.forEach(v => {
            dateMap.set(v.date, (dateMap.get(v.date) || 0) + 1);
        });

        return {
            totalVectors: this.vectors.length,
            datesIndexed: dateMap.size,
            byDate: Object.fromEntries(dateMap)
        };
    }

    async regenerateAllEmbeddings(
        allDays: Record<string, string>,
        onProgress?: (current: number, total: number, currentDate?: string) => void
    ): Promise<void> {
        console.log('Starting embedding regeneration...');

        // Clear all existing embeddings
        this.vectors = [];
        this.save();

        // Sort dates in reverse chronological order (newest first)
        const dates = Object.keys(allDays).sort((a, b) => b.localeCompare(a));
        let processed = 0;

        for (const date of dates) {
            const content = allDays[date];
            if (content && content.trim()) {
                try {
                    await this.indexDay(date, content);
                    processed++;
                    if (onProgress) {
                        onProgress(processed, dates.length, date);
                    }
                } catch (e) {
                    console.error(`Failed to regenerate embeddings for ${date}:`, e);
                }
            } else {
                processed++;
                if (onProgress) {
                    onProgress(processed, dates.length, date);
                }
            }
        }

        console.log(`Embedding regeneration complete. ${this.vectors.length} vectors created.`);
    }

    async findRelevant(query: string, limit = 3, onPartialResult?: (results: VectorDoc[]) => void, threshold = 0.1): Promise<VectorDoc[]> {
        if (!query.trim()) return [];

        try {
            const queryVector = await this.client.embed(query);
            if (queryVector.length === 0) return [];

            // Sort vectors by date descending (newest first)
            const sortedVectors = [...this.vectors].sort((a, b) => b.date.localeCompare(a.date));

            const BATCH_SIZE = 100; // Process 100 notes at a time
            let allScored: { doc: VectorDoc, score: number }[] = [];
            const queryMag = this.computeMagnitude(queryVector);

            for (let i = 0; i < sortedVectors.length; i += BATCH_SIZE) {
                const batch = sortedVectors.slice(i, i + BATCH_SIZE);
                let batchScored: { doc: VectorDoc, score: number }[] = [];

                // Optimization: Use TensorFlow.js for similarity search if available
                // Only use TF if batch is large enough (> 20) to justify overhead
                if (batch.length > 20) {
                    try {
                        const topDocs = await this.findRelevantTF(queryVector, batch.length, batch);
                        // TF returns docs, we need scores for global sorting. 
                        // Actually findRelevantTF currently returns docs. 
                        // Let's just calculate scores for the returned docs in JS for simplicity of merging
                        // Or better: update findRelevantTF to return scores too.
                        // For now, let's fallback to JS loop for simplicity in this refactor 
                        // unless we update findRelevantTF signature.
                        // Given the complexity, let's stick to the optimized JS loop for batches 
                        // as it's very fast with pre-computed magnitudes for 100 items.

                        // Re-enabling JS loop for batch consistency and simplicity
                        batchScored = batch.map(doc => ({
                            doc,
                            score: this.cosineSimilarity(queryVector, doc.embedding, queryMag, doc.magnitude)
                        }));
                    } catch (e) {
                        console.warn('TF.js search failed, falling back to JS loop', e);
                        batchScored = batch.map(doc => ({
                            doc,
                            score: this.cosineSimilarity(queryVector, doc.embedding, queryMag, doc.magnitude)
                        }));
                    }
                } else {
                    batchScored = batch.map(doc => ({
                        doc,
                        score: this.cosineSimilarity(queryVector, doc.embedding, queryMag, doc.magnitude)
                    }));
                }

                // Filter by threshold
                const validScored = batchScored.filter(s => s.score >= threshold);

                // Merge and keep top K
                allScored = [...allScored, ...validScored];
                allScored.sort((a, b) => b.score - a.score);

                // Deduplicate by ID (just in case)
                const seen = new Set();
                allScored = allScored.filter(item => {
                    if (seen.has(item.doc.id)) return false;
                    seen.add(item.doc.id);
                    return true;
                });

                const currentTopScored = allScored.slice(0, limit);
                const currentTop = currentTopScored.map(s => s.doc);

                // Log scores for debugging/visibility
                console.log('Partial Search Results:', currentTopScored.map(s => ({
                    date: s.doc.date,
                    preview: s.doc.content.substring(0, 30) + '...',
                    score: s.score.toFixed(4)
                })));

                // Emit partial results
                if (onPartialResult) {
                    onPartialResult(currentTop);
                }

                // Yield to main thread to prevent UI freeze
                await new Promise(resolve => setTimeout(resolve, 0));
            }

            const finalTopScored = allScored.slice(0, limit);
            console.log('Final Search Results:', finalTopScored.map(s => ({
                date: s.doc.date,
                preview: s.doc.content.substring(0, 30) + '...',
                score: s.score.toFixed(4)
            })));

            return finalTopScored.map(s => s.doc);

        } catch (e) {
            console.error('Search failed', e);
            return [];
        }
    }

    // Kept for reference or future full-batch usage, but currently unused in incremental flow
    private async findRelevantTF(queryVector: number[], limit: number, vectors: VectorDoc[]): Promise<VectorDoc[]> {
        const topIndices = tf.tidy(() => {
            // Convert query to tensor [1, embedDim]
            const q = tf.tensor2d([queryVector]);

            // Convert batch docs to tensor [numDocs, embedDim]
            const docEmbeddings = vectors.map(v => v.embedding);
            const d = tf.tensor2d(docEmbeddings);

            // Normalize vectors: a / |a|
            const qNorm = tf.div(q, tf.norm(q));
            const dNorm = tf.div(d, tf.norm(d, 'euclidean', 1).expandDims(1));

            // Cosine similarity = dot product of normalized vectors
            const scores = tf.matMul(qNorm, dNorm, false, true).flatten();

            // Get top k indices
            // Ensure limit doesn't exceed number of vectors
            const k = Math.min(limit, vectors.length);
            const { indices } = tf.topk(scores, k);

            return indices.arraySync() as number[];
        });

        return topIndices.map(i => vectors[i]);
    }

    private cosineSimilarity(a: number[], b: number[], magA?: number, magB?: number): number {
        let dot = 0;
        for (let i = 0; i < a.length; i++) {
            dot += a[i] * b[i];
        }

        const normA = magA ?? this.computeMagnitude(a);
        const normB = magB ?? this.computeMagnitude(b);

        if (normA === 0 || normB === 0) return 0;
        return dot / (normA * normB);
    }

    private computeMagnitude(vec: number[]): number {
        let sum = 0;
        for (let i = 0; i < vec.length; i++) {
            sum += vec[i] * vec[i];
        }
        return Math.sqrt(sum);
    }
}

import { AISettings } from '../../types';
import { generateText, streamText } from 'ai';
import { createOpenAI } from '@ai-sdk/openai';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { embed } from 'ai';
import * as tf from '@tensorflow/tfjs';
import * as use from '@tensorflow-models/universal-sentence-encoder';

export interface AICompletionResponse {
    text: string;
}

export interface AIClient {
    complete(prompt: string, systemPrompt?: string): Promise<AICompletionResponse>;
    stream(prompt: string, systemPrompt?: string, onChunk?: (chunk: string) => void): Promise<void>;
    embed(text: string): Promise<number[]>;
    embedBatch(texts: string[]): Promise<number[][]>;
}

// Singleton to hold the loaded model so we don't reload it
let useModel: use.UniversalSentenceEncoder | null = null;

class VercelAIClient implements AIClient {
    private provider: any;
    private model: any;
    private embeddingModel: any;

    constructor(private settings: AISettings) {
        this.initializeProvider();
    }

    private initializeProvider() {
        switch (this.settings.provider) {
            case 'gemini':
                this.provider = createGoogleGenerativeAI({
                    apiKey: this.settings.apiKey,
                    baseURL: this.settings.baseUrl,
                });
                this.model = this.provider(this.settings.model || 'gemini-2.0-flash-exp');
                // Create embedding model with the same provider
                const googleProvider = createGoogleGenerativeAI({
                    apiKey: this.settings.apiKey,
                    baseURL: this.settings.baseUrl,
                });
                this.embeddingModel = googleProvider.textEmbeddingModel('gemini-embedding-001');
                break;

            case 'openai':
                this.provider = createOpenAI({
                    apiKey: this.settings.apiKey,
                    baseURL: this.settings.baseUrl,
                });
                this.model = this.provider(this.settings.model || 'gpt-4o');
                // Create embedding model from the provider
                this.embeddingModel = this.provider.embedding('text-embedding-3-small');
                break;

            case 'anthropic':
                this.provider = createAnthropic({
                    apiKey: this.settings.apiKey,
                    baseURL: this.settings.baseUrl,
                });
                this.model = this.provider(this.settings.model || 'claude-3-5-sonnet-20241022');
                this.embeddingModel = null; // Anthropic doesn't have embeddings
                break;

            case 'browser':
                // Browser provider doesn't use the Vercel AI SDK providers
                this.provider = null;
                this.model = null;
                this.embeddingModel = 'browser';
                break;

            default:
                throw new Error(`Provider ${this.settings.provider} not supported`);
        }
    }

    async complete(prompt: string, systemPrompt?: string): Promise<AICompletionResponse> {
        if (this.settings.provider === 'browser') {
            return { text: '' }; // Completion not supported
        }

        try {
            const result = await generateText({
                model: this.model,
                prompt: prompt,
                system: systemPrompt,
                temperature: 0.7,
            });

            return {
                text: result.text
            };
        } catch (error: any) {
            console.error('AI Completion Error:', error);
            throw new Error(error.message || 'AI completion failed');
        }
    }

    async stream(prompt: string, systemPrompt?: string, onChunk?: (chunk: string) => void): Promise<void> {
        if (this.settings.provider === 'browser') {
            return; // Completion not supported
        }

        try {
            const result = streamText({
                model: this.model,
                prompt: prompt,
                system: systemPrompt,
                temperature: 0.7,
            });

            for await (const chunk of result.textStream) {
                if (onChunk) {
                    onChunk(chunk);
                }
            }
        } catch (error: any) {
            console.error('AI Stream Error:', error);
            throw new Error(error.message || 'AI streaming failed');
        }
    }

    async embed(text: string): Promise<number[]> {
        const results = await this.embedBatch([text]);
        return results[0] || [];
    }

    async embedBatch(texts: string[]): Promise<number[][]> {
        if (texts.length === 0) return [];

        if (this.settings.provider === 'browser') {
            try {
                await tf.ready();
                if (!useModel) {
                    console.log('Loading Universal Sentence Encoder model...');
                    useModel = await use.load();
                    console.log('Model loaded.');

                    // Warmup
                    tf.tidy(() => {
                        useModel!.embed(['warmup']);
                    });
                }

                // Use tf.tidy to clean up intermediate tensors
                const embeddings = await useModel.embed(texts);
                const data = await embeddings.array();
                embeddings.dispose();

                return data;
            } catch (error: any) {
                console.error('Browser Embedding Error:', error);
                throw new Error(error.message || 'Browser embedding failed');
            }
        }

        if (!this.embeddingModel) {
            console.warn(`${this.settings.provider} does not support embeddings. Returning empty vectors.`);
            return texts.map(() => []);
        }

        try {
            // Use Promise.all for parallel processing with other providers
            // Note: Vercel AI SDK has embedMany but we'll stick to parallel embed for now for compatibility
            // or check if embedMany is available. It is available in newer versions.
            // Let's use Promise.all for now as it's safer with current imports.
            const results = await Promise.all(texts.map(text =>
                embed({
                    model: this.embeddingModel,
                    value: text,
                }).then(res => res.embedding)
            ));

            return results;
        } catch (error: any) {
            console.error('Embedding Batch Error:', error);
            throw new Error(error.message || 'Embedding batch failed');
        }
    }
}

export const getAIClient = (settings: AISettings): AIClient => {
    return new VercelAIClient(settings);
};

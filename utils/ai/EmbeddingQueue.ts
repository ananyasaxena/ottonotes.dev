import { ContextEngine } from './ContextEngine';

export interface EmbeddingQueueState {
    isProcessing: boolean;
    pendingDates: string[];
    processedDates: string[];
    currentDate: string | null;
    totalDates: number;
    settingsHash: string; // To detect if settings changed
}

const QUEUE_STORAGE_KEY = 'otto_embedding_queue';

export class EmbeddingQueueManager {
    private state: EmbeddingQueueState;
    private engine: ContextEngine | null = null;
    private allDays: Record<string, string> = {};
    private isRunning = false;
    private onProgressCallback?: (state: EmbeddingQueueState) => void;

    constructor() {
        this.state = this.loadState();
    }

    private loadState(): EmbeddingQueueState {
        try {
            const saved = localStorage.getItem(QUEUE_STORAGE_KEY);
            if (saved) {
                return JSON.parse(saved);
            }
        } catch (e) {
            console.error('Failed to load queue state', e);
        }

        return {
            isProcessing: false,
            pendingDates: [],
            processedDates: [],
            currentDate: null,
            totalDates: 0,
            settingsHash: ''
        };
    }

    private saveState() {
        try {
            localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(this.state));
        } catch (e) {
            console.error('Failed to save queue state', e);
        }
    }

    private generateSettingsHash(settings: any): string {
        return `${settings.provider}-${settings.apiKey.substring(0, 8)}`;
    }

    initialize(engine: ContextEngine, allDays: Record<string, string>, settings: any, onProgress?: (state: EmbeddingQueueState) => void): boolean {
        this.engine = engine;
        this.allDays = allDays;
        this.onProgressCallback = onProgress;

        const currentHash = this.generateSettingsHash(settings);
        let settingsChanged = false;

        // If settings changed, clear the queue and start fresh
        if (this.state.settingsHash !== currentHash) {
            console.log('Settings changed, resetting queue');
            this.reset();
            this.state.settingsHash = currentHash;
            settingsChanged = true;
        }

        // Resume if there's pending work
        if (this.state.isProcessing && this.state.pendingDates.length > 0) {
            console.log('Resuming embedding queue with', this.state.pendingDates.length, 'pending dates');
            this.resume();
        }

        return settingsChanged;
    }

    startNewQueue(allDays: Record<string, string>, settings: any) {
        // Sort dates in reverse chronological order (newest first)
        const dates = Object.keys(allDays).sort((a, b) => b.localeCompare(a));

        this.state = {
            isProcessing: true,
            pendingDates: dates,
            processedDates: [],
            currentDate: null,
            totalDates: dates.length,
            settingsHash: this.generateSettingsHash(settings)
        };

        this.allDays = allDays;
        this.saveState();
        this.processNext();
    }

    private async processNext() {
        if (!this.engine || this.state.pendingDates.length === 0) {
            this.complete();
            return;
        }

        if (this.isRunning) return;
        this.isRunning = true;

        const date = this.state.pendingDates[0];
        this.state.currentDate = date;
        this.saveState();
        this.notifyProgress();

        try {
            const content = this.allDays[date];
            if (content && content.trim()) {
                await this.engine.indexDay(date, content);
            }

            // Move to processed
            this.state.pendingDates.shift();
            this.state.processedDates.push(date);
            this.saveState();
            this.notifyProgress();

            // Continue processing
            this.isRunning = false;
            setTimeout(() => this.processNext(), 100); // Small delay to prevent blocking
        } catch (e) {
            console.error(`Failed to process ${date}:`, e);
            // Skip this date and continue
            this.state.pendingDates.shift();
            this.state.processedDates.push(date);
            this.saveState();
            this.isRunning = false;
            setTimeout(() => this.processNext(), 100);
        }
    }

    private resume() {
        this.processNext();
    }

    private complete() {
        console.log('Embedding queue complete');
        this.state.isProcessing = false;
        this.state.currentDate = null;
        this.saveState();
        this.notifyProgress();
    }

    private notifyProgress() {
        if (this.onProgressCallback) {
            this.onProgressCallback({ ...this.state });
        }
    }

    reset() {
        this.state = {
            isProcessing: false,
            pendingDates: [],
            processedDates: [],
            currentDate: null,
            totalDates: 0,
            settingsHash: ''
        };
        this.saveState();
        this.notifyProgress();
    }

    getState(): EmbeddingQueueState {
        return { ...this.state };
    }

    isActive(): boolean {
        return this.state.isProcessing && this.state.pendingDates.length > 0;
    }
}

export const embeddingQueue = new EmbeddingQueueManager();

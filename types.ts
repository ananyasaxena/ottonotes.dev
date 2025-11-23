
export type LineType = 'paragraph' | 'h1' | 'h2' | 'h3' | 'blockquote' | 'hr' | 'code';

export interface OutlinerLine {
  depth: number;
  content: string; // Display content
  rawContent: string; // Content including special serialization (for code blocks)
  isCheckbox: boolean;
  checked: boolean;
  hasBullet: boolean;
  type: LineType;
  language?: string; // For code blocks
  originalIndex?: number; // Track original line index for search/navigation
}

export interface TodoItem {
  id: string; // specific line signature or generated ID for tracking
  date: string; // This is the Created Date (Page Date)
  content: string;
  isCompleted: boolean;
  originalText: string;
  dueDate: string; // ISO String YYYY-MM-DD
}

export enum FilterType {
  ALL = 'ALL',
  OVERDUE = 'OVERDUE',
  PENDING = 'PENDING',
  COMPLETED = 'COMPLETED',
}

export type DayContent = Record<string, string>; // Date -> Markdown content

export interface TreeNode {
  data: OutlinerLine;
  children: TreeNode[];
}

export interface FeedState {
  days: string[];
  scrollPosition: number;
  expandedDays: Set<string>;
}

export type AIProvider = 'gemini' | 'openai' | 'anthropic' | 'browser' | 'custom';

export interface AISettings {
  enabled: boolean;
  provider: AIProvider;
  apiKey: string;
  model?: string;
  baseUrl?: string; // For custom providers or proxy routing
  similarityThreshold?: number; // Minimum cosine similarity score (0-1)
}

export interface AppSettings {
  showToolbar: boolean;
  ai: AISettings;
}

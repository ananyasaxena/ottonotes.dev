
import React, { createContext, useContext, useState, useEffect, ReactNode, useCallback } from 'react';
import { DayContent, TodoItem, TreeNode, FeedState, AppSettings } from '../types';
import { getTodayISO, isPastDate } from '../utils/dateHelpers';
import { parseTodos, toggleLineStatus, appendLine, removeLine, parseOutlinerLine, buildTreeFromLines, extractTags } from '../utils/markdownHelpers';
import { ContextEngine } from '../utils/ai/ContextEngine';
import { getAIClient } from '../utils/ai/AIClient';
import { embeddingQueue, EmbeddingQueueState } from '../utils/ai/EmbeddingQueue';

interface NotesContextType {
  days: DayContent;
  updateDay: (date: string, content: string) => void;
  toggleTodo: (date: string, originalLine: string, isCompleted: boolean) => void;
  moveTodo: (item: TodoItem, newDate: string) => void;
  moveLineBetweenDays: (fromDate: string, fromIndex: number, toDate: string, toIndex: number) => void;
  getAllTodos: () => TodoItem[];
  getPendingPastTodos: () => TodoItem[];
  searchNotes: (query: string) => Record<string, TreeNode[]>;
  getAvailableTags: () => string[];
  saveCheckpoint: () => void;
  undo: () => void;
  redo: () => void;
  feedState: FeedState;
  setFeedState: React.Dispatch<React.SetStateAction<FeedState>>;
  settings: AppSettings;
  updateSettings: (newSettings: Partial<AppSettings>) => void;
  contextEngine: ContextEngine | null;
  embeddingQueueState: EmbeddingQueueState;
}

const NotesContext = createContext<NotesContextType | undefined>(undefined);

export const useNotes = () => {
  const context = useContext(NotesContext);
  if (!context) {
    throw new Error('useNotes must be used within a NotesProvider');
  }
  return context;
};

interface HistoryState {
  past: DayContent[];
  present: DayContent;
  future: DayContent[];
}

export const NotesProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  // Load initial state
  const [history, setHistory] = useState<HistoryState>(() => {
    const saved = localStorage.getItem('chronos_days');
    const initialDays = saved ? JSON.parse(saved) : {};
    return {
      past: [],
      present: initialDays,
      future: []
    };
  });

  // Feed UI State (Persistence across tabs, not sessions)
  const [feedState, setFeedState] = useState<FeedState>({
    days: [],
    scrollPosition: 0,
    expandedDays: new Set()
  });

  // App Settings State
  const [settings, setSettings] = useState<AppSettings>(() => {
    const saved = localStorage.getItem('otto_settings');
    const defaultSettings: AppSettings = {
      showToolbar: true,
      ai: {
        enabled: true,
        provider: 'browser',
        apiKey: '',
        model: 'universal-sentence-encoder',
        similarityThreshold: 0.1
      }
    };

    if (saved) {
      const parsed = JSON.parse(saved);
      // Merge with defaults to ensure new fields exist
      return { ...defaultSettings, ...parsed, ai: { ...defaultSettings.ai, ...(parsed.ai || {}) } };
    }
    return defaultSettings;
  });

  const updateSettings = (newSettings: Partial<AppSettings>) => {
    setSettings(prev => {
      const updated = { ...prev, ...newSettings };
      localStorage.setItem('otto_settings', JSON.stringify(updated));
      return updated;
    });
  };

  // Persist current state to local storage
  useEffect(() => {
    localStorage.setItem('chronos_days', JSON.stringify(history.present));
  }, [history.present]);

  // ---- History Management ----

  const saveCheckpoint = useCallback(() => {
    setHistory(curr => ({
      past: [...curr.past, curr.present],
      present: curr.present,
      future: []
    }));
  }, []);

  const undo = useCallback(() => {
    setHistory(curr => {
      if (curr.past.length === 0) return curr;

      const previous = curr.past[curr.past.length - 1];
      const newPast = curr.past.slice(0, -1);

      return {
        past: newPast,
        present: previous,
        future: [curr.present, ...curr.future]
      };
    });
  }, []);

  const redo = useCallback(() => {
    setHistory(curr => {
      if (curr.future.length === 0) return curr;

      const next = curr.future[0];
      const newFuture = curr.future.slice(1);

      return {
        past: [...curr.past, curr.present],
        present: next,
        future: newFuture
      };
    });
  }, []);

  // Global Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          redo();
        } else {
          undo();
        }
      }
      // Support Windows standard redo (Ctrl+Y)
      if ((e.metaKey || e.ctrlKey) && e.key === 'y') {
        e.preventDefault();
        redo();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [undo, redo]);


  // AI Context Engine State
  const [contextEngine, setContextEngine] = useState<ContextEngine | null>(null);
  const [embeddingQueueState, setEmbeddingQueueState] = useState<EmbeddingQueueState>(embeddingQueue.getState());
  const indexingTimeoutRef = React.useRef<NodeJS.Timeout | null>(null);
  const lastProgressUpdateRef = React.useRef<number>(0);

  // Throttled progress update (max once per 5 seconds)
  const handleQueueProgress = useCallback((state: EmbeddingQueueState) => {
    const now = Date.now();
    if (now - lastProgressUpdateRef.current >= 5000 || !state.isProcessing) {
      setEmbeddingQueueState(state);
      lastProgressUpdateRef.current = now;
    }
  }, []);

  // Initialize Context Engine when settings change
  useEffect(() => {
    if (settings.ai.enabled && (settings.ai.apiKey || settings.ai.provider === 'browser')) {
      try {
        const client = getAIClient(settings.ai);
        const engine = new ContextEngine(client);

        // Initialize the queue and check if settings changed
        const settingsChanged = embeddingQueue.initialize(engine, history.present, settings.ai, handleQueueProgress);

        if (settingsChanged) {
          console.log('AI settings changed, starting background embedding queue...');
          embeddingQueue.startNewQueue(history.present, settings.ai);
        } else {
          // Settings haven't changed, queue is either resuming or idle

          // Cleanup orphaned embeddings if not processing
          if (!embeddingQueue.isActive()) {
            const existingDates = new Set(Object.keys(history.present));
            engine.cleanupOrphanedEmbeddings(existingDates);
          }
          console.log('Context Engine initialized', engine.getStats());
        }

        setContextEngine(engine);
      } catch (e) {
        console.error('Failed to init Context Engine', e);
        setContextEngine(null);
      }
    } else {
      setContextEngine(null);
      embeddingQueue.reset();
    }
  }, [settings.ai, history.present, handleQueueProgress]);

  // Periodic cleanup of orphaned embeddings (run once per session after initial load)
  useEffect(() => {
    const timer = setTimeout(() => {
      if (contextEngine && !embeddingQueue.isActive()) {
        const existingDates = new Set(Object.keys(history.present));
        contextEngine.cleanupOrphanedEmbeddings(existingDates);
      }
    }, 5000); // Wait 5 seconds after mount

    return () => clearTimeout(timer);
  }, [contextEngine]);

  // ---- Modifiers ----

  const updateDay = (date: string, content: string) => {
    setHistory(prev => ({
      ...prev,
      present: { ...prev.present, [date]: content }
    }));

    // Trigger Indexing (Debounced 2s)
    if (contextEngine) {
      if (indexingTimeoutRef.current) clearTimeout(indexingTimeoutRef.current);

      indexingTimeoutRef.current = setTimeout(() => {
        if (contextEngine) {
          contextEngine.indexDay(date, content).catch(err => {
            console.error('Indexing failed', err);
          });
        }
      }, 2000);
    }
  };

  const toggleTodo = (date: string, originalLine: string, isCompleted: boolean) => {
    saveCheckpoint();
    setHistory(prev => {
      const content = prev.present[date] || '';
      const newContent = toggleLineStatus(content, originalLine, isCompleted);
      return {
        ...prev,
        present: { ...prev.present, [date]: newContent }
      };
    });
  };

  const moveTodo = (item: TodoItem, newDate: string) => {
    if (item.date === newDate) return;

    saveCheckpoint();
    setHistory(prev => {
      const sourceContent = prev.present[item.date] || '';
      const destContent = prev.present[newDate] || '';

      const newSource = removeLine(sourceContent, item.originalText);
      const newDest = appendLine(destContent, item.originalText);

      return {
        ...prev,
        present: {
          ...prev.present,
          [item.date]: newSource,
          [newDate]: newDest
        }
      };
    });
  };

  const moveLineBetweenDays = (fromDate: string, fromIndex: number, toDate: string, toIndex: number) => {
    saveCheckpoint();

    setHistory(prev => {
      const sourceContent = prev.present[fromDate] || '';
      const sourceLines = sourceContent.split('\n');

      if (fromIndex < 0 || fromIndex >= sourceLines.length) return prev;

      // Handle Same-Day Reordering
      if (fromDate === toDate) {
        const [line] = sourceLines.splice(fromIndex, 1);

        let insertIndex = toIndex;
        if (fromIndex < toIndex) {
          insertIndex -= 1;
        }

        insertIndex = Math.max(0, Math.min(insertIndex, sourceLines.length));

        sourceLines.splice(insertIndex, 0, line);

        return {
          ...prev,
          present: {
            ...prev.present,
            [fromDate]: sourceLines.join('\n')
          }
        };
      }

      const destContent = prev.present[toDate] || '';
      const [line] = sourceLines.splice(fromIndex, 1);
      let destLines = destContent ? destContent.split('\n') : [''];
      if (destLines.length === 1 && destLines[0] === '') {
        destLines = [];
      }

      const safeToIndex = Math.min(Math.max(0, toIndex), destLines.length);
      destLines.splice(safeToIndex, 0, line);

      return {
        ...prev,
        present: {
          ...prev.present,
          [fromDate]: sourceLines.join('\n'),
          [toDate]: destLines.join('\n')
        }
      };
    });
  };

  const getAllTodos = () => {
    let allTodos: TodoItem[] = [];
    Object.entries(history.present).forEach(([date, content]) => {
      allTodos = [...allTodos, ...parseTodos(date, content as string)];
    });
    return allTodos;
  };

  const getPendingPastTodos = () => {
    let pastTodos: TodoItem[] = [];
    Object.entries(history.present).forEach(([date, content]) => {
      if (isPastDate(date)) {
        const todos = parseTodos(date, content as string);
        pastTodos = [...pastTodos, ...todos.filter(t => !t.isCompleted)];
      }
    });
    return pastTodos;
  };

  // ---- Search Logic ----

  const searchNotes = useCallback((query: string) => {
    if (!query.trim()) return {};

    const terms = query.toLowerCase().split(' ').filter(Boolean);
    const queryTags = terms.filter(t => t.startsWith('#'));
    const queryWords = terms.filter(t => !t.startsWith('#'));

    const results: Record<string, TreeNode[]> = {};

    // Helper to recursively find matches
    const findMatches = (nodes: TreeNode[]): TreeNode[] => {
      let matches: TreeNode[] = [];
      for (const node of nodes) {
        const contentLower = node.data.content.toLowerCase();
        const lineTags = extractTags(node.data.content).map(t => t.toLowerCase());

        // Match Logic: Must match ALL hashtags AND ALL words
        const hasAllTags = queryTags.every(q => lineTags.includes(q));
        const hasAllWords = queryWords.every(w => contentLower.includes(w));

        if (hasAllTags && hasAllWords) {
          // If match, return this node (and its children implicitly)
          matches.push(node);
        } else {
          // If no match, recurse into children
          const childMatches = findMatches(node.children);
          if (childMatches.length > 0) {
            matches = [...matches, ...childMatches];
          }
        }
      }
      return matches;
    };

    // Sort dates descending
    const sortedDates = Object.keys(history.present).sort((a, b) => b.localeCompare(a));

    sortedDates.forEach(date => {
      const content = history.present[date];
      if (!content) return;

      const lines = content.split('\n');
      // Populate originalIndex
      const parsedLines = lines.map((l, idx) => {
        const parsed = parseOutlinerLine(l);
        parsed.originalIndex = idx;
        return parsed;
      });
      const tree = buildTreeFromLines(parsedLines);

      const dayMatches = findMatches(tree);
      if (dayMatches.length > 0) {
        results[date] = dayMatches;
      }
    });

    return results;
  }, [history.present]);

  const getAvailableTags = useCallback(() => {
    const tags = new Set<string>();
    Object.values(history.present).forEach((content: string) => {
      if (typeof content === 'string') {
        extractTags(content).forEach(t => tags.add(t.toLowerCase()));
      }
    });
    return Array.from(tags).sort();
  }, [history.present]);

  return (
    <NotesContext.Provider
      value={{
        days: history.present,
        updateDay,
        toggleTodo,
        moveTodo,
        moveLineBetweenDays,
        getAllTodos,
        getPendingPastTodos,
        searchNotes,
        getAvailableTags,
        saveCheckpoint,
        undo,
        redo,
        feedState,
        setFeedState,
        settings,
        updateSettings,
        contextEngine: contextEngine,
        embeddingQueueState
      }}
    >
      {children}
    </NotesContext.Provider>
  );
};

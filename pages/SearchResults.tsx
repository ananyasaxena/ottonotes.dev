
import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useNotes } from '../store/NotesContext';
import { formatDateDisplay } from '../utils/dateHelpers';
import { formatInlineText } from '../utils/markdownHelpers';
import { TreeNode } from '../types';
import { Search, SearchX, Sparkles, Bot, Loader2, ArrowRight } from 'lucide-react';
import { getAIClient } from '../utils/ai/AIClient';
import { VectorDoc } from '../utils/ai/ContextEngine';
import { marked } from 'marked';

// Configure marked for safe rendering
marked.setOptions({
    breaks: true,
    gfm: true,
});

export const SearchResults: React.FC = () => {
    const [searchParams, setSearchParams] = useSearchParams();
    const initialQuery = searchParams.get('q') || '';
    const [query, setQuery] = useState(initialQuery);

    const { searchNotes, settings, contextEngine } = useNotes();
    const navigate = useNavigate();
    const inputRef = useRef<HTMLInputElement>(null);

    // AI State
    const [aiSummary, setAiSummary] = useState('');
    const [aiRelatedNotes, setAiRelatedNotes] = useState<VectorDoc[]>([]);
    const [isAiLoading, setIsAiLoading] = useState(false);

    useEffect(() => {
        setSearchParams(query ? { q: query } : {});
    }, [query, setSearchParams]);

    useEffect(() => {
        if (inputRef.current) {
            inputRef.current.focus();
        }
    }, []);

    // AI Search Effect
    useEffect(() => {
        if (!settings.ai.enabled || !contextEngine || query.trim().length < 3) {
            setAiSummary('');
            setAiRelatedNotes([]);
            setIsAiLoading(false);
            return;
        }

        setIsAiLoading(true);
        const timer = setTimeout(async () => {
            try {
                // 1. Semantic Search
                // 1. Semantic Search
                const relevant = await contextEngine.findRelevant(
                    query,
                    3,
                    (partialResults) => {
                        setAiRelatedNotes(partialResults);
                    },
                    settings.ai.similarityThreshold ?? 0.1
                );
                setAiRelatedNotes(relevant);

                // 2. Generate Summary
                // 2. Generate Summary
                if (relevant.length > 0) {
                    if (settings.ai.provider === 'browser') {
                        setAiSummary('');
                    } else {
                        const client = getAIClient(settings.ai);
                        const contextText = relevant.map(r => `[${r.date}] ${r.content}`).join('\n\n');
                        const prompt = `You are analyzing personal notes to answer a user's query. Only answer if the provided notes contain relevant information to the query.

Query: "${query}"

Notes:
${contextText}

Instructions:
- If the notes contain information relevant to answering the query, provide a concise, well-structured answer using Markdown formatting (headings, lists, bold/italic, code blocks, etc.)
- If the notes DO NOT contain relevant information to answer the query, respond ONLY with the text "NOT_FOUND" (nothing else)
- Do not make assumptions or provide information not present in the notes
- Be direct and specific in your answer`;

                        const response = await client.complete(prompt);

                        // Check if AI couldn't find relevant info
                        if (response.text.trim() === 'NOT_FOUND' || response.text.trim().startsWith('NOT_FOUND')) {
                            setAiSummary('');
                            setAiRelatedNotes([]);
                        } else {
                            setAiSummary(response.text);
                        }
                    }
                } else {
                    setAiSummary('');
                }
            } catch (e) {
                console.error("AI Search Error", e);
                setAiSummary("Failed to generate AI insights.");
            } finally {
                setIsAiLoading(false);
            }
        }, 800); // 800ms debounce

        return () => clearTimeout(timer);
    }, [query, settings.ai, contextEngine]);

    const results = searchNotes(query);
    const hasResults = Object.keys(results).length > 0;
    const showPlaceholder = query.trim().length === 0;
    const hasLoadedResults = !isAiLoading && (aiSummary || aiRelatedNotes.length > 0 || (!aiSummary && !isAiLoading && query.trim().length >= 3));

    const handleReload = () => {
        if (!settings.ai.enabled || !contextEngine || query.trim().length < 3) return;

        setIsAiLoading(true);
        setAiSummary('');
        setAiRelatedNotes([]);

        setTimeout(async () => {
            try {
                const relevant = await contextEngine.findRelevant(query);
                setAiRelatedNotes(relevant);

                if (relevant.length > 0) {
                    const client = getAIClient(settings.ai);
                    const contextText = relevant.map(r => `[${r.date}] ${r.content}`).join('\n\n');
                    const prompt = `You are analyzing personal notes to answer a user's query. Only answer if the provided notes contain relevant information to the query.

Query: "${query}"

Notes:
${contextText}

Instructions:
- If the notes contain information relevant to answering the query, provide a concise, well-structured answer using Markdown formatting (headings, lists, bold/italic, code blocks, etc.)
- If the notes DO NOT contain relevant information to answer the query, respond ONLY with the text "NOT_FOUND" (nothing else)
- Do not make assumptions or provide information not present in the notes
- Be direct and specific in your answer`;

                    const response = await client.complete(prompt);

                    if (response.text.trim() === 'NOT_FOUND' || response.text.trim().startsWith('NOT_FOUND')) {
                        setAiSummary('');
                        setAiRelatedNotes([]);
                    } else {
                        setAiSummary(response.text);
                    }
                } else {
                    setAiSummary('');
                }
            } catch (e) {
                console.error("AI Search Error", e);
                setAiSummary("Failed to generate AI insights.");
            } finally {
                setIsAiLoading(false);
            }
        }, 100);
    };

    return (
        <div className="max-w-3xl mx-auto px-4 pt-12 pb-24">
            {/* Fixed Search Bar Header */}
            <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-full max-w-lg px-4 pointer-events-none">
                <div className="relative shadow-sm rounded-full bg-white/80 backdrop-blur-md border border-slate-200/60 pointer-events-auto">
                    <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" />
                    <input
                        ref={inputRef}
                        type="text"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Search tags or text..."
                        className="w-full bg-transparent rounded-full py-2.5 pl-12 pr-12 text-base text-slate-700 placeholder:text-slate-500 outline-none focus:ring-2 focus:ring-blue-100 transition-all"
                        autoFocus
                    />
                    {query.trim() && hasLoadedResults && settings.ai.enabled && (
                        <button
                            onClick={handleReload}
                            className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-full hover:bg-slate-100 transition-colors text-slate-500 hover:text-blue-600"
                            title="Reload AI insights"
                        >
                            <svg
                                xmlns="http://www.w3.org/2000/svg"
                                width="16"
                                height="16"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                className={isAiLoading ? "animate-spin" : ""}
                            >
                                <path d="M21 2v6h-6M3 12a9 9 0 0 1 15-6.7L21 8M3 22v-6h6M21 12a9 9 0 0 1-15 6.7L3 16" />
                            </svg>
                        </button>
                    )}
                </div>
            </div>

            {showPlaceholder ? (
                <div className="text-center py-24 opacity-60 flex flex-col items-center animate-in fade-in slide-in-from-bottom-4">
                    <Search size={48} className="text-slate-300 mb-4" />
                    <p className="text-slate-600 font-medium text-lg">Start typing to search...</p>
                    <p className="text-sm text-slate-500 mt-2">Use # to find specific tags</p>
                </div>
            ) : (
                <div className="space-y-8 animate-in fade-in slide-in-from-bottom-2">

                    {/* AI Section */}
                    {settings.ai.enabled && query.trim().length >= 3 && (
                        <div className="bg-gradient-to-br from-blue-50 to-indigo-50 rounded-2xl p-6 border border-blue-100 shadow-sm">
                            <div className="flex items-center gap-2 mb-4 text-blue-700 font-medium">
                                <Sparkles size={18} />
                                <span>AI Insights</span>
                            </div>

                            <div className="space-y-4">
                                {isAiLoading && aiRelatedNotes.length === 0 ? (
                                    <div className="flex items-center gap-2 text-slate-500 text-sm py-2">
                                        <Loader2 size={16} className="animate-spin" />
                                        Thinking...
                                    </div>
                                ) : (
                                    <>
                                        {aiSummary ? (
                                            <div className="prose prose-sm max-w-none text-slate-700 leading-relaxed">
                                                <div className="flex gap-3">
                                                    <Bot size={20} className="text-blue-500 shrink-0 mt-1" />
                                                    <div
                                                        className="flex-1 markdown-content"
                                                        dangerouslySetInnerHTML={{ __html: marked.parse(aiSummary) }}
                                                    />
                                                </div>
                                            </div>
                                        ) : (
                                            !isAiLoading && aiRelatedNotes.length === 0 && (
                                                <div className="flex items-center gap-2 text-slate-500 text-sm py-2">
                                                    <SearchX size={16} />
                                                    <span>No relevant information found in your notes.</span>
                                                </div>
                                            )
                                        )}
                                    </>
                                )}

                                {aiRelatedNotes.length > 0 && (
                                    <div className="pt-4 border-t border-blue-100/50">
                                        <div className="text-xs font-semibold text-blue-600 mb-2 uppercase tracking-wider">Related Context</div>
                                        <div className="space-y-2">
                                            {aiRelatedNotes.slice(0, 3).map((note) => (
                                                <button
                                                    key={note.id}
                                                    onClick={() => navigate('/', { state: { scrollToIntoDate: note.date } })}
                                                    className="block w-full text-left p-3 rounded-xl bg-white/60 hover:bg-white border border-transparent hover:border-blue-100 transition-all group"
                                                >
                                                    <div className="flex justify-between items-start">
                                                        <div className="text-xs font-medium text-slate-500 mb-1">{formatDateDisplay(note.date)}</div>
                                                        <ArrowRight size={14} className="text-slate-300 group-hover:text-blue-400 transition-colors opacity-0 group-hover:opacity-100" />
                                                    </div>
                                                    <div className="text-sm text-slate-700 line-clamp-2">{note.content}</div>
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>

                        </div>
                    )}

                    {/* Regular Results */}
                    {!hasResults ? (
                        <div className="text-center py-12 opacity-50 flex flex-col items-center">
                            <div className="p-4 bg-slate-100 rounded-full mb-4">
                                <SearchX size={32} className="text-slate-400" />
                            </div>
                            <p>No exact matches found.</p>
                        </div>
                    ) : (
                        <div className="space-y-12">
                            {Object.entries(results).map(([date, trees]) => (
                                <div key={date}>
                                    <div className="mb-4 px-2">
                                        <button
                                            onClick={() => {
                                                navigate('/', { state: { scrollToIntoDate: date, fromSearch: true, searchQuery: query } });
                                            }}
                                            className="text-lg font-semibold text-slate-800 hover:text-blue-600 transition-colors"
                                        >
                                            {formatDateDisplay(date)}
                                        </button>
                                    </div>
                                    <div className="pl-4 border-l-2 border-slate-100 space-y-6">
                                        <ResultTreeRenderer nodes={trees} date={date} query={query} />
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

const ResultTreeRenderer: React.FC<{ nodes: TreeNode[], date: string, query: string }> = ({ nodes, date, query }) => {
    if (!nodes || nodes.length === 0) return null;

    return (
        <div className="flex flex-col gap-6">
            {nodes.map((node, i) => {
                // Determine if we need a separator
                const prevNode = i > 0 ? nodes[i - 1] : null;
                const showSeparator = prevNode &&
                    node.data.originalIndex !== undefined &&
                    prevNode.data.originalIndex !== undefined &&
                    (node.data.originalIndex > prevNode.data.originalIndex + 1);

                return (
                    <React.Fragment key={i}>
                        {showSeparator && (
                            <div className="flex items-center gap-2 opacity-30 py-1 select-none">
                                <div className="h-1 w-1 bg-slate-400 rounded-full" />
                                <div className="h-1 w-1 bg-slate-400 rounded-full" />
                                <div className="h-1 w-1 bg-slate-400 rounded-full" />
                            </div>
                        )}
                        <ResultNode node={node} date={date} query={query} />
                    </React.Fragment>
                );
            })}
        </div>
    );
};

const ResultNode: React.FC<{ node: TreeNode, date: string, query: string }> = ({ node, date, query }) => {
    const navigate = useNavigate();
    const { data } = node;

    const handleClick = (e: React.MouseEvent) => {
        // Avoid navigating if clicking a link or tag inside the text
        if ((e.target as HTMLElement).tagName === 'A') return;

        if (data.originalIndex !== undefined) {
            navigate('/', { state: { scrollToIntoDate: date, scrollToLineIndex: data.originalIndex, fromSearch: true, searchQuery: query } });
        }
    };

    const renderContent = () => {
        if (data.type === 'code') {
            return <pre className="bg-slate-50 p-2 rounded text-xs font-mono text-slate-600 overflow-x-auto border border-slate-200"><code>{data.content}</code></pre>;
        }
        return <div className="text-slate-700 leading-relaxed">{formatInlineText(data.content)}</div>;
    };

    return (
        <div className="group cursor-pointer" onClick={handleClick}>
            <div className="flex items-start">
                <div className={`mr-3 mt-2.5 w-1.5 h-1.5 rounded-full flex-shrink-0 transition-colors ${data.isCheckbox ? (data.checked ? 'bg-slate-300' : 'border border-slate-400 bg-transparent') : 'bg-slate-300 group-hover:bg-blue-400'}`} />
                <div className="flex-1 min-w-0 group-hover:text-slate-900 transition-colors">
                    {data.type === 'h1' && <h1 className="text-xl font-bold mb-1">{data.content}</h1>}
                    {data.type === 'h2' && <h2 className="text-lg font-bold mb-1">{data.content}</h2>}
                    {data.type === 'h3' && <h3 className="text-base font-bold mb-1">{data.content}</h3>}
                    {!['h1', 'h2', 'h3'].includes(data.type) && renderContent()}
                </div>
            </div>
            {node.children.length > 0 && (
                <div className="mt-2 pl-4 border-l border-slate-100">
                    {node.children.map((child, idx) => (
                        <div key={idx} className="mb-2 last:mb-0">
                            <ResultNode node={child} date={date} query={query} />
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

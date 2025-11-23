import React, { useState, useEffect } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { ListTodo, Calendar, CircleHelp, X, Search, Check, Quote, Hash, Code2, Settings, ToggleLeft, ToggleRight, Trash2, Sparkles } from 'lucide-react';
import { useNotes } from '../store/NotesContext';
import { SettingsModal } from './SettingsModal';
import { EmbeddingProgress } from './EmbeddingProgress';

interface LayoutProps {
    children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({ children }) => {
    const [isHelpOpen, setIsHelpOpen] = useState(false);
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const navigate = useNavigate();
    const location = useLocation();
    const { days, settings, updateSettings, embeddingQueueState } = useNotes();

    // Onboarding Logic
    useEffect(() => {
        const hasDismissed = localStorage.getItem('otto_onboarding_dismissed') === 'true';
        const hasNotes = Object.keys(days).length > 0;

        // Show if user hasn't dismissed it AND has no notes (new user)
        if (!hasDismissed && !hasNotes) {
            setIsHelpOpen(true);
        }
    }, [days]);

    // Global Shortcut for Help (?)
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            // Check if Shift + ? is pressed (which is usually just '?' key)
            // Ensure we aren't inside an input or textarea to prevent triggering while typing
            if (e.key === '?' && e.shiftKey) {
                const tag = (e.target as HTMLElement).tagName;
                if (tag !== 'INPUT' && tag !== 'TEXTAREA' && !((e.target as HTMLElement).isContentEditable)) {
                    setIsHelpOpen(true);
                }
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    const handleDismissHelp = () => {
        localStorage.setItem('otto_onboarding_dismissed', 'true');
        setIsHelpOpen(false);
    };

    const buttonClass = (isActive: boolean = false) =>
        `w-10 h-10 flex items-center justify-center rounded-xl shadow-sm transition-all duration-200 ${isActive
            ? 'bg-white text-blue-600 shadow-md ring-1 ring-blue-50'
            : 'bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-700 border border-slate-200/50'
        }`;

    return (
        <div className="flex flex-col h-full bg-slate-100 relative">

            {/* Floating Header */}
            <header className="fixed top-0 left-0 right-0 z-40 p-4 flex justify-between items-start pointer-events-none">
                <div className="flex gap-3 pointer-events-auto">
                    <button
                        onClick={() => navigate('/search')}
                        className={buttonClass(false)}
                        title="Search Notes"
                    >
                        <Search size={20} />
                    </button>

                    <NavLink
                        to="/"
                        className={({ isActive }) => buttonClass(isActive)}
                        title="Journal"
                    >
                        <Calendar size={20} />
                    </NavLink>

                    <NavLink
                        to="/todos"
                        className={({ isActive }) => buttonClass(isActive)}
                        title="Todos"
                    >
                        <ListTodo size={20} />
                    </NavLink>
                </div>

                <div className="flex gap-3 pointer-events-auto">
                    <button
                        onClick={() => setIsSettingsOpen(true)}
                        className={buttonClass(isSettingsOpen)}
                        title="Settings"
                    >
                        <Settings size={20} />
                    </button>
                    <button
                        onClick={() => setIsHelpOpen(true)}
                        className={buttonClass(false)}
                        title="Help (Shift + ?)"
                    >
                        <CircleHelp size={20} />
                    </button>
                </div>
            </header>

            <SettingsModal isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />

            {/* Main Content Area */}
            <main className="flex-1 overflow-y-auto no-scrollbar relative pt-20">
                {children}
            </main>

            {/* Help Modal */}
            {isHelpOpen && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 backdrop-blur-sm p-4 animate-in fade-in duration-200"
                >
                    <div
                        className="bg-white rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden animate-in zoom-in-95 duration-200 flex flex-col max-h-[85vh]"
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="p-5 border-b border-slate-100 flex justify-between items-center bg-slate-50/80 backdrop-blur">
                            <div>
                                <h3 className="font-semibold text-slate-800 text-lg">Welcome to Otto Notes</h3>
                                <p className="text-slate-500 text-xs mt-0.5">Your infinite daily journal.</p>
                            </div>
                            <button
                                onClick={() => setIsHelpOpen(false)}
                                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-full hover:bg-slate-200/50 transition-colors"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <div className="p-8 bg-white space-y-8 overflow-y-auto flex-1">

                            {/* 1. Basics */}
                            <div className="flex items-start relative group">
                                <div className="absolute left-0 top-0 flex items-start w-[2rem] z-10 pt-1.5">
                                    <div className="w-1.5 h-1.5 rounded-full bg-blue-500 mx-auto" />
                                </div>
                                <div className="flex-1 pl-8">
                                    <div className="text-slate-800 font-medium leading-none">
                                        Just start typing
                                    </div>
                                    <div className="text-slate-500 text-sm mt-2 leading-relaxed">
                                        Everything is a bullet point. Press <kbd className="font-sans bg-slate-100 border border-slate-200 rounded px-1 text-xs text-slate-600">Enter</kbd> for a new line.
                                    </div>
                                </div>
                            </div>

                            {/* 2. Hierarchy */}
                            <div className="flex items-start relative group">
                                <div className="absolute left-0 top-0 flex items-start w-[2rem] z-10 pt-1.5" style={{ left: '1.5rem' }}>
                                    <div className="w-1.5 h-1.5 rounded-full bg-slate-300 mx-auto" />
                                </div>
                                <div className="flex-1 pl-[3.5rem]">
                                    <div className="text-slate-700 font-medium leading-none">
                                        Structure your thoughts
                                    </div>
                                    <div className="text-slate-500 text-sm mt-2 leading-relaxed">
                                        Use <kbd className="font-sans bg-slate-100 border border-slate-200 rounded px-1 text-xs text-slate-500">Tab</kbd> to indent and <kbd className="font-sans bg-slate-100 border border-slate-200 rounded px-1 text-xs text-slate-500">Shift+Tab</kbd> to outdent.
                                    </div>
                                </div>
                            </div>

                            {/* 3. Headings */}
                            <div className="flex items-start relative group">
                                <div className="absolute left-0 top-0 flex items-start w-[2rem] z-10 pt-1.5">
                                    <div className="w-1.5 h-1.5 rounded-full bg-slate-300 mx-auto" />
                                </div>
                                <div className="flex-1 pl-8">
                                    <div className="text-slate-800 font-medium leading-none mb-2">Formatting</div>
                                    <div className="text-slate-600 text-sm leading-relaxed space-y-2">
                                        <div>
                                            Type <span className="font-mono text-blue-600 font-bold"># </span> then <span className="italic text-slate-400">Space</span> for a <span className="font-semibold text-slate-800">Large Heading</span>.
                                        </div>
                                        <div>
                                            Type <span className="font-mono text-blue-600 font-bold">## </span> then <span className="italic text-slate-400">Space</span> for a <span className="font-medium text-slate-800">Medium Heading</span>.
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* 4. Quotes */}
                            <div className="flex items-start relative group">
                                <div className="absolute left-0 top-0 flex items-start w-[2rem] z-10 pt-1">
                                    <div className="mx-auto text-slate-300"><Quote size={14} /></div>
                                </div>
                                <div className="flex-1 pl-8">
                                    <div className="text-slate-800 font-medium leading-none mb-2">Quotes</div>
                                    <div className="text-slate-600 text-sm leading-relaxed">
                                        Start a line with <span className="font-mono text-blue-600 font-bold">&gt; </span> then <span className="italic text-slate-400">Space</span> to create a blockquote.
                                    </div>
                                </div>
                            </div>

                            {/* 5. Tasks */}
                            <div className="flex items-start relative group">
                                <div className="absolute left-0 top-0 flex items-start w-[2rem] z-10 pt-1">
                                    <div className="mx-auto text-slate-300"><Check size={16} /></div>
                                </div>
                                <div className="flex-1 pl-8">
                                    <div className="text-slate-800 font-medium leading-none mb-2">
                                        Tasks & Due Dates
                                    </div>
                                    <div className="text-slate-600 text-sm leading-relaxed">
                                        Type <span className="font-mono bg-slate-100 px-1 rounded text-slate-700 font-bold">[] </span> then <span className="italic text-slate-400">Space</span> to create a checkbox.
                                    </div>
                                    <div className="mt-3 bg-blue-50/50 p-3 rounded-lg border border-blue-100 text-xs text-slate-600">
                                        <span className="font-semibold text-blue-600 block mb-1">✨ Magic Dates</span>
                                        We automatically detect dates in your tasks! Try typing: <br />
                                        <span className="italic text-slate-500">"Call Mom <span className="text-blue-600 font-medium">tomorrow</span>"</span> or <span className="italic text-slate-500">"Report due <span className="text-blue-600 font-medium">Nov 24</span>"</span>.
                                    </div>
                                </div>
                            </div>

                            {/* 6. Tags */}
                            <div className="flex items-start relative group">
                                <div className="absolute left-0 top-0 flex items-start w-[2rem] z-10 pt-1">
                                    <div className="mx-auto text-slate-300"><Hash size={14} /></div>
                                </div>
                                <div className="flex-1 pl-8">
                                    <div className="text-slate-800 font-medium leading-none mb-2">
                                        Tags
                                    </div>
                                    <div className="text-slate-600 text-sm leading-relaxed">
                                        Use <span className="text-blue-500 font-medium">#hashtags</span> to link ideas across days. Click any tag to search.
                                    </div>
                                </div>
                            </div>

                            {/* 7. Code Blocks */}
                            <div className="flex items-start relative group">
                                <div className="absolute left-0 top-0 flex items-start w-[2rem] z-10 pt-1">
                                    <div className="mx-auto text-slate-300"><Code2 size={16} /></div>
                                </div>
                                <div className="flex-1 pl-8">
                                    <div className="text-slate-800 font-medium leading-none mb-2">Code</div>
                                    <div className="text-slate-600 text-sm leading-relaxed">
                                        Type <span className="font-mono bg-slate-100 px-1 rounded text-slate-700">```</span > then < span className="italic text-slate-400" > Enter</span > to start a code block.
                                    </div >
                                </div >
                            </div >

                        </div >

                        {/* Footer Action */}
                        < div className="p-4 bg-slate-50 border-t border-slate-100 flex justify-between items-center" >
                            <a
                                href="https://github.com/ananyasaxena"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs text-slate-400 hover:text-blue-500 transition-colors font-medium"
                            >
                                Made with ❤️ by Ananya
                            </a>
                            <button
                                onClick={handleDismissHelp}
                                className="bg-slate-900 text-white px-5 py-2 rounded-lg text-sm font-medium hover:bg-slate-800 transition-colors shadow-sm"
                            >
                                Got it
                            </button>
                        </div >
                    </div>
                </div>
            )}

            {/* Embedding Progress Indicator */}
            <EmbeddingProgress
                isProcessing={embeddingQueueState.isProcessing}
                processedCount={embeddingQueueState.processedDates.length}
                totalCount={embeddingQueueState.totalDates}
                currentDate={embeddingQueueState.currentDate}
            />
        </div>
    );
};


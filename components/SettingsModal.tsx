import React, { useState, useEffect } from 'react';
import { useNotes } from '../store/NotesContext';
import { Save, Eye, EyeOff, Bot, Cpu, Key, Sparkles, X, ToggleLeft, ToggleRight, Trash2, Settings, AlertTriangle, ChevronDown, ChevronUp } from 'lucide-react';
import { AIProvider } from '../types';

interface SettingsModalProps {
    isOpen: boolean;
    onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, onClose }) => {
    const { settings, updateSettings } = useNotes();

    // Local state for form handling
    const [enabled, setEnabled] = useState(settings.ai.enabled);
    const [provider, setProvider] = useState<AIProvider>(settings.ai.provider);
    const [apiKey, setApiKey] = useState(settings.ai.apiKey);
    const [model, setModel] = useState(settings.ai.model);
    const [baseUrl, setBaseUrl] = useState(settings.ai.baseUrl || '');
    const [similarityThreshold, setSimilarityThreshold] = useState(settings.ai.similarityThreshold ?? 0.1);
    const [showKey, setShowKey] = useState(false);
    const [isDirty, setIsDirty] = useState(false);
    const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);

    useEffect(() => {
        if (isOpen) {
            // Sync local state when modal opens
            setEnabled(settings.ai.enabled);
            setProvider(settings.ai.provider);
            setApiKey(settings.ai.apiKey);
            setModel(settings.ai.model);
            setBaseUrl(settings.ai.baseUrl || '');
            setSimilarityThreshold(settings.ai.similarityThreshold ?? 0.1);
            setIsDirty(false);
        }
    }, [isOpen, settings.ai]);

    const handleSave = () => {
        updateSettings({
            ai: {
                enabled,
                provider,
                apiKey,
                model,
                baseUrl: baseUrl.trim() || undefined,
                similarityThreshold
            }
        });
        setIsDirty(false);
        onClose();
    };

    const handleProviderChange = (p: AIProvider) => {
        setProvider(p);
        setIsDirty(true);
        // Set default models
        if (p === 'gemini') setModel('gemini-2.5-flash');
        if (p === 'openai') setModel('gpt-4o');
        if (p === 'anthropic') setModel('claude-3-5-sonnet-20240620');
        if (p === 'browser') setModel('universal-sentence-encoder');
    };

    if (!isOpen) return null;

    return (
        <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/30 backdrop-blur-sm p-4 animate-in fade-in duration-200"
            onClick={onClose}
        >
            <div
                className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col animate-in zoom-in-95 duration-200"
                onClick={e => e.stopPropagation()}
            >
                {/* Header */}
                <div className="p-5 border-b border-slate-100 flex justify-between items-center bg-slate-50/80 backdrop-blur shrink-0">
                    <div>
                        <h3 className="font-semibold text-slate-800 text-lg">Settings</h3>
                        <p className="text-xs text-slate-500">Configure your Otto experience</p>
                    </div>
                    <button onClick={onClose} className="text-slate-400 hover:text-slate-600 p-1 rounded-full transition-colors">
                        <X size={20} />
                    </button>
                </div>

                {/* Scrollable Content */}
                <div className="p-6 space-y-8 overflow-y-auto custom-scrollbar">

                    {/* General Section */}
                    <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                        <div className="p-4 border-b border-slate-100 bg-slate-50/50">
                            <h2 className="font-semibold text-slate-900 text-sm">General</h2>
                        </div>
                        <div className="p-4">
                            <div className="flex items-center justify-between">
                                <div>
                                    <div className="text-slate-800 font-medium text-sm">Floating Toolbar</div>
                                    <div className="text-slate-500 text-xs">Show formatting options near cursor</div>
                                </div>
                                <button
                                    onClick={() => updateSettings({ showToolbar: !settings.showToolbar })}
                                    className={`transition-colors ${settings.showToolbar ? 'text-blue-600' : 'text-slate-300'}`}
                                >
                                    {settings.showToolbar ? <ToggleRight size={32} /> : <ToggleLeft size={32} />}
                                </button>
                            </div>
                        </div>
                    </section>

                    {/* AI Section */}
                    <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                        <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex justify-between items-center">
                            <div className="flex items-center gap-2">
                                <Sparkles size={16} className="text-blue-600" />
                                <h2 className="font-semibold text-slate-900 text-sm">AI Intelligence</h2>
                            </div>
                            <div className="flex items-center gap-2">
                                <span className={`text-xs font-medium ${enabled ? 'text-blue-600' : 'text-slate-400'}`}>
                                    {enabled ? 'Enabled' : 'Disabled'}
                                </span>
                                <button
                                    onClick={() => {
                                        setEnabled(!enabled);
                                        setIsDirty(true);
                                    }}
                                    className={`transition-colors ${enabled ? 'text-blue-600' : 'text-slate-300'}`}
                                >
                                    {enabled ? <ToggleRight size={32} /> : <ToggleLeft size={32} />}
                                </button>
                            </div>
                        </div>

                        {enabled && (
                            <div className="p-4 space-y-6 animate-in slide-in-from-top-2 duration-200">

                                {/* Provider Selection */}
                                <div className="space-y-2">
                                    <label className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
                                        <Bot size={14} /> AI Provider
                                    </label>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                        {(['gemini', 'openai', 'anthropic', 'browser'] as AIProvider[]).map((p) => (
                                            <button
                                                key={p}
                                                onClick={() => handleProviderChange(p)}
                                                className={`p-2.5 rounded-lg border text-left transition-all ${provider === p
                                                    ? 'border-blue-500 bg-blue-50 ring-1 ring-blue-500'
                                                    : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                                                    }`}
                                            >
                                                <div className="font-medium capitalize text-slate-900 text-sm">{p === 'browser' ? 'In-Browser AI' : p}</div>
                                                <div className="text-[10px] text-slate-500 mt-0.5">
                                                    {p === 'gemini' && 'Google AI'}
                                                    {p === 'openai' && 'GPT Models'}
                                                    {p === 'anthropic' && 'Claude Models'}
                                                    {p === 'browser' && 'Local TensorFlow.js'}
                                                </div>
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {provider === 'browser' ? (
                                    <div className="space-y-3">
                                        <div className="bg-blue-50 border border-blue-100 rounded-lg p-4 text-sm text-blue-800">
                                            <div className="font-medium mb-1">Local AI Processing</div>
                                            <p className="text-blue-600/90 text-xs leading-relaxed">
                                                Uses TensorFlow.js to run the Universal Sentence Encoder directly in your browser.
                                                <br /><br />
                                                <strong>Note:</strong> This supports <strong>semantic search only</strong>. AI summaries and chat features are not available with this provider. No data leaves your device.
                                            </p>
                                        </div>

                                        <div className="bg-amber-50 border border-amber-100 rounded-lg p-4 text-sm text-amber-800 flex gap-3 items-start">
                                            <AlertTriangle className="shrink-0 mt-0.5 text-amber-600" size={16} />
                                            <div>
                                                <div className="font-medium mb-1 text-amber-900">Performance Warning</div>
                                                <p className="text-amber-700/90 text-xs leading-relaxed">
                                                    Generating embeddings locally can be <strong>resource-intensive and slow</strong>, especially for large notebooks. The initial model load may also take a few moments.
                                                </p>
                                            </div>
                                        </div>
                                    </div>
                                ) : (
                                    <>
                                        {/* API Key Input */}
                                        <div className="space-y-2">
                                            <label className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
                                                <Key size={14} /> API Key
                                            </label>
                                            <div className="relative">
                                                <input
                                                    type={showKey ? "text" : "password"}
                                                    value={apiKey}
                                                    onChange={(e) => {
                                                        setApiKey(e.target.value);
                                                        setIsDirty(true);
                                                    }}
                                                    placeholder={`Enter your ${provider} API Key`}
                                                    className="w-full p-2.5 pr-10 rounded-lg border border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none transition-all font-mono text-sm"
                                                />
                                                <button
                                                    onClick={() => setShowKey(!showKey)}
                                                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                                                >
                                                    {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
                                                </button>
                                            </div>
                                            <p className="text-[10px] text-slate-500">
                                                Stored locally. Never sent to our servers.
                                            </p>
                                        </div>

                                        {/* Model Selection */}
                                        <div className="space-y-2">
                                            <label className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
                                                <Cpu size={14} /> Model
                                            </label>
                                            <select
                                                value={model}
                                                onChange={(e) => {
                                                    setModel(e.target.value);
                                                    setIsDirty(true);
                                                }}
                                                className="w-full p-2.5 rounded-lg border border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none bg-white text-sm"
                                            >
                                                {provider === 'gemini' && (
                                                    <>
                                                        <option value="gemini-2.5-flash">Gemini 2.5 Flash (Fast)</option>
                                                        <option value="gemini-2.5-pro">Gemini 2.5 Pro (Smart)</option>
                                                    </>
                                                )}
                                                {provider === 'openai' && (
                                                    <>
                                                        <option value="gpt-4o">GPT-4o</option>
                                                        <option value="gpt-4o-mini">GPT-4o Mini</option>
                                                    </>
                                                )}
                                                {provider === 'anthropic' && (
                                                    <>
                                                        <option value="claude-3-5-sonnet-20240620">Claude 3.5 Sonnet</option>
                                                        <option value="claude-3-opus-20240229">Claude 3 Opus</option>
                                                    </>
                                                )}
                                            </select>
                                        </div>


                                    </>
                                )}

                                {/* Advanced Options */}
                                <div className="pt-4 border-t border-slate-100 mt-4">
                                    <button
                                        onClick={() => setIsAdvancedOpen(!isAdvancedOpen)}
                                        className="flex items-center justify-between w-full text-left group"
                                    >
                                        <div className="text-xs font-medium text-slate-500 uppercase tracking-wider group-hover:text-slate-700 transition-colors">Advanced Options</div>
                                        {isAdvancedOpen ? <ChevronUp size={16} className="text-slate-400" /> : <ChevronDown size={16} className="text-slate-400" />}
                                    </button>

                                    {isAdvancedOpen && (
                                        <div className="space-y-6 pt-4 animate-in slide-in-from-top-2 fade-in duration-200">
                                            {/* Base URL (Only for non-browser) */}
                                            {provider !== 'browser' && (
                                                <div className="space-y-2">
                                                    <label className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
                                                        <Settings size={14} /> Base URL (Optional)
                                                    </label>
                                                    <input
                                                        type="text"
                                                        value={baseUrl}
                                                        onChange={(e) => {
                                                            setBaseUrl(e.target.value);
                                                            setIsDirty(true);
                                                        }}
                                                        placeholder={
                                                            provider === 'gemini' ? 'https://generativelanguage.googleapis.com/v1beta' :
                                                                provider === 'openai' ? 'https://api.openai.com/v1' :
                                                                    'https://api.anthropic.com/v1'
                                                        }
                                                        className="w-full p-2.5 rounded-lg border border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none transition-all font-mono text-sm"
                                                    />
                                                    <p className="text-[10px] text-slate-500">
                                                        Override the default API endpoint (e.g. for proxies or local models).
                                                    </p>
                                                </div>
                                            )}

                                            {/* Similarity Threshold */}
                                            <div className="space-y-3">
                                                <div className="flex justify-between items-center">
                                                    <label className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
                                                        <Sparkles size={14} /> Relevance Threshold
                                                    </label>
                                                    <span className="text-xs font-mono bg-slate-100 px-2 py-0.5 rounded text-slate-600">
                                                        {similarityThreshold.toFixed(2)}
                                                    </span>
                                                </div>
                                                <input
                                                    type="range"
                                                    min="0"
                                                    max="1"
                                                    step="0.05"
                                                    value={similarityThreshold}
                                                    onChange={(e) => {
                                                        setSimilarityThreshold(parseFloat(e.target.value));
                                                        setIsDirty(true);
                                                    }}
                                                    className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                                                />
                                                <div className="flex justify-between text-[10px] text-slate-400">
                                                    <span>Broad (0.0)</span>
                                                    <span>Strict (1.0)</span>
                                                </div>
                                                <p className="text-[10px] text-slate-500">
                                                    Minimum similarity score for a note to be considered relevant. Lower values include more results but may be less accurate.
                                                </p>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}
                    </section>

                    {/* Danger Zone */}
                    <section className="pt-6 border-t border-slate-200">
                        <h3 className="text-red-600 font-medium text-sm mb-3">Danger Zone</h3>
                        <button
                            onClick={() => {
                                if (confirm('Are you sure? This will wipe all data and cannot be undone.')) {
                                    localStorage.clear();
                                    window.location.reload();
                                }
                            }}
                            className="flex items-center gap-2 text-red-600 text-xs hover:bg-red-50 px-4 py-2.5 rounded-lg w-full sm:w-auto transition-colors border border-red-100 hover:border-red-200"
                        >
                            <Trash2 size={14} />
                            <span className="font-semibold">Clear All Data & Reset App</span>
                        </button>
                    </section>

                </div >

                {/* Footer */}
                < div className="p-5 border-t border-slate-100 bg-slate-50/50 flex justify-end shrink-0" >
                    <button
                        onClick={handleSave}
                        disabled={!isDirty}
                        className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-medium text-sm transition-all ${isDirty
                            ? 'bg-blue-600 text-white shadow-lg hover:bg-blue-700 hover:shadow-blue-500/20'
                            : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                            }`}
                    >
                        <Save size={16} />
                        Save Changes
                    </button>
                </div >
            </div >
        </div >
    );
};

import React from 'react';
import { Loader2 } from 'lucide-react';
import { formatDateDisplay } from '../utils/dateHelpers';

interface EmbeddingProgressProps {
    isProcessing: boolean;
    processedCount: number;
    totalCount: number;
    currentDate: string | null;
}

export const EmbeddingProgress: React.FC<EmbeddingProgressProps> = ({
    isProcessing,
    processedCount,
    totalCount,
    currentDate
}) => {
    if (!isProcessing) return null;

    const progress = totalCount > 0 ? Math.round((processedCount / totalCount) * 100) : 0;

    return (
        <div className="fixed bottom-4 right-4 z-50 animate-in slide-in-from-bottom-2">
            <div className="bg-white/95 backdrop-blur-md rounded-2xl shadow-lg border border-slate-200/60 p-4 min-w-[280px]">
                <div className="flex items-center gap-3">
                    <Loader2 size={18} className="text-blue-600 animate-spin shrink-0" />
                    <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium text-slate-700">
                            {processedCount < totalCount && "Processing older notes"}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                            {currentDate ? (
                                <>Going back to {formatDateDisplay(currentDate)}</>
                            ) : (
                                <>Preparing...</>
                            )}
                        </div>
                    </div>
                </div>

                {/* Progress bar */}
                <div className="mt-3">
                    <div className="flex justify-between text-xs text-slate-500 mb-1">
                        <span>{processedCount} / {totalCount}</span>
                        <span>{progress}%</span>
                    </div>
                    <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                        <div
                            className="bg-gradient-to-r from-blue-500 to-blue-600 h-full transition-all duration-300 ease-out"
                            style={{ width: `${progress}%` }}
                        />
                    </div>
                </div>
            </div>
        </div>
    );
};

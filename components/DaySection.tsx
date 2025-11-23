
import React, { useState, useRef, useLayoutEffect, useMemo, useEffect } from 'react';
import { useNotes } from '../store/NotesContext';
import { formatDateDisplay, getTodayISO, formatDateShort, isPastDate } from '../utils/dateHelpers';
import { parseOutlinerLine, serializeLine, formatInlineText, parseTaskMetadata, CODE_NEWLINE_TOKEN, applyFormatToLine } from '../utils/markdownHelpers';
import { CheckCircle2, Circle, AlertCircle, GripVertical, ChevronDown, ChevronRight, Copy, Trash2, Code2, FileText, Calendar, Heading1, Heading2, Heading3, Quote, ListTodo, IndentIncrease, IndentDecrease, MoreHorizontal } from 'lucide-react';
import { TodoItem, OutlinerLine } from '../types';

// Declare Prism global
declare const Prism: any;

interface DaySectionProps {
    date: string;
    highlightLineIndex?: number;
}

interface TreeNode {
    data: OutlinerLine;
    children: TreeNode[];
}

export const DaySection: React.FC<DaySectionProps> = ({ date, highlightLineIndex }) => {
    const { days, updateDay, getAllTodos, moveLineBetweenDays, saveCheckpoint, settings } = useNotes();
    const rawContent = days[date] || '';

    const lines = useMemo(() => {
        if (!rawContent) return [];
        return rawContent.split('\n');
    }, [rawContent]);

    const isToday = date === getTodayISO();

    // Editor State
    const [focusIndex, setFocusIndex] = useState<number | null>(null);
    const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
    const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null);
    const [collapsedIndices, setCollapsedIndices] = useState<Set<number>>(new Set());
    const [isOverdueCollapsed, setIsOverdueCollapsed] = useState(false);
    const [isFutureCollapsed, setIsFutureCollapsed] = useState(true);
    const [isHtmlView, setIsHtmlView] = useState(false);
    const [isToolbarExpanded, setIsToolbarExpanded] = useState(true);

    // Multi-selection State (Native + Visual)
    const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set());
    const [lastSelectedIndex, setLastSelectedIndex] = useState<number | null>(null);

    const lineRefs = useRef<(HTMLTextAreaElement | null)[]>([]);
    const containerRef = useRef<HTMLDivElement>(null);

    // Handle scroll to specific line from search results
    useEffect(() => {
        if (highlightLineIndex !== undefined && lineRefs.current[highlightLineIndex]) {
            setFocusIndex(highlightLineIndex);
            lineRefs.current[highlightLineIndex]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    }, [highlightLineIndex]);

    // ---- Derived Logic for Visibility & Structure ----

    const lineData = useMemo(() => lines.map(parseOutlinerLine), [lines]);

    const visibleItems = useMemo(() => {
        const items: { realIndex: number; data: OutlinerLine; hasChildren: boolean; isChildOfCollapsed: boolean }[] = [];

        const hasChildrenMap = new Array(lines.length).fill(false);
        for (let i = 0; i < lines.length - 1; i++) {
            if (lineData[i + 1].depth > lineData[i].depth) {
                hasChildrenMap[i] = true;
            }
        }

        let currentCollapsedDepth = -1;

        for (let i = 0; i < lines.length; i++) {
            const data = lineData[i];
            let isChildOfCollapsed = false;

            if (currentCollapsedDepth !== -1) {
                if (data.depth > currentCollapsedDepth) {
                    isChildOfCollapsed = true;
                } else {
                    currentCollapsedDepth = -1; // Reset
                }
            }

            if (!isChildOfCollapsed && collapsedIndices.has(i)) {
                currentCollapsedDepth = data.depth;
            }

            items.push({
                realIndex: i,
                data,
                hasChildren: hasChildrenMap[i],
                isChildOfCollapsed
            });
        }
        return items;
    }, [lineData, collapsedIndices, lines.length]);

    // ---- HTML Tree Construction for View Mode ----
    const htmlTree = useMemo(() => {
        if (!isHtmlView) return [];

        const root: TreeNode[] = [];
        const stack: { node: TreeNode; depth: number }[] = [];

        lineData.forEach(line => {
            const newNode: TreeNode = { data: line, children: [] };

            // Pop stack until we find the parent
            while (stack.length > 0 && stack[stack.length - 1].depth >= line.depth) {
                stack.pop();
            }

            if (stack.length === 0) {
                root.push(newNode);
            } else {
                stack[stack.length - 1].node.children.push(newNode);
            }
            stack.push({ node: newNode, depth: line.depth });
        });

        return root;
    }, [isHtmlView, lineData]);

    // ---- Task Classification (Today View Only) ----
    const { overdueTasks, futureTasks } = useMemo(() => {
        if (!isToday) return { overdueTasks: [], futureTasks: [] };

        const all = getAllTodos();
        const todayISO = getTodayISO();
        const overdue: TodoItem[] = [];
        const future: TodoItem[] = [];

        for (const t of all) {
            if (t.isCompleted) continue;

            // Include Strict Overdue OR (Due Today AND Created In Past)
            if (t.dueDate < todayISO || (t.dueDate === todayISO && t.date !== todayISO)) {
                overdue.push(t);
            } else if (t.dueDate > todayISO) {
                future.push(t);
            }
        }

        // Sort by due date
        overdue.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
        future.sort((a, b) => a.dueDate.localeCompare(b.dueDate));

        return { overdueTasks: overdue, futureTasks: future };
    }, [days, isToday]);


    // ---- Handlers ----

    const updateLine = (index: number, newData: Partial<OutlinerLine>) => {
        const current = lineData[index];
        const updated = { ...current, ...newData };
        const newLines = [...lines];
        newLines[index] = serializeLine(updated);
        updateDay(date, newLines.join('\n'));
    };

    const handleApplyFormat = (format: 'h1' | 'h2' | 'h3' | 'quote' | 'todo' | 'code' | 'indent' | 'outdent' | 'paragraph') => {
        if (focusIndex === null) return;

        const index = focusIndex;
        const currentData = lineData[index];

        // Special check for indent/outdent logic relative to neighbors
        if (format === 'indent') {
            if (index > 0) {
                const prevLine = lineData[index - 1];
                if (currentData.depth < prevLine.depth + 1 && prevLine.content.trim().length > 0) {
                    saveCheckpoint();
                    updateLine(index, { depth: currentData.depth + 1 });
                }
            }
            return;
        }

        if (format === 'outdent') {
            if (currentData.depth > 0) {
                saveCheckpoint();
                updateLine(index, { depth: currentData.depth - 1 });
            }
            return;
        }

        // Apply formatting via helper
        const updated = applyFormatToLine(currentData, format);
        const newLines = [...lines];
        newLines[index] = serializeLine(updated);
        updateDay(date, newLines.join('\n'));
    };

    const handleLineChange = (index: number, newContent: string) => {
        // Check for magic triggers
        const current = lineData[index];

        // Code Block Trigger
        if (current.type !== 'code' && newContent.startsWith('```')) {
            // Logic handled by parser on next render
        }

        if (newContent.startsWith('[]') && current.type !== 'code') {
            updateLine(index, { content: newContent.substring(2).trimStart(), isCheckbox: true, checked: false });
        } else if (newContent.startsWith('[x]') && current.type !== 'code') {
            updateLine(index, { content: newContent.substring(3).trimStart(), isCheckbox: true, checked: true });
        } else {
            updateLine(index, { content: newContent });
        }

        // Minimize toolbar on typing
        setIsToolbarExpanded(false);

        // Auto-resize
        const el = lineRefs.current[index];
        if (el) {
            el.style.height = 'auto';
            el.style.height = `${el.scrollHeight}px`;
        }
    };

    const handleFocus = (index: number) => {
        setFocusIndex(index);

        // Check if day has any text content
        const hasTextContent = lines.some(l => {
            // Simple check: if line has content (we could parse, but raw check is faster and likely sufficient)
            // We need to ignore the bullet/syntax if possible, but parseOutlinerLine is safer
            const p = parseOutlinerLine(l);
            return p.content.trim().length > 0;
        });

        const line = lineData[index];

        if (!hasTextContent) {
            // Day is empty - Show expanded toolbar for empty lines
            if (line && line.content.trim() === '') {
                setIsToolbarExpanded(true);
            } else {
                setIsToolbarExpanded(false);
            }
        } else {
            // Day has content - Default to minimized
            setIsToolbarExpanded(false);
        }
    };

    const handleGripClick = (e: React.MouseEvent, index: number) => {
        e.stopPropagation();
        const newSelected = new Set(selectedIndices);

        if (e.shiftKey && lastSelectedIndex !== null) {
            const start = Math.min(lastSelectedIndex, index);
            const end = Math.max(lastSelectedIndex, index);
            for (let i = start; i <= end; i++) {
                newSelected.add(i);
            }
        } else if (e.metaKey || e.ctrlKey) {
            if (newSelected.has(index)) newSelected.delete(index);
            else newSelected.add(index);
            setLastSelectedIndex(index);
        } else {
            newSelected.clear();
            newSelected.add(index);
            setLastSelectedIndex(index);
        }

        setSelectedIndices(newSelected);
        setFocusIndex(null);
    };

    const generateClipboardData = (indices: number[]) => {
        const selectedLines = indices.map(i => lines[i]);
        const parsedLines = selectedLines.map(parseOutlinerLine);

        // 1. Plain Text (Markdown)
        const plainText = selectedLines.join('\n');

        // 2. HTML (Rich Text for Google Docs)
        let html = '<!DOCTYPE html><ul>';
        let currentDepth = 0;

        // Normalize depth relative to the selection start
        const baseDepth = parsedLines.length > 0 ? parsedLines[0].depth : 0;

        parsedLines.forEach((line) => {
            const relativeDepth = Math.max(0, line.depth - baseDepth);

            // Adjust Nesting (Invalid HTML nesting of UL inside UL is often preferred by rich text editors for list depth)
            if (relativeDepth > currentDepth) {
                html += '<ul>'.repeat(relativeDepth - currentDepth);
            } else if (relativeDepth < currentDepth) {
                html += '</ul>'.repeat(currentDepth - relativeDepth);
            }
            currentDepth = relativeDepth;

            html += '<li style="list-style-type: disc;">';

            const safeContent = line.content
                .replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;")
                .replace(/"/g, "&quot;")
                .replace(/'/g, "&#039;")
                .replace(/\n/g, "<br>");

            if (line.isCheckbox) {
                // Use unicode characters for checkboxes to ensure they appear
                html += line.checked ? '&#9745; ' : '&#9744; ';
                html += safeContent;
            } else if (line.type === 'h1') {
                html += `<h1>${safeContent}</h1>`;
            } else if (line.type === 'h2') {
                html += `<h2>${safeContent}</h2>`;
            } else if (line.type === 'h3') {
                html += `<h3>${safeContent}</h3>`;
            } else if (line.type === 'blockquote') {
                html += `<blockquote>${safeContent}</blockquote>`;
            } else if (line.type === 'code') {
                // Code blocks in lists
                html += `<pre style="background:#f0f0f0; padding: 8px; border-radius: 4px;"><code>${safeContent}</code></pre>`;
            } else if (line.type === 'hr') {
                html += `<hr/>`;
            } else {
                html += safeContent;
            }

            html += '</li>';
        });

        html += '</ul>'.repeat(currentDepth);
        html += '</ul>';

        return { plainText, html };
    };

    const handleCopy = (e?: ClipboardEvent) => {
        let indices: number[] = [];

        // 1. Check Row Selection
        if (selectedIndices.size > 0) {
            indices = (Array.from(selectedIndices) as number[]).sort((a, b) => a - b);
        }
        // 2. Check Range Selection
        else {
            const selection = window.getSelection();
            if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return;

            const rows = containerRef.current?.querySelectorAll('[data-row-index]');
            const capturedIndices = new Set<number>();

            rows?.forEach((row) => {
                if (selection.containsNode(row, true)) {
                    const idx = parseInt(row.getAttribute('data-row-index') || '-1');
                    if (idx !== -1) capturedIndices.add(idx);
                }
            });

            if (capturedIndices.size > 0) {
                indices = Array.from(capturedIndices).sort((a, b) => a - b);
            }
        }

        if (indices.length > 0) {
            const { plainText, html } = generateClipboardData(indices);

            if (e) {
                e.preventDefault();
                e.clipboardData?.setData('text/plain', plainText);
                e.clipboardData?.setData('text/html', html);
            } else {
                // Manual Trigger Fallback
                try {
                    const blobText = new Blob([plainText], { type: 'text/plain' });
                    const blobHtml = new Blob([html], { type: 'text/html' });
                    const data = [new ClipboardItem({
                        'text/plain': blobText,
                        'text/html': blobHtml
                    })];
                    navigator.clipboard.write(data);
                } catch (err) {
                    navigator.clipboard.writeText(plainText);
                }
            }
        }
    };

    const handleDeleteSelected = () => {
        saveCheckpoint();
        const indices = (Array.from(selectedIndices) as number[]).sort((a, b) => b - a);
        const newLines = [...lines];
        indices.forEach(i => newLines.splice(i, 1));

        updateDay(date, newLines.join('\n'));
        setSelectedIndices(new Set());
    };

    const handleToggleCollapse = (index: number) => {
        const newCollapsed = new Set(collapsedIndices);
        if (newCollapsed.has(index)) {
            newCollapsed.delete(index);
        } else {
            newCollapsed.add(index);
        }
        setCollapsedIndices(newCollapsed);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>, index: number) => {
        const currentData = lineData[index];

        // Escape key to exit active line
        if (e.key === 'Escape') {
            e.preventDefault();
            e.currentTarget.blur();
            setFocusIndex(null);
            return;
        }

        // BLOCK ENTER LOGIC: Code Block or Blockquote
        if (currentData.type === 'code' || currentData.type === 'blockquote') {
            if (e.key === 'Enter') {
                // If shift key is pressed, or if plain enter (both add new lines in block now)
                // BUT we check for exit condition on empty line
                e.stopPropagation();

                const el = e.currentTarget;
                const start = el.selectionStart;
                const end = el.selectionEnd;
                const val = el.value;

                // Detect if we are on an empty line within the block to EXIT
                const lastNewLine = val.lastIndexOf('\n', start - 1);
                const nextNewLine = val.indexOf('\n', end);
                const currentLineStart = lastNewLine + 1;
                const currentLineEnd = nextNewLine === -1 ? val.length : nextNewLine;
                const currentLineText = val.substring(currentLineStart, currentLineEnd);

                // If the line we are on is empty (whitespace) AND it is NOT a Shift+Enter
                if (!e.shiftKey && currentLineText.trim() === '') {
                    e.preventDefault();

                    // Remove the empty line from current block
                    let newVal = "";
                    if (lastNewLine === -1) {
                        // Removing first line
                        newVal = val.substring(nextNewLine === -1 ? val.length : nextNewLine + 1);
                    } else {
                        newVal = val.substring(0, lastNewLine) + val.substring(currentLineEnd);
                    }
                    updateLine(index, { content: newVal });

                    // Exit block -> Create new standard line below
                    saveCheckpoint();
                    const newLine: OutlinerLine = {
                        depth: currentData.depth,
                        content: '',
                        rawContent: '',
                        isCheckbox: false,
                        checked: false,
                        hasBullet: true,
                        type: 'paragraph'
                    };
                    const newLines = [...lines];
                    newLines.splice(index + 1, 0, serializeLine(newLine));
                    updateDay(date, newLines.join('\n'));
                    setFocusIndex(index + 1);
                    return;
                }

                // Otherwise, insert a newline inside the block
                e.preventDefault();
                const newVal = val.substring(0, start) + "\n" + val.substring(end);

                updateLine(index, { content: newVal });

                // Auto-resize logic helper
                el.style.height = 'auto';
                el.style.height = (el.scrollHeight + 20) + 'px';

                setTimeout(() => {
                    if (lineRefs.current[index]) {
                        lineRefs.current[index]!.setSelectionRange(start + 1, start + 1);
                        lineRefs.current[index]!.style.height = 'auto';
                        lineRefs.current[index]!.style.height = lineRefs.current[index]!.scrollHeight + 'px';
                    }
                }, 0);
                return;
            }
        }

        if (currentData.type === 'code') {
            if (e.key === 'Tab') {
                e.preventDefault();
                const el = e.currentTarget;
                const start = el.selectionStart;
                const end = el.selectionEnd;
                const val = el.value;

                if (e.shiftKey) {
                    let lineStart = val.lastIndexOf('\n', start - 1);
                    lineStart = lineStart === -1 ? 0 : lineStart + 1;
                    if (val.substring(lineStart, lineStart + 2) === '  ') {
                        const newVal = val.substring(0, lineStart) + val.substring(lineStart + 2);
                        updateLine(index, { content: newVal });
                        setTimeout(() => {
                            if (lineRefs.current[index]) {
                                const newCursor = Math.max(lineStart, start - 2);
                                lineRefs.current[index]!.setSelectionRange(newCursor, newCursor);
                            }
                        }, 0);
                    }
                } else {
                    const newVal = val.substring(0, start) + "  " + val.substring(end);
                    updateLine(index, { content: newVal });
                    setTimeout(() => {
                        if (lineRefs.current[index]) {
                            lineRefs.current[index]!.setSelectionRange(start + 2, start + 2);
                        }
                    }, 0);
                }
                return;
            }
        }

        if (e.key === 'Tab') {
            e.preventDefault();
            if (e.shiftKey) {
                if (currentData.depth > 0) {
                    saveCheckpoint();
                    updateLine(index, { depth: currentData.depth - 1 });
                }
            } else {
                if (index > 0) {
                    const prevLine = lineData[index - 1];
                    if (currentData.depth < prevLine.depth + 1 && prevLine.content.trim().length > 0) {
                        saveCheckpoint();
                        updateLine(index, { depth: currentData.depth + 1 });
                    }
                }
            }
            return;
        }

        if (e.key === 'Enter') {
            e.preventDefault();
            saveCheckpoint();
            const newLine: OutlinerLine = {
                depth: currentData.depth,
                content: '',
                rawContent: '',
                isCheckbox: false,
                checked: false,
                hasBullet: true,
                type: 'paragraph'
            };

            const newLines = [...lines];
            newLines.splice(index + 1, 0, serializeLine(newLine));
            updateDay(date, newLines.join('\n'));
            setFocusIndex(index + 1);
            return;
        }

        if (e.key === 'Backspace') {
            if (currentData.content === '' && currentData.type !== 'code') {
                e.preventDefault();
                saveCheckpoint();
                if (currentData.isCheckbox) {
                    updateLine(index, { isCheckbox: false, checked: false });
                    return;
                }
                if (currentData.depth > 0) {
                    updateLine(index, { depth: currentData.depth - 1 });
                    return;
                }
                const newLines = [...lines];
                newLines.splice(index, 1);
                updateDay(date, newLines.join('\n'));
                setFocusIndex(Math.max(0, index - 1));
            } else if (e.currentTarget.selectionStart === 0 && e.currentTarget.selectionEnd === 0 && index > 0) {
                // Check previous line type
                const prevLine = lineData[index - 1];

                // If previous line is a block type, move focus into it at the end
                if (prevLine.type === 'code' || prevLine.type === 'blockquote') {
                    e.preventDefault();
                    setFocusIndex(index - 1);
                    // Defer to ensure element is active
                    setTimeout(() => {
                        const el = lineRefs.current[index - 1];
                        if (el) el.setSelectionRange(el.value.length, el.value.length);
                    }, 0);
                    return;
                }

                e.preventDefault();
                saveCheckpoint();

                const mergedContent = prevLine.content + currentData.content;
                const newLines = [...lines];
                newLines[index - 1] = serializeLine({ ...prevLine, content: mergedContent });
                newLines.splice(index, 1);

                updateDay(date, newLines.join('\n'));
                setFocusIndex(index - 1);
            }
        }

        if (e.key === 'ArrowUp') {
            if (currentData.type === 'code' || currentData.type === 'blockquote') {
                if (e.currentTarget.selectionStart > 0) return;
            }
            e.preventDefault();
            const currentIndexInVisible = visibleItems.findIndex(v => v.realIndex === index);
            if (currentIndexInVisible > 0) {
                const prevVisible = visibleItems[currentIndexInVisible - 1];
                setFocusIndex(prevVisible.realIndex);

                // If moving UP into a code/quote block, move cursor to END
                if (prevVisible.data.type === 'code' || prevVisible.data.type === 'blockquote') {
                    setTimeout(() => {
                        const el = lineRefs.current[prevVisible.realIndex];
                        if (el) el.setSelectionRange(el.value.length, el.value.length);
                    }, 0);
                }
            }
        }

        if (e.key === 'ArrowDown') {
            if (currentData.type === 'code' || currentData.type === 'blockquote') {
                if (e.currentTarget.selectionStart < currentData.content.length) return;
            }
            e.preventDefault();
            const currentIndexInVisible = visibleItems.findIndex(v => v.realIndex === index);
            if (currentIndexInVisible !== -1 && currentIndexInVisible < visibleItems.length - 1) {
                const nextVisible = visibleItems[currentIndexInVisible + 1];
                setFocusIndex(nextVisible.realIndex);

                // If moving DOWN into a code/quote block, move cursor to START
                if (nextVisible.data.type === 'code' || nextVisible.data.type === 'blockquote') {
                    setTimeout(() => {
                        const el = lineRefs.current[nextVisible.realIndex];
                        if (el) el.setSelectionRange(0, 0);
                    }, 0);
                }
            }
        }
    };

    const handlePaste = (e: React.ClipboardEvent, index: number) => {
        e.preventDefault();
        const text = e.clipboardData.getData('text');
        if (!text) return;

        const currentLine = lineData[index];
        if (currentLine.type === 'code' || currentLine.type === 'blockquote') {
            const el = e.currentTarget as HTMLTextAreaElement;
            const start = el.selectionStart;
            const end = el.selectionEnd;
            const val = el.value;
            const newVal = val.substring(0, start) + text + val.substring(end);
            updateLine(index, { content: newVal });
            return;
        }

        saveCheckpoint();
        const rawPastedLines = text.split(/\r\n|\n|\r/);

        // Smart Markdown Parsing for Paste
        const condensedLines: string[] = [];
        let inCodeBlock = false;
        let codeBlockBuffer: string[] = [];
        let codeBlockIndent = '';
        let codeBlockLang = '';

        for (const rawLine of rawPastedLines) {
            const codeStart = rawLine.match(/^(\s*)```(\w*)/);

            if (!inCodeBlock && codeStart) {
                inCodeBlock = true;
                codeBlockIndent = codeStart[1];
                codeBlockLang = codeStart[2];
                continue;
            }

            if (inCodeBlock) {
                if (rawLine.trim().startsWith('```')) {
                    inCodeBlock = false;
                    const fullContent = codeBlockBuffer.join(CODE_NEWLINE_TOKEN);
                    const depth = Math.floor(codeBlockIndent.length / 2);
                    condensedLines.push(serializeLine({
                        depth,
                        content: fullContent.split(CODE_NEWLINE_TOKEN).join('\n'),
                        rawContent: fullContent,
                        isCheckbox: false, checked: false, hasBullet: true,
                        type: 'code',
                        language: codeBlockLang
                    }));
                    codeBlockBuffer = [];
                } else {
                    codeBlockBuffer.push(rawLine);
                }
            } else {
                condensedLines.push(rawLine);
            }
        }

        const currentDepth = lineData[index]?.depth || 0;
        const firstLineParsed = parseOutlinerLine(condensedLines[0]);
        const baseIndentDepth = firstLineParsed.depth;

        const newOutlinerLines: string[] = condensedLines.map(raw => {
            if (raw.trim().startsWith('- ```')) return raw;

            const parsed = parseOutlinerLine(raw);
            const relativeDepth = Math.max(0, parsed.depth - baseIndentDepth);
            return serializeLine({
                ...parsed,
                depth: currentDepth + relativeDepth,
                hasBullet: true
            });
        });

        const newLines = [...lines];
        if (lines.length > 0 && lineData[index].content.trim() === '') {
            newLines.splice(index, 1, ...newOutlinerLines);
            setFocusIndex(index + newLines.length - 1);
        } else {
            newLines.splice(index + 1, 0, ...newOutlinerLines);
            setFocusIndex(index + newLines.length);
        }
        updateDay(date, newLines.join('\n'));
    };

    const handleDragStart = (e: React.DragEvent, index: number) => {
        saveCheckpoint();
        setDraggedIndex(index);
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData('application/json', JSON.stringify({
            sourceDate: date,
            sourceIndex: index
        }));
        setSelectedIndices(new Set());
    };

    const handleDragOver = (e: React.DragEvent, overIndex: number) => {
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = "move";
        setDropTargetIndex(overIndex);
    };

    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        const finalIndex = dropTargetIndex !== null ? dropTargetIndex : lines.length;

        setDropTargetIndex(null);
        setDraggedIndex(null);

        try {
            const data = e.dataTransfer.getData('application/json');
            if (!data) return;
            const { sourceDate, sourceIndex } = JSON.parse(data);
            if (sourceDate) {
                moveLineBetweenDays(sourceDate, sourceIndex, date, finalIndex);
            }
        } catch (err) { console.error(err); }
    };

    // ---- Container-level Focus/Blur Logic ----

    const handleContainerClick = (e: React.MouseEvent) => {
        setSelectedIndices(new Set());

        if (isHtmlView) return;

        if (lines.length === 0) {
            updateDay(date, '- ');
            setFocusIndex(0);
            return;
        }

        const lastIdx = lines.length - 1;
        const el = lineRefs.current[lastIdx];
        if (el) {
            el.focus();
            const len = el.value.length;
            el.setSelectionRange(len, len);
            setFocusIndex(lastIdx);
        }
    };

    const handleContainerBlur = (e: React.FocusEvent) => {
        if (!containerRef.current?.contains(e.relatedTarget as Node)) {
            if (lines.length === 1) {
                const parsed = parseOutlinerLine(lines[0]);
                if (parsed.content.trim() === '' && !parsed.isCheckbox && parsed.type === 'paragraph') {
                    updateDay(date, '');
                }
            }
        }
    };

    useEffect(() => {
        const onGlobalKeyDown = (e: KeyboardEvent) => {
            if (selectedIndices.size > 0) {
                if (e.key === 'Backspace') {
                    e.preventDefault();
                    handleDeleteSelected();
                }
                if (e.key === 'Escape') {
                    setSelectedIndices(new Set());
                }
            }
        };

        const onGlobalCopy = (e: ClipboardEvent) => {
            if (focusIndex !== null && selectedIndices.size === 0) return;
            if (isHtmlView) return; // Allow default copy in HTML view
            handleCopy(e);
        };

        window.addEventListener('keydown', onGlobalKeyDown);
        window.addEventListener('copy', onGlobalCopy);

        return () => {
            window.removeEventListener('keydown', onGlobalKeyDown);
            window.removeEventListener('copy', onGlobalCopy);
        };
    }, [selectedIndices, lines, focusIndex, isHtmlView]);

    const containerMinHeight = isToday ? 'min-h-[50vh]' : 'min-h-[150px]';

    return (
        <div
            id={`day-${date}`}
            ref={containerRef}
            className={`w-full max-w-3xl mx-auto px-6 pt-8 pb-4 ${containerMinHeight} transition-colors flex flex-col ${dropTargetIndex !== null && draggedIndex === null ? 'bg-blue-50/20' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setDropTargetIndex(lines.length); }}
            onDragLeave={() => setDropTargetIndex(null)}
            onDrop={handleDrop}
            onClick={handleContainerClick}
            onBlur={handleContainerBlur}
        >
            <div className="border-t border-slate-300 w-full mb-2" />

            <div className="py-2 mb-2 flex justify-between items-baseline select-none group/header">
                <div className="flex items-baseline gap-3">
                    <h2 className={`text-lg font-normal tracking-tight ${isToday ? 'text-blue-600' : 'text-slate-500'}`}>
                        {formatDateDisplay(date)}
                    </h2>
                    {isToday && <span className="text-[10px] font-medium text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full uppercase tracking-wide">Today</span>}
                </div>

                <button
                    onClick={(e) => { e.stopPropagation(); setIsHtmlView(!isHtmlView); }}
                    className={`p-1.5 rounded transition-all ${isHtmlView ? 'text-blue-600 bg-blue-50 opacity-100' : 'text-slate-400 opacity-40 hover:opacity-100 hover:text-slate-600 hover:bg-slate-100'}`}
                    title="Toggle Simple HTML View for Copying"
                >
                    <FileText size={16} />
                </button>
            </div>

            {/* Overdue Tasks Section */}
            {isToday && overdueTasks.length > 0 && (
                <div className="mb-6 bg-red-50/50 border border-red-100 rounded-lg overflow-hidden transition-all">
                    <div
                        className="flex items-center gap-2 p-3 cursor-pointer hover:bg-red-100/50 transition-colors select-none"
                        onClick={(e) => { e.stopPropagation(); setIsOverdueCollapsed(!isOverdueCollapsed); }}
                    >
                        <AlertCircle className="text-red-500 shrink-0" size={16} />
                        <h3 className="text-[11px] font-bold text-red-800 uppercase tracking-wider flex-1">Overdue Tasks ({overdueTasks.length})</h3>
                        {isOverdueCollapsed ? <ChevronRight size={14} className="text-red-400" /> : <ChevronDown size={14} className="text-red-400" />}
                    </div>

                    {!isOverdueCollapsed && (
                        <div className="px-3 pb-3 space-y-1">
                            {overdueTasks.map((item) => (
                                <div
                                    key={item.id}
                                    className="flex items-baseline gap-2 text-sm text-red-700/90 hover:bg-red-100/60 p-1.5 rounded cursor-pointer group/task transition-colors"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        const el = document.getElementById(`day-${item.date}`);
                                        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                    }}
                                >
                                    <span className="text-[10px] font-mono bg-red-100 text-red-600 px-1.5 py-0.5 rounded shrink-0 group-hover/task:bg-red-200 transition-colors border border-red-200">
                                        {formatDateShort(item.dueDate)}
                                    </span>
                                    <span className="leading-relaxed break-words">{item.content}</span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* Future Tasks Section */}
            {isToday && futureTasks.length > 0 && (
                <div className="mb-6 bg-indigo-50/40 border border-indigo-100 rounded-lg overflow-hidden transition-all">
                    <div
                        className="flex items-center gap-2 p-3 cursor-pointer hover:bg-indigo-100/40 transition-colors select-none"
                        onClick={(e) => { e.stopPropagation(); setIsFutureCollapsed(!isFutureCollapsed); }}
                    >
                        <Calendar className="text-indigo-500 shrink-0" size={16} />
                        <h3 className="text-[11px] font-bold text-indigo-800 uppercase tracking-wider flex-1">Upcoming Tasks ({futureTasks.length})</h3>
                        {isFutureCollapsed ? <ChevronRight size={14} className="text-indigo-400" /> : <ChevronDown size={14} className="text-indigo-400" />}
                    </div>

                    {!isFutureCollapsed && (
                        <div className="px-3 pb-3 space-y-1">
                            {futureTasks.map((item) => (
                                <div
                                    key={item.id}
                                    className="flex items-baseline gap-2 text-sm text-indigo-700/90 hover:bg-indigo-100/50 p-1.5 rounded cursor-pointer group/task transition-colors"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        const el = document.getElementById(`day-${item.date}`);
                                        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                    }}
                                >
                                    <span className="text-[10px] font-mono bg-indigo-100/70 text-indigo-600 px-1.5 py-0.5 rounded shrink-0 group-hover/task:bg-indigo-200 transition-colors border border-indigo-200">
                                        {formatDateShort(item.dueDate)}
                                    </span>
                                    <span className="leading-relaxed break-words">{item.content}</span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {isHtmlView ? (
                <div className="pl-8 py-2 select-text cursor-text">
                    <HtmlTreeRenderer nodes={htmlTree} />
                </div>
            ) : (
                <div className="flex flex-col relative flex-1">
                    {/* Ghost Row for Height Stability on Empty Days */}
                    {lines.length === 0 && (
                        <div className="relative flex items-start min-h-[28px] pointer-events-none select-none">
                            <div className="absolute left-0 top-0 flex items-center w-[2rem] z-10 pt-1.5" style={{ left: 'calc(1.5rem - 2rem)' }}>
                                <div className="w-1.5 h-1.5 rounded-full bg-slate-300 mx-auto" />
                            </div>
                        </div>
                    )}

                    {visibleItems.map(({ realIndex, data, hasChildren, isChildOfCollapsed }) => {
                        if (isChildOfCollapsed) return null;

                        const isSelected = selectedIndices.has(realIndex);

                        // Calculate indentation capabilities
                        const canOutdent = data.depth > 0;
                        let canIndent = false;
                        if (realIndex > 0) {
                            const prevLine = lineData[realIndex - 1];
                            // Logic mirrors handleApplyFormat validation
                            if (data.depth < prevLine.depth + 1 && prevLine.content.trim().length > 0) {
                                canIndent = true;
                            }
                        }

                        return (
                            <React.Fragment key={realIndex}>
                                {dropTargetIndex === realIndex && <div className="h-0.5 bg-blue-500 rounded-full mx-1 my-0.5" />}

                                <div className="relative group/row">
                                    {focusIndex === realIndex && settings.showToolbar && (
                                        <FloatingToolbar
                                            onApplyFormat={handleApplyFormat}
                                            lineData={data}
                                            canIndent={canIndent}
                                            canOutdent={canOutdent}
                                            isExpanded={isToolbarExpanded}
                                            onToggleExpand={() => setIsToolbarExpanded(!isToolbarExpanded)}
                                        />
                                    )}
                                    <OutlinerRow
                                        index={realIndex}
                                        pageDate={date}
                                        data={data}
                                        hasChildren={hasChildren}
                                        isCollapsed={collapsedIndices.has(realIndex)}
                                        isFocused={focusIndex === realIndex}
                                        isSelected={isSelected}
                                        isDragged={draggedIndex === realIndex}
                                        onFocus={() => handleFocus(realIndex)}
                                        onChange={(val) => handleLineChange(realIndex, val)}
                                        onUpdateLine={(updates) => updateLine(realIndex, updates)}
                                        onKeyDown={(e) => handleKeyDown(e, realIndex)}
                                        onPaste={(e) => handlePaste(e, realIndex)}
                                        onToggleCollapse={() => handleToggleCollapse(realIndex)}
                                        onToggleCheck={() => updateLine(realIndex, { checked: !data.checked })}
                                        onDragStart={handleDragStart}
                                        onDragOver={handleDragOver}
                                        onSelectionClick={handleGripClick}
                                        inputRef={(el) => { lineRefs.current[realIndex] = el; }}
                                    />
                                </div>
                            </React.Fragment>
                        );
                    })}

                    {dropTargetIndex === lines.length && <div className="h-0.5 bg-blue-500 rounded-full mx-1 my-0.5" />}

                    {/* Flex spacer to ensure clicks below content are captured by container */}
                    <div className="flex-1 cursor-text min-h-[20px]" />
                </div>
            )}

            {selectedIndices.size > 0 && (
                <div className="fixed bottom-24 left-1/2 -translate-x-1/2 bg-slate-800 text-white px-4 py-2 rounded-full shadow-xl flex items-center gap-4 z-50 animate-in fade-in slide-in-from-bottom-4">
                    <span className="text-xs font-medium">{selectedIndices.size} selected</span>
                    <div className="h-4 w-px bg-slate-600" />
                    <button onClick={() => handleCopy()} className="hover:text-blue-300 transition-colors"><Copy size={16} /></button>
                    <button onClick={handleDeleteSelected} className="hover:text-red-300 transition-colors"><Trash2 size={16} /></button>
                </div>
            )}

        </div>
    );
};

// ---- Toolbar Component ----
const FloatingToolbar: React.FC<{
    onApplyFormat: (format: 'h1' | 'h2' | 'h3' | 'quote' | 'todo' | 'code' | 'indent' | 'outdent' | 'paragraph') => void;
    lineData: OutlinerLine;
    canIndent: boolean;
    canOutdent: boolean;
    isExpanded: boolean;
    onToggleExpand: () => void;
}> = ({ onApplyFormat, lineData, canIndent, canOutdent, isExpanded, onToggleExpand }) => {

    // Calculate alignment with text
    // Shift left by approx 2rem to align with bullet area/gutter
    // Original was (depth * 1.5) - 0.5. We want to move it left by one block (approx 1.5rem?)
    // Let's try moving it to the left of the bullet.
    const leftOffset = `${(lineData.depth * 1.5) - 4.5}rem`;

    const handleHeaderClick = () => {
        if (lineData.type === 'h1') onApplyFormat('h2');
        else if (lineData.type === 'h2') onApplyFormat('h3');
        else if (lineData.type === 'h3') onApplyFormat('paragraph');
        else onApplyFormat('h1');
    };

    const btnClass = (active: boolean, disabled: boolean = false) =>
        `p-1 rounded transition-colors ${disabled
            ? 'text-slate-200 cursor-not-allowed'
            : active
                ? 'text-blue-600 bg-blue-50 hover:bg-blue-100'
                : 'text-slate-500 hover:bg-slate-200'
        }`;

    const isHeader = ['h1', 'h2', 'h3'].includes(lineData.type);

    return (
        <div
            className={`absolute z-20 flex items-center bg-white border border-slate-200 shadow-sm rounded-md transition-all duration-300 ease-in-out overflow-hidden whitespace-nowrap ${isExpanded ? '-top-9 p-0.5 gap-0.5 opacity-100 max-w-[300px]' : 'top-0.5 p-0 opacity-80 hover:opacity-100 max-w-[24px]'}`}
            style={{ left: leftOffset }}
            onMouseDown={(e) => e.preventDefault()}
        >
            {isExpanded ? (
                <div className="flex items-center gap-0.5 animate-in fade-in duration-300">
                    {/* Mutually Exclusive Block Types Group */}
                    <button className={btnClass(isHeader)} onClick={handleHeaderClick} title="Heading">
                        {lineData.type === 'h2' ? <Heading2 size={14} /> : lineData.type === 'h3' ? <Heading3 size={14} /> : <Heading1 size={14} />}
                    </button>
                    <button className={btnClass(lineData.isCheckbox)} onClick={() => onApplyFormat('todo')} title="Task"><ListTodo size={14} /></button>
                    <button className={btnClass(lineData.type === 'blockquote')} onClick={() => onApplyFormat('quote')} title="Quote"><Quote size={14} /></button>
                    <button className={btnClass(lineData.type === 'code')} onClick={() => onApplyFormat('code')} title="Code Block"><Code2 size={14} /></button>

                    <div className="w-px h-3 bg-slate-200 mx-1" />

                    {/* Indentation Group */}
                    <button
                        className={btnClass(false, !canOutdent)}
                        onClick={() => canOutdent && onApplyFormat('outdent')}
                        title="Outdent"
                        disabled={!canOutdent}
                    >
                        <IndentDecrease size={14} />
                    </button>
                    <button
                        className={btnClass(false, !canIndent)}
                        onClick={() => canIndent && onApplyFormat('indent')}
                        title="Indent"
                        disabled={!canIndent}
                    >
                        <IndentIncrease size={14} />
                    </button>
                </div>
            ) : (
                <button
                    className="p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-100 w-full h-full flex items-center justify-center transition-colors"
                    onClick={onToggleExpand}
                    title="Show Toolbar"
                >
                    <MoreHorizontal size={12} />
                </button>
            )}
        </div>
    );
};


// ---- HTML View Components ----

const HtmlTreeRenderer: React.FC<{ nodes: TreeNode[] }> = ({ nodes }) => {
    if (nodes.length === 0) return null;
    return (
        <ul className="list-disc pl-6 my-1">
            {nodes.map((node, i) => (
                <li key={i} className="text-slate-800 mb-1 leading-relaxed">
                    <HtmlContent data={node.data} />
                    {node.children.length > 0 && <HtmlTreeRenderer nodes={node.children} />}
                </li>
            ))}
        </ul>
    );
};

const HtmlContent: React.FC<{ data: OutlinerLine }> = ({ data }) => {
    const content = data.content;

    if (data.type === 'code') {
        return (
            <pre className="bg-slate-100 p-2 rounded-md font-mono text-sm my-1 whitespace-pre-wrap break-all"><code>{content}</code></pre>
        );
    }

    if (data.type === 'h1') return <h1 style={{ margin: 0, display: 'inline', fontSize: '1.5em', fontWeight: 'bold' }}>{content}</h1>;
    if (data.type === 'h2') return <h2 style={{ margin: 0, display: 'inline', fontSize: '1.25em', fontWeight: 'bold' }}>{content}</h2>;
    if (data.type === 'h3') return <h3 style={{ margin: 0, display: 'inline', fontSize: '1.1em', fontWeight: 'bold' }}>{content}</h3>;

    if (data.type === 'blockquote') {
        return <blockquote style={{ margin: 0, paddingLeft: '1rem', borderLeft: '4px solid #cbd5e1', fontStyle: 'italic', display: 'inline-block', width: '100%' }} className="whitespace-pre-wrap">{content}</blockquote>;
    }
    if (data.type === 'hr') return <hr className="my-2 border-slate-300" />;

    if (data.isCheckbox) {
        return (
            <span className="whitespace-pre-wrap">
                {data.checked ? '☑ ' : '☐ '}
                {content}
            </span>
        );
    }
    return <span className="whitespace-pre-wrap">{content}</span>;
};

const OutlinerRow: React.FC<{
    index: number,
    pageDate: string,
    data: OutlinerLine,
    hasChildren: boolean,
    isCollapsed: boolean,
    isFocused: boolean,
    isSelected: boolean,
    isDragged: boolean,
    onFocus: () => void,
    onChange: (val: string) => void,
    onUpdateLine: (updates: Partial<OutlinerLine>) => void,
    onKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void,
    onPaste: (e: React.ClipboardEvent) => void,
    onToggleCollapse: () => void,
    onToggleCheck: () => void,
    onDragStart: (e: React.DragEvent, idx: number) => void,
    onDragOver: (e: React.DragEvent, idx: number) => void,
    onSelectionClick: (e: React.MouseEvent, idx: number) => void,
    inputRef: React.Ref<HTMLTextAreaElement>
}> = ({
    index, pageDate, data, hasChildren, isCollapsed, isFocused, isSelected, isDragged,
    onFocus, onChange, onUpdateLine, onKeyDown, onPaste, onToggleCollapse, onToggleCheck,
    onDragStart, onDragOver, onSelectionClick, inputRef
}) => {

        const paddingLeft = `${(data.depth * 1.5) + 1.5}rem`;
        const localRef = useRef<HTMLTextAreaElement>(null);

        // Derived Task Metadata for visual badges
        const taskMeta = useMemo(() => {
            if (data.isCheckbox) {
                const { dueDate } = parseTaskMetadata(data.content, pageDate);
                const isToday = dueDate === getTodayISO();
                const isOverdue = isPastDate(dueDate);
                const isPageDate = dueDate === pageDate;

                return { dueDate, isToday, isOverdue, isPageDate };
            }
            return null;
        }, [data.content, data.isCheckbox, pageDate]);

        useLayoutEffect(() => {
            if (isFocused && localRef.current && data.type !== 'code') {
                localRef.current.style.height = 'auto';
                localRef.current.style.height = localRef.current.scrollHeight + 'px';
            }
        }, [isFocused, data.content]);

        useLayoutEffect(() => {
            if (isFocused && localRef.current) {
                if (data.type !== 'code') {
                    if (document.activeElement === localRef.current) {
                        // maintain cursor
                    }
                }
            }
        }, [isFocused]);

        const getRowStyle = () => {
            switch (data.type) {
                case 'h1': return '';
                case 'h2': return '';
                case 'h3': return '';
                default: return '';
            }
        };

        const getTextStyle = () => {
            switch (data.type) {
                case 'h1': return 'text-3xl font-semibold text-slate-900 leading-tight';
                case 'h2': return 'text-2xl font-medium text-slate-900 leading-tight';
                case 'h3': return 'text-xl font-medium text-slate-800 leading-snug';
                case 'blockquote': return 'border-l-4 border-slate-300 pl-4 italic text-slate-600 whitespace-pre-wrap leading-relaxed';
                case 'hr': return '';
                default:
                    return data.checked ? 'line-through text-slate-300 leading-relaxed' : 'text-slate-700 font-light leading-relaxed';
            }
        };

        const getBulletStyle = () => {
            switch (data.type) {
                case 'h1': return 'pt-3.5';
                case 'h2': return 'pt-2.5';
                case 'h3': return 'pt-2';
                case 'blockquote': return 'pt-0.5';
                case 'code': return 'pt-4';
                // Standard items now rely on items-baseline from container, no manual pt needed for exact alignment
                default: return '';
            }
        };

        if (data.type === 'hr') {
            return (
                <div
                    className={`relative group/line flex items-center h-[1rem] my-2 ${isSelected ? 'bg-blue-50/50' : ''}`}
                    onClick={(e) => { e.stopPropagation(); onFocus(); }}
                    data-row-index={index}
                >
                    <div className="absolute left-0 top-0 bottom-0 flex items-center w-[2rem] z-10" style={{ left: `calc(${paddingLeft} - 2rem)` }}>
                        <div
                            className="p-1 -ml-10 cursor-grab text-slate-300 opacity-0 group-hover/line:opacity-100"
                            draggable="true"
                            onDragStart={(e) => onDragStart(e, index)}
                            onClick={(e) => onSelectionClick(e, index)}
                        ><GripVertical size={14} /></div>
                        <div className={`w-1.5 h-1.5 rounded-full transition-colors bg-slate-300 group-hover/line:bg-slate-400 mx-auto`} />
                    </div>
                    <div className="w-full border-t border-slate-200" style={{ marginLeft: paddingLeft }} />
                    {isFocused && (
                        <textarea
                            ref={localRef}
                            className="opacity-0 w-0 h-0 overflow-hidden absolute"
                            value="---"
                            onChange={() => { }}
                            onKeyDown={onKeyDown}
                            autoFocus
                        />
                    )}
                </div>
            )
        }

        return (
            <div
                className={`relative group/line flex items-baseline min-h-[28px] transition-all ${getRowStyle()} ${isDragged ? 'opacity-30' : ''} ${isSelected ? 'bg-blue-50/50 rounded-md' : ''}`}
                onDragOver={(e) => onDragOver(e, index)}
                onClick={(e) => {
                    e.stopPropagation();
                    onFocus();
                }}
                data-row-index={index}
            >
                <div
                    className={`absolute left-0 top-0 flex items-center h-7 w-[2rem] z-10 ${getBulletStyle()}`}
                    style={{ left: `calc(${paddingLeft} - 0.75rem)` }}
                >
                    <div
                        className="p-1 -ml-10 cursor-grab active:cursor-grabbing text-slate-300 hover:text-slate-500 opacity-0 group-hover/line:opacity-100 transition-opacity"
                        draggable="true"
                        onDragStart={(e) => onDragStart(e, index)}
                        onMouseDown={(e) => onSelectionClick(e, index)}
                        onClick={(e) => onSelectionClick(e, index)}
                    >
                        <GripVertical size={14} />
                    </div>

                    <div className="flex items-center justify-center w-6 h-6 relative">
                        {hasChildren && (
                            <button
                                onClick={(e) => { e.stopPropagation(); onToggleCollapse(); }}
                                className="absolute -left-2 text-slate-400 hover:text-slate-600 p-0.5 rounded hover:bg-slate-200/50"
                            >
                                {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                            </button>
                        )}

                        {data.isCheckbox ? (
                            <button
                                onClick={(e) => { e.stopPropagation(); onToggleCheck(); }}
                                className={`transition-colors ${data.checked ? 'text-slate-300' : 'text-slate-300 hover:text-blue-400'}`}
                            >
                                {data.checked ? <CheckCircle2 size={16} /> : <Circle size={16} />}
                            </button>
                        ) : (
                            <div className={`w-1.5 h-1.5 rounded-full transition-colors bg-slate-300 group-hover/line:bg-slate-400`} />
                        )}
                    </div>
                </div>

                <div className="flex-1 flex flex-wrap gap-2 items-baseline" style={{ paddingLeft }}>
                    <div className="flex-1 min-w-0">
                        {data.type === 'code' ? (
                            <CodeBlockEditor
                                data={data}
                                isFocused={isFocused}
                                onChange={onChange}
                                onUpdateLine={onUpdateLine}
                                onKeyDown={onKeyDown}
                                inputRef={(el) => {
                                    localRef.current = el;
                                    if (typeof inputRef === 'function') inputRef(el);
                                    else if (inputRef) (inputRef as React.MutableRefObject<HTMLTextAreaElement | null>).current = el;
                                }}
                            />
                        ) : (
                            <>
                                {isFocused ? (
                                    <textarea
                                        ref={(el) => {
                                            localRef.current = el;
                                            if (typeof inputRef === 'function') inputRef(el);
                                            else if (inputRef) (inputRef as React.MutableRefObject<HTMLTextAreaElement | null>).current = el;
                                        }}
                                        value={data.content}
                                        onChange={(e) => onChange(e.target.value)}
                                        onKeyDown={onKeyDown}
                                        onPaste={onPaste}
                                        rows={1}
                                        className={`w-full bg-transparent resize-none outline-none px-0 pt-0 pb-1 m-0 overflow-hidden font-sans block ${getTextStyle()}`}
                                        style={{ minHeight: '24px' }}
                                        autoFocus
                                        spellCheck="false"
                                        onInput={(e) => {
                                            const target = e.target as HTMLTextAreaElement;
                                            target.style.height = 'auto';
                                            target.style.height = target.scrollHeight + 'px';
                                        }}
                                    />
                                ) : (
                                    <div
                                        className={`min-h-[24px] w-full whitespace-pre-wrap break-words ${getTextStyle()}`}
                                    >
                                        {formatInlineText(data.content) || <br />}
                                    </div>
                                )}
                            </>
                        )}
                    </div>

                    {/* Due Date Badges for Tasks */}
                    {taskMeta && !data.checked && (
                        <div className="shrink-0 select-none">
                            {taskMeta.isToday ? (
                                <span className="text-[10px] font-medium text-blue-600 bg-blue-50 px-2 py-0.5 rounded flex items-center gap-1">
                                    Due Today
                                </span>
                            ) : taskMeta.isOverdue ? (
                                <span className="text-[10px] font-medium text-red-600 bg-red-50 px-2 py-0.5 rounded flex items-center gap-1">
                                    Overdue
                                </span>
                            ) : (!taskMeta.isPageDate) ? (
                                <span className="text-[10px] font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded flex items-center gap-1">
                                    Due {formatDateShort(taskMeta.dueDate)}
                                </span>
                            ) : null}
                        </div>
                    )}
                </div>
            </div>
        );
    };

const CodeBlockEditor: React.FC<{
    data: OutlinerLine,
    isFocused: boolean,
    onChange: (val: string) => void,
    onUpdateLine: (updates: Partial<OutlinerLine>) => void,
    onKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void,
    inputRef: React.Ref<HTMLTextAreaElement>
}> = ({ data, isFocused, onChange, onUpdateLine, onKeyDown, inputRef }) => {

    const languages = ['javascript', 'typescript', 'python', 'css', 'html', 'bash', 'json', 'sql', 'markdown'];
    const internalRef = useRef<HTMLTextAreaElement | null>(null);

    useLayoutEffect(() => {
        if (internalRef.current) {
            internalRef.current.style.height = 'auto';
            internalRef.current.style.height = internalRef.current.scrollHeight + 'px';
        }
    }, [data.content, isFocused]);

    useEffect(() => {
        if (!isFocused && (window as any).Prism) {
            Prism.highlightAll();
        }
    }, [data.content, isFocused, data.language]);

    return (
        <div className={`relative my-2 rounded-lg border border-slate-200 overflow-hidden group/code transition-colors ${isFocused ? 'bg-slate-100' : 'bg-slate-200/60'}`}>
            <div className="absolute right-2 top-2 z-20 opacity-50 hover:opacity-100 transition-opacity flex gap-2">
                <select
                    className="text-[10px] bg-white border border-slate-200 rounded px-2 py-1 text-slate-500 outline-none cursor-pointer hover:border-blue-400"
                    value={data.language || 'javascript'}
                    onChange={(e) => onUpdateLine({ language: e.target.value })}
                    onClick={(e) => e.stopPropagation()}
                >
                    {languages.map(l => <option key={l} value={l}>{l}</option>)}
                </select>
            </div>

            <div className="p-4 text-sm font-mono">
                {isFocused ? (
                    <textarea
                        ref={(el) => {
                            internalRef.current = el;
                            if (typeof inputRef === 'function') inputRef(el);
                            else if (inputRef) (inputRef as React.MutableRefObject<HTMLTextAreaElement | null>).current = el;
                        }}
                        value={data.content}
                        onChange={(e) => onChange(e.target.value)}
                        onKeyDown={onKeyDown}
                        className="w-full bg-transparent resize-none outline-none text-slate-800 font-mono p-0 block"
                        spellCheck="false"
                        autoFocus
                        style={{ minHeight: '40px' }}
                        onInput={(e) => {
                            const target = e.target as HTMLTextAreaElement;
                            target.style.height = 'auto';
                            target.style.height = target.scrollHeight + 'px';
                        }}
                    />
                ) : (
                    <pre className={`language-${data.language || 'javascript'}`}>
                        <code>{data.content}</code>
                    </pre>
                )}
            </div>
        </div>
    );
};

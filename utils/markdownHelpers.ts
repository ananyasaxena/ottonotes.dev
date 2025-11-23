
import React from 'react';
import { Link } from 'react-router-dom';
import { TodoItem, TreeNode, OutlinerLine, LineType } from '../types';
import * as chrono from 'chrono-node';

export const TODO_TAG = '[]'; 
export const DONE_TAG = '[x]';

const TODO_REGEX = /^(\s*)(-|\*)?\s?\[\s*\]\s?(.*)$/;
const DONE_REGEX = /^(\s*)(-|\*)?\s?\[\s*[xX]\s*\]\s?(.*)$/;

// Regex to detect the start of a code block: ```lang
// We use [\s\S]* to match ANY character including newlines and our special separators
const CODE_BLOCK_REGEX = /^(\s*)(?:([-*]|\d+\.)\s+)?```(\w*)\s*([\s\S]*)$/;

// Basic outliner regex
// Updated capture group 4 to [\s\S]* to ensure it captures \u2028 line separators
const OUTLINER_REGEX = /^(\s*)(?:([-*]|\d+\.)\s+)?(?:(\[\s*[xX ]?\s*\])\s+)?([\s\S]*)$/;

// Regex for hashtags: #word (alphanumeric + underscore)
// Must be preceded by space or start of line to avoid matching inside urls/words (simplified)
export const HASHTAG_REGEX = /(?<=^|\s)(#\w+)/g;

// We use the Line Separator character to store newlines within a single outliner row string
export const CODE_NEWLINE_TOKEN = '\u2028'; 

export const parseTaskMetadata = (text: string, referenceDate: string): { dueDate: string } => {
    // Use the referenceDate (the page's date) as the "now" for 'tomorrow', 'next friday' etc.
    // We create a Date object from the reference string (YYYY-MM-DD)
    // We set the time to noon to avoid timezone edge cases shifting the day
    const [y, m, d] = referenceDate.split('-').map(Number);
    const refDateObj = new Date(y, m - 1, d, 12, 0, 0);
    
    const parsed = chrono.parse(text, refDateObj);
    
    if (parsed.length > 0) {
        const date = parsed[0].start.date();
        // Format back to YYYY-MM-DD using local time components
        const offset = date.getTimezoneOffset() * 60000;
        const localISO = (new Date(date.getTime() - offset)).toISOString().slice(0, 10);
        return { dueDate: localISO };
    }

    return { dueDate: referenceDate }; // Default to creation date
};

export const parseTodos = (date: string, content: string): TodoItem[] => {
  if (!content) return [];
  
  return content.split('\n').map((line, index) => {
    const todoMatch = line.match(TODO_REGEX);
    const doneMatch = line.match(DONE_REGEX);
    
    if (!todoMatch && !doneMatch) return null;

    const isCompleted = !!doneMatch;
    const match = todoMatch || doneMatch;
    
    const displayContent = match ? match[3].trim() : line;
    const { dueDate } = parseTaskMetadata(displayContent, date);

    return {
      id: `${date}-${index}`,
      date,
      content: displayContent,
      isCompleted,
      originalText: line,
      dueDate
    };
  }).filter((item): item is TodoItem => item !== null);
};

export const toggleLineStatus = (content: string, lineContent: string, isCompleted: boolean): string => {
  const lines = content.split('\n');
  const index = lines.findIndex(l => l === lineContent);
  
  if (index === -1) return content;

  const line = lines[index];
  
  if (isCompleted) {
    lines[index] = line.replace(/\[\s*[xX]\s*\]/, '[]');
  } else {
    if (line.match(/\[\s*\]/)) {
        lines[index] = line.replace(/\[\s*\]/, '[x]');
    }
  }
  return lines.join('\n');
};

export const removeLine = (content: string, lineContent: string): string => {
    const lines = content.split('\n');
    const index = lines.findIndex(l => l === lineContent);
    if (index !== -1) {
        lines.splice(index, 1);
    }
    return lines.join('\n');
};

export const appendLine = (content: string, newLine: string): string => {
    if (!content) return newLine;
    return `${content}\n${newLine}`;
};

export const autoFormatLine = (line: string): string => {
    if (/#TODO/i.test(line)) {
        return line.replace(/#TODO/i, '[]').replace(/\s+\[\]/, ' []');
    }
    return line;
};

export const extractTags = (text: string): string[] => {
    const matches = text.match(HASHTAG_REGEX);
    return matches ? matches.map(t => t.trim()) : [];
};

export const buildTreeFromLines = (lines: OutlinerLine[]): TreeNode[] => {
    const root: TreeNode[] = [];
    const stack: { node: TreeNode; depth: number }[] = [];

    lines.forEach(line => {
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
};

export const parseOutlinerLine = (line: string): OutlinerLine => {
    // Check for Code Block First
    const codeMatch = line.match(CODE_BLOCK_REGEX);
    if (codeMatch) {
        const indent = codeMatch[1] || '';
        const language = codeMatch[3] || 'javascript'; // default
        // The content might contain our tokenized newlines
        const rawContent = codeMatch[4] || '';
        const displayContent = rawContent.split(CODE_NEWLINE_TOKEN).join('\n');

        return {
            depth: Math.floor(indent.length / 2),
            content: displayContent,
            rawContent: rawContent,
            isCheckbox: false,
            checked: false,
            hasBullet: true, // We render a bullet next to the code block
            type: 'code',
            language: language
        };
    }

    const match = line.match(OUTLINER_REGEX);
    if (!match) {
        // Check for HR
        if (/^\s*(-{3,}|\*{3,})$/.test(line)) {
             return { depth: 0, content: '', rawContent: '', isCheckbox: false, checked: false, hasBullet: false, type: 'hr' };
        }
        return { depth: 0, content: line, rawContent: line, isCheckbox: false, checked: false, hasBullet: false, type: 'paragraph' };
    }

    const indent = match[1] || '';
    const bullet = match[2];
    const checkbox = match[3];
    let content = match[4] || '';

    const depth = Math.floor(indent.length / 2);
    const isCheckbox = !!checkbox;
    const checked = isCheckbox ? /\[\s*[xX]\s*\]/.test(checkbox) : false;
    
    let type: LineType = 'paragraph';
    
    // Headers
    const headerMatch = content.match(/^(#{1,3})\s+(.*)$/);
    if (headerMatch) {
        type = `h${headerMatch[1].length}` as LineType;
        content = headerMatch[2];
    } 
    // Blockquote
    else if (content.startsWith('> ')) {
        type = 'blockquote';
        const raw = content.substring(2);
        // Decode newlines for blockquotes too
        content = raw.split(CODE_NEWLINE_TOKEN).join('\n');
    }
    // HR (if typed as bullet item)
    else if (/^(-{3,}|\*{3,})$/.test(content)) {
        type = 'hr';
        content = '';
    }

    return {
        depth,
        content,
        rawContent: content,
        isCheckbox,
        checked,
        hasBullet: !!bullet,
        type,
        language: undefined
    };
};

export const serializeLine = (data: OutlinerLine): string => {
    const indent = '  '.repeat(data.depth);
    
    if (data.type === 'code') {
        // Re-encode newlines to our token
        const encodedContent = data.content.split('\n').join(CODE_NEWLINE_TOKEN);
        return `${indent}- \`\`\`${data.language || ''} ${encodedContent}`;
    }

    if (data.type === 'hr') {
        return `${indent}---`;
    }

    let prefix = '- ';
    if (data.isCheckbox) {
        prefix = `- ${data.checked ? '[x]' : '[ ]'} `;
    }

    let contentPrefix = '';
    if (data.type === 'h1') contentPrefix = '# ';
    if (data.type === 'h2') contentPrefix = '## ';
    if (data.type === 'h3') contentPrefix = '### ';
    if (data.type === 'blockquote') {
        // Blockquote prefix + encoded newlines
        const encodedContent = data.content.split('\n').join(CODE_NEWLINE_TOKEN);
        return `${indent}- > ${encodedContent}`;
    }

    return `${indent}${prefix}${contentPrefix}${data.content}`;
};

export const formatInlineText = (text: string): React.ReactNode[] => {
    // Pattern: 
    // 1. Code block (`...`) 
    // 2. Link ([...](...))
    // 3. Bold+Italic (***...***)
    // 4. Bold (**...**)
    // 5. Italic (*...*)
    // 6. Strikethrough (~~...~~)
    // 7. Hashtags (#tag)
    
    const parts = text.split(/(`[^`]+`|\[.*?\]\(.*?\)|\*\*\*.*?\*\*\*|\*\*.*?\*\*|\*.*?\*|~~.*?~~|(?<=^|\s)#\w+)/g);
    
    return parts.map((part, i) => {
        // Inline Code
        if (part.startsWith('`') && part.endsWith('`')) {
            return React.createElement('code', { 
                key: i, 
                className: "font-mono text-xs bg-slate-200 text-slate-800 px-1 py-0.5 rounded border border-slate-300 mx-0.5" 
            }, part.slice(1, -1));
        }
        // Link
        const linkMatch = part.match(/^\[(.*?)\]\((.*?)\)$/);
        if (linkMatch) {
            return React.createElement('a', {
                key: i,
                href: linkMatch[2],
                target: "_blank",
                rel: "noopener noreferrer",
                className: "text-blue-600 hover:underline cursor-pointer z-20 relative"
            }, linkMatch[1]);
        }
        // Bold + Italic
        if (part.startsWith('***') && part.endsWith('***')) {
             return React.createElement('strong', { key: i, className: "font-semibold italic text-slate-900" }, part.slice(3, -3));
        }
        // Bold
        if (part.startsWith('**') && part.endsWith('**')) {
            return React.createElement('strong', { key: i, className: "font-semibold text-slate-900" }, part.slice(2, -2));
        }
        // Italic
        if (part.startsWith('*') && part.endsWith('*')) {
            return React.createElement('em', { key: i, className: "italic text-slate-600" }, part.slice(1, -1));
        }
        // Strikethrough
        if (part.startsWith('~~') && part.endsWith('~~')) {
            return React.createElement('s', { key: i, className: "text-slate-300" }, part.slice(2, -2));
        }
        // Hashtag
        if (part.match(/^#\w+$/)) {
            return React.createElement(Link, {
                key: i, 
                to: `/search?q=${encodeURIComponent(part)}`,
                className: "text-blue-500 font-medium hover:underline z-20 relative",
                onClick: (e: React.MouseEvent) => e.stopPropagation()
            }, part);
        }
        return part;
    });
};

export const applyFormatToLine = (current: OutlinerLine, format: 'h1' | 'h2' | 'h3' | 'quote' | 'todo' | 'code' | 'indent' | 'outdent' | 'paragraph'): OutlinerLine => {
    const updated = { ...current };

    if (format === 'paragraph') {
        updated.type = 'paragraph';
        updated.isCheckbox = false;
        updated.checked = false;
        return updated;
    }

    if (format === 'indent') {
        updated.depth += 1;
        return updated;
    }
    if (format === 'outdent') {
        updated.depth = Math.max(0, updated.depth - 1);
        return updated;
    }

    if (format === 'code') {
        if (current.type === 'code') {
            // Convert back to paragraph (unwrap)
            return { ...updated, type: 'paragraph', rawContent: current.content, language: undefined };
        } else {
            // Ensure mutual exclusivity
            updated.isCheckbox = false;
            updated.checked = false;
            updated.type = 'code';
            updated.language = 'javascript';
            return updated;
        }
    }

    // Toggle logic for text types
    if (format === 'todo') {
        updated.isCheckbox = !current.isCheckbox;
        if (updated.isCheckbox) {
             // If becoming a task, it's strictly a paragraph with checkbox
             updated.type = 'paragraph';
             updated.checked = false;
        }
        return updated;
    }

    if (format === 'quote') {
        if (current.type === 'blockquote') {
             updated.type = 'paragraph';
        } else {
             updated.type = 'blockquote';
             updated.isCheckbox = false; // Reset checkbox
        }
        return updated;
    }

    if (format === 'h1' || format === 'h2' || format === 'h3') {
        if (current.type === format) {
            updated.type = 'paragraph';
        } else {
            updated.type = format;
            updated.isCheckbox = false; // Reset checkbox
        }
        return updated;
    }

    return updated;
};

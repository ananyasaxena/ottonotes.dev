
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useNotes } from '../store/NotesContext';
import { FilterType, TodoItem } from '../types';
import { isPastDate, getTodayISO } from '../utils/dateHelpers';
import { CheckCircle2, Calendar, Clock, AlertCircle } from 'lucide-react';

export const TodoList: React.FC = () => {
  const { getAllTodos, toggleTodo, moveTodo } = useNotes();
  const [filter, setFilter] = useState<FilterType>(FilterType.PENDING);
  const navigate = useNavigate();
  
  const todos = getAllTodos();

  const filteredTodos = todos.filter((item) => {
    // Use the semantic dueDate for filtering logic
    if (filter === FilterType.OVERDUE) return !item.isCompleted && isPastDate(item.dueDate);
    if (filter === FilterType.PENDING) return !item.isCompleted; // Includes overdue by default
    if (filter === FilterType.COMPLETED) return item.isCompleted;
    return true; // ALL
  });

  // Sort logic: 
  // Completed -> Newest first
  // Pending/Overdue/All -> Oldest due date first (Priority)
  filteredTodos.sort((a, b) => {
      if (filter === FilterType.COMPLETED) {
          return b.dueDate.localeCompare(a.dueDate);
      }
      return a.dueDate.localeCompare(b.dueDate);
  });

  const handleDateChange = (item: TodoItem, newDate: string) => {
      if (newDate) {
          moveTodo(item, newDate);
      }
  };

  const handleTaskClick = (item: TodoItem) => {
      // ID format is date-index
      const parts = item.id.split('-');
      const lineIndex = parseInt(parts[parts.length - 1]);
      
      navigate('/', { 
          state: { 
              scrollToIntoDate: item.date, 
              scrollToLineIndex: !isNaN(lineIndex) ? lineIndex : undefined 
          } 
      });
  };

  const getButtonClass = (type: FilterType) => {
    const base = "px-4 py-2 text-sm font-medium rounded-lg transition-all duration-200";
    const inactive = "text-slate-600 hover:bg-white/50";

    if (filter !== type) return `${base} ${inactive}`;

    switch (type) {
        case FilterType.OVERDUE: return `${base} bg-red-500 text-white shadow-md`;
        case FilterType.PENDING: return `${base} bg-blue-500 text-white shadow-md`;
        case FilterType.COMPLETED: return `${base} bg-green-500 text-white shadow-md`;
        case FilterType.ALL: return `${base} bg-white text-slate-800 shadow-md`;
        default: return `${base} ${inactive}`;
    }
  };

  return (
    <div className="max-w-3xl mx-auto p-4 pb-20">
      {/* Fixed Filter Selector positioned at the top level */}
      <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 pointer-events-none">
        <div className="flex bg-white/40 backdrop-blur-md rounded-xl p-1 shadow-sm border border-white/20 pointer-events-auto">
             <button
                onClick={() => setFilter(FilterType.OVERDUE)}
                className={getButtonClass(FilterType.OVERDUE)}
            >
                Overdue
            </button>
            <button
                onClick={() => setFilter(FilterType.PENDING)}
                className={getButtonClass(FilterType.PENDING)}
            >
                Pending
            </button>
            <button
                onClick={() => setFilter(FilterType.COMPLETED)}
                className={getButtonClass(FilterType.COMPLETED)}
            >
                Done
            </button>
            <button
                onClick={() => setFilter(FilterType.ALL)}
                className={getButtonClass(FilterType.ALL)}
            >
                All
            </button>
        </div>
      </div>

      <div className="space-y-3 mt-4">
        {filteredTodos.length === 0 ? (
            <div className="text-center py-20 opacity-50 flex flex-col items-center">
                <div className={`p-4 rounded-full mb-4 ${filter === FilterType.OVERDUE ? 'bg-red-100' : 'bg-slate-200'}`}>
                    {filter === FilterType.OVERDUE ? (
                        <CheckCircle2 size={40} className="text-red-400" />
                    ) : (
                        <CheckCircle2 size={40} className="text-slate-400" />
                    )}
                </div>
                <p>No {filter.toLowerCase()} tasks found.</p>
            </div>
        ) : (
            filteredTodos.map((item) => {
                const isOverdue = !item.isCompleted && isPastDate(item.dueDate);
                const isDifferentDue = item.dueDate !== item.date;
                
                return (
                    <div key={`${item.date}-${item.id}`} className={`group bg-white rounded-xl border p-4 shadow-sm transition-all hover:shadow-md ${isOverdue ? 'border-red-100 bg-red-50/10' : 'border-slate-200'}`}>
                        <div className="flex items-start gap-3">
                            <button 
                                onClick={(e) => { e.stopPropagation(); toggleTodo(item.date, item.originalText, item.isCompleted); }}
                                className={`mt-1 shrink-0 ${item.isCompleted ? 'text-green-500' : (isOverdue ? 'text-red-400 hover:text-red-500' : 'text-slate-300 hover:text-blue-500')}`}
                            >
                                <CheckCircle2 size={20} className={item.isCompleted ? "fill-green-100" : ""} />
                            </button>
                            
                            <div className="flex-1 cursor-pointer" onClick={() => handleTaskClick(item)}>
                                <p className={`text-slate-800 leading-relaxed ${item.isCompleted ? 'line-through text-slate-400' : ''}`}>
                                    {item.content}
                                </p>
                                <div className="mt-3 flex items-center gap-4" onClick={e => e.stopPropagation()}>
                                    {/* Created Date (Changeable) */}
                                    <div className="relative group/date">
                                        <div className="flex items-center text-xs px-2 py-1 rounded border bg-slate-50 text-slate-500 border-slate-100 hover:border-blue-200 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer">
                                            <Calendar size={12} className="mr-1.5" />
                                            <span>Created: {item.date}</span>
                                        </div>
                                        <input 
                                            type="date"
                                            className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                                            defaultValue={item.date}
                                            onChange={(e) => handleDateChange(item, e.target.value)}
                                            onKeyDown={(e) => e.preventDefault()}
                                            title="Change date to move task"
                                        />
                                    </div>

                                    {/* Due Date (Informational, unless we allow changing text which is harder here) */}
                                    {isDifferentDue && (
                                        <div className={`flex items-center text-xs px-2 py-1 rounded border ${isOverdue && !item.isCompleted ? 'bg-red-100 text-red-600 border-red-200' : 'bg-slate-50 text-slate-400 border-slate-100'}`}>
                                            {isOverdue && !item.isCompleted ? <AlertCircle size={12} className="mr-1.5" /> : <Clock size={12} className="mr-1.5" />}
                                            Due: {item.dueDate}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                );
            })
        )}
      </div>
    </div>
  );
};
